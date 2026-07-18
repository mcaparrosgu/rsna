/**
 * EXTENSIÓN 3 · AP-13 Tramitación de derivaciones — test de circuito completo.
 *
 * Aquí el "dato de entrada" es la derivación YA FIRMADA por el médico (la
 * Ext. 1 cubre ese primer tramo del circuito en su propio test); lo que esta
 * extensión aporta es: sugerencia IA (revisarCalidadVolante, determinista y
 * explicable) → validación humana de administración (avanzar fase / devolver
 * al médico) → cierre del ciclo (informe del especialista, "firma" de
 * administración que completa la derivación) → AuditEvent en cada paso.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Repositorio } from "../../nucleo/almacen/repositorio";
import { Autenticacion, USUARIOS_DEMO } from "../../nucleo/auth/auth";
import { Auditoria } from "../../nucleo/auditoria/auditoria";
import { BusDeEventos } from "../../nucleo/eventos/bus";
import { pasarelaIA } from "../../nucleo/ia/pasarela";
import type { ContextoExtension } from "../../nucleo/extensiones/tipos";
import type { AuditEvent, Patient, ServiceRequest, Task } from "../../nucleo/fhir/tipos";
import { CODIGOS_TAREA } from "../../nucleo/fhir/tipos";
import { crearPanelTramitacion, seguimientoDe } from "./PanelTramitacion";
import { crearPanelRetorno } from "./PanelRetorno";

async function construirCtx(): Promise<ContextoExtension> {
  const repo = new Repositorio();
  await repo.iniciar();
  const auth = new Autenticacion();
  const admin = USUARIOS_DEMO.find((u) => u.rol === "administracion")!;
  const sesion = auth.entrar(admin.practitionerId, admin.pin);
  const auditoria = new Auditoria(repo, auth);
  const eventos = new BusDeEventos();
  return { repo, auth, sesion, auditoria, eventos, ia: pasarelaIA };
}

/** Simula el "dato de entrada": una derivación YA FIRMADA por el médico (fuera de esta extensión). */
function sembrarDerivacionFirmada(repo: Repositorio, opts: { conVolante: boolean; conPrioridad: boolean }) {
  const paciente: Patient = { resourceType: "Patient", id: "pac-ap13", name: [{ text: "Paciente AP-13" }] };
  repo.guardar(paciente);
  const sr: ServiceRequest = {
    resourceType: "ServiceRequest", id: "der-ap13", status: "active", intent: "order",
    priority: opts.conPrioridad ? "urgent" : undefined,
    category: [{ text: "derivacion" }],
    code: { text: "Traumatología" },
    subject: { reference: "Patient/pac-ap13", display: "Paciente AP-13" },
    requester: { reference: "Practitioner/prof-medica", display: "Dra. Laia Vendrell" },
    reasonCode: [{ text: "Dolor lumbar incapacitante de tres semanas de evolución" }],
    authoredOn: new Date().toISOString(),
  };
  if (opts.conVolante) {
    sr.supportingInfo = [{ reference: "DocumentReference/vol-1" }];
    repo.guardar({
      resourceType: "DocumentReference", id: "vol-1", status: "current", docStatus: "final",
      type: { text: "Volante de derivación" }, subject: sr.subject, date: new Date().toISOString(),
      content: [{ attachment: { contentType: "text/plain", title: "volante.txt" } }],
    } as any);
  }
  repo.guardar(sr);
  const seguimiento: Task = {
    resourceType: "Task", id: "seg-ap13", status: "in-progress", intent: "order", priority: sr.priority,
    code: { text: CODIGOS_TAREA.SEGUIMIENTO_DERIVACION },
    businessStatus: { text: "enviada al hospital" },
    description: "Seguimiento de la derivación", for: sr.subject,
    focus: { reference: "ServiceRequest/der-ap13" }, authoredOn: new Date().toISOString(),
  };
  repo.guardar(seguimiento);
  return { paciente, sr };
}

describe("Extensión Tramitación de derivaciones AP-13 — circuito completo", () => {
  let ctx: ContextoExtension;

  beforeEach(async () => {
    ctx = await construirCtx();
  });

  it("volante completo: IA valora apta → administración avanza fases → cierra con informe → AuditEvent en cada paso", async () => {
    const usuario = userEvent.setup();
    sembrarDerivacionFirmada(ctx.repo, { conVolante: true, conPrioridad: true });

    const PanelTramitacion = crearPanelTramitacion(ctx);
    const { rerender, unmount } = render(<PanelTramitacion />);

    // SUGERENCIA IA (revisarCalidadVolante): todas las comprobaciones obligatorias ok.
    expect(screen.getByText("✓ Especialidad de destino indicada")).toBeInTheDocument();
    expect(screen.getByText("✓ Prioridad firmada por el médico")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Devolver al médico/ })).not.toBeInTheDocument();

    // VALIDACIÓN HUMANA: administración avanza fase a fase (acción autorizada, no automática).
    await usuario.click(screen.getByRole("button", { name: "Avanzar a «confirmada por el hospital»" }));
    rerender(<PanelTramitacion />);
    await usuario.click(screen.getByRole("button", { name: "Avanzar a «paciente citado»" }));
    rerender(<PanelTramitacion />);
    await usuario.click(screen.getByRole("button", { name: "Avanzar a «atendida»" }));
    rerender(<PanelTramitacion />);

    let seguimiento = ctx.repo.leer<Task>("Task", "seg-ap13")!;
    expect(seguimiento.businessStatus?.text).toBe("atendida");
    // Regla estructural: mientras no se cierre el ciclo, la derivación NO está "completed".
    expect(ctx.repo.leer<ServiceRequest>("ServiceRequest", "der-ap13")!.status).toBe("active");
    unmount();

    // CIERRE DEL CICLO ("firma" de administración): registra el informe del
    // especialista y completa la derivación — nunca ocurre solo, es la acción humana.
    const PanelRetorno = crearPanelRetorno(ctx);
    const { rerender: rerenderRetorno } = render(<PanelRetorno />);
    await usuario.type(
      screen.getByPlaceholderText(/Valorado en consulta de/),
      "Valorado en Traumatología. Lumbalgia mecánica. Plan: fisioterapia y control en AP en 6 semanas."
    );
    await usuario.click(screen.getByRole("button", { name: /Registrar informe, cerrar ciclo y avisar al médico/ }));
    rerenderRetorno(<PanelRetorno />);

    const srCerrada = ctx.repo.leer<ServiceRequest>("ServiceRequest", "der-ap13")!;
    expect(srCerrada.status).toBe("completed");
    seguimiento = ctx.repo.leer<Task>("Task", "seg-ap13")!;
    expect(seguimiento.status).toBe("completed");
    expect(seguimiento.businessStatus?.text).toBe("informe recibido");

    // El médico queda avisado con una Task trazable (cooperación entre roles vía Task/bus, G-9).
    const avisoMedico = ctx.repo.buscar<Task>("Task", (t) => t.owner?.display === "medico-familia")[0];
    expect(avisoMedico).toBeDefined();
    expect(avisoMedico.focus?.reference).toMatch(/^DocumentReference\//);

    // REGISTRO EN AuditEvent: coherente en cada transición (quién, cuándo, qué recurso, qué acción).
    const auditorias = ctx.repo.buscar<AuditEvent>("AuditEvent");
    const fasesAuditadas = auditorias.filter((a) => a.purposeOfEvent?.[0]?.text === "tramitacion-derivacion");
    expect(fasesAuditadas.length).toBeGreaterThanOrEqual(3); // 3 avances de fase
    for (const a of fasesAuditadas) {
      expect(a.agent[0].name).toContain("administracion");
      expect(a.recorded).toBeTruthy();
    }
    const auditoriaCierre = auditorias.find((a) => a.entity?.[0]?.description?.includes("Informe de especialista registrado"));
    expect(auditoriaCierre).toBeDefined();
    expect(auditoriaCierre!.action).toBe("C");
    expect(auditoriaCierre!.entity?.[0].what?.reference).toBe("DocumentReference/" + auditoriaCierre!.entity![0].what!.reference!.split("/")[1]);
  });

  it("regla estructural: volante con calidad insuficiente NUNCA avanza solo — exige devolución humana explícita antes de completarse", async () => {
    const usuario = userEvent.setup();
    // Sin prioridad firmada: comprobación OBLIGATORIA falla → calidad.apta === false.
    sembrarDerivacionFirmada(ctx.repo, { conVolante: false, conPrioridad: false });

    const PanelTramitacion = crearPanelTramitacion(ctx);
    render(<PanelTramitacion />);

    expect(screen.getByText("✗ Prioridad firmada por el médico")).toBeInTheDocument();
    const botonDevolver = screen.getByRole("button", { name: /Devolver al médico \(calidad insuficiente\)/ });

    await usuario.click(botonDevolver);

    const sr = ctx.repo.leer<ServiceRequest>("ServiceRequest", "der-ap13")!;
    expect(sr.status).toBe("on-hold"); // nunca pasa a completed sin arreglarse
    expect(seguimientoDe(ctx, sr)?.businessStatus?.text).toBe("devuelta al médico");

    const auditorias = ctx.repo.buscar<AuditEvent>("AuditEvent");
    expect(auditorias.some((a) => a.entity?.[0]?.description?.includes("Derivación devuelta al médico por calidad"))).toBe(true);
  });
});
