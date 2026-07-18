/**
 * EXTENSIÓN 2 · Enfermería (RPM, A-03-4) — test de circuito completo.
 *
 * dato de entrada (Observation recibida por un canal) → sugerencia IA
 * (pasarelaIA.evaluarObservacion, umbrales NEWS2/IC) → validación humana de
 * enfermería (validar intervenir/descartar) → firma (decisión-humana) →
 * AuditEvent.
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
import type { AuditEvent, DetectedIssue, Observation, Patient, Task } from "../../nucleo/fhir/tipos";
import { CODIGOS_TAREA } from "../../nucleo/fhir/tipos";
import { EXT } from "../../nucleo/fhir/tipos";
import { leerExt, ponerExt } from "../../nucleo/fhir/utilidades";
import { crearPanelRPM } from "./PanelRPM";

async function construirCtx(): Promise<ContextoExtension> {
  const repo = new Repositorio();
  await repo.iniciar();
  const auth = new Autenticacion();
  const enfermero = USUARIOS_DEMO.find((u) => u.rol === "enfermeria")!;
  const sesion = auth.entrar(enfermero.practitionerId, enfermero.pin);
  const auditoria = new Auditoria(repo, auth);
  const eventos = new BusDeEventos();
  return { repo, auth, sesion, auditoria, eventos, ia: pasarelaIA };
}

function sembrarCronicoIC(repo: Repositorio) {
  const paciente: Patient = { resourceType: "Patient", id: "pac-ic", name: [{ text: "Crónico de Prueba" }] };
  repo.guardar(paciente);
  // Peso basal de hace 2 días: la siguiente entrada (+2.3 kg) debe disparar
  // la regla abierta de autocontrol de peso en insuficiencia cardíaca (G-4).
  const basal: Observation = {
    resourceType: "Observation", id: "obs-basal", status: "final",
    code: { coding: [{ system: "http://loinc.org", code: "29463-7" }], text: "Peso corporal" },
    subject: { reference: "Patient/pac-ic" },
    effectiveDateTime: new Date(Date.now() - 48 * 3600 * 1000).toISOString(),
    valueQuantity: { value: 78, unit: "kg" },
  };
  ponerExt(basal, EXT.CANAL, "wearable");
  repo.guardar(basal);
  return paciente;
}

describe("Extensión Enfermería AP — circuito completo (alerta RPM, A-03-4)", () => {
  let ctx: ContextoExtension;

  beforeEach(async () => {
    ctx = await construirCtx();
    sembrarCronicoIC(ctx.repo);
  });

  it("dato de entrada → sugerencia IA (umbral) → validación de enfermería → firma → AuditEvent", async () => {
    const usuario = userEvent.setup();
    const PanelRPM = crearPanelRPM(ctx);
    const { rerender } = render(<PanelRPM />);

    // 1) DATO DE ENTRADA: recepción de un peso con ganancia ≥2 kg en 48h.
    const selects = screen.getAllByRole("combobox");
    const selectPaciente = selects[0];
    await usuario.selectOptions(selectPaciente, "pac-ic");
    const selectMetrica = selects[2]; // 0=paciente,1=canal,2=parámetro (orden del formulario)
    await usuario.selectOptions(selectMetrica, "29463-7");
    await usuario.type(screen.getByPlaceholderText("p. ej. 82.5"), "80.3");
    await usuario.click(screen.getByRole("button", { name: "Recibir dato" }));

    // 2) SUGERENCIA IA: la pasarela evalúa el umbral y lo dice en pantalla.
    expect(await screen.findByText(/ALERTA/)).toBeInTheDocument();

    const issuesPreliminares = ctx.repo.buscar<DetectedIssue>("DetectedIssue", (i) => i.status === "preliminary");
    expect(issuesPreliminares).toHaveLength(1);
    const tareaAlerta = ctx.repo.buscar<Task>("Task", (t) => t.code?.text === CODIGOS_TAREA.ALERTA_RPM && t.status === "requested")[0];
    expect(tareaAlerta).toBeDefined();
    // Nace como PROPUESTA de la IA, sin decisión humana: regla estructural.
    expect(tareaAlerta.intent).toBe("proposal");
    expect(leerExt(tareaAlerta, EXT.ORIGEN)).toBe("ia");
    expect(leerExt(tareaAlerta, EXT.DECISION_HUMANA)).toBeUndefined();

    rerender(<PanelRPM />);

    // 3) VALIDACIÓN HUMANA: enfermería decide intervenir (no la IA sola).
    const tarjetaAlerta = document.querySelector(".tarjeta.borrador-ia") as HTMLElement;
    expect(tarjetaAlerta).toBeTruthy();
    const selectIntervencion = tarjetaAlerta.querySelector("select") as HTMLSelectElement;
    await usuario.selectOptions(selectIntervencion, "visita a domicilio");

    // 4) FIRMA: click de "Validar y programar" completa la tarea con decisión-humana.
    const botones = Array.from(tarjetaAlerta.querySelectorAll("button"));
    const botonValidar = botones.find((b) => b.textContent?.includes("Validar y programar"))!;
    await usuario.click(botonValidar);

    const tareaCompletada = ctx.repo.leer<Task>("Task", tareaAlerta.id)!;
    expect(tareaCompletada.status).toBe("completed");
    expect(leerExt(tareaCompletada, EXT.DECISION_HUMANA)).toBe("aceptada");
    const issueFinal = ctx.repo.leer<DetectedIssue>("DetectedIssue", issuesPreliminares[0].id)!;
    expect(issueFinal.status).toBe("final"); // ya no queda "preliminary": la validación humana la cerró

    // Efectos de la intervención: cita programada + aviso al paciente.
    expect(ctx.repo.buscar("Appointment")).toHaveLength(1);
    expect(ctx.repo.buscar("Communication")).toHaveLength(1);

    // 5) AuditEvent coherente: quién, cuándo, qué recurso, qué acción.
    const auditorias = ctx.repo.buscar<AuditEvent>("AuditEvent");
    const auditoriaGeneracion = auditorias.find((a) => a.entity?.[0]?.description?.includes("Alerta RPM generada"));
    const auditoriaValidacion = auditorias.find((a) => a.entity?.[0]?.description?.includes("Alerta validada por enfermería"));
    expect(auditoriaGeneracion).toBeDefined();
    expect(auditoriaValidacion).toBeDefined();
    expect(auditoriaValidacion!.action).toBe("U");
    expect(auditoriaValidacion!.agent[0].name).toContain("enfermeria");
    expect(auditoriaValidacion!.entity?.[0].what?.reference).toBe(`Task/${tareaAlerta.id}`);
    expect(auditoriaValidacion!.recorded).toBeTruthy();
  });

  it("descartar una alerta también exige decisión humana explícita y queda auditado (no desaparece en silencio)", async () => {
    const usuario = userEvent.setup();
    const PanelRPM = crearPanelRPM(ctx);
    const { rerender } = render(<PanelRPM />);

    const selects = screen.getAllByRole("combobox");
    await usuario.selectOptions(selects[0], "pac-ic");
    await usuario.selectOptions(selects[2], "29463-7");
    await usuario.type(screen.getByPlaceholderText("p. ej. 82.5"), "80.3");
    await usuario.click(screen.getByRole("button", { name: "Recibir dato" }));
    rerender(<PanelRPM />);

    const tareaAlerta = ctx.repo.buscar<Task>("Task", (t) => t.code?.text === CODIGOS_TAREA.ALERTA_RPM)[0];
    await usuario.click(screen.getByRole("button", { name: /Descartar/ }));

    const tareaDescartada = ctx.repo.leer<Task>("Task", tareaAlerta.id)!;
    expect(tareaDescartada.status).toBe("rejected");
    expect(leerExt(tareaDescartada, EXT.DECISION_HUMANA)).toBe("rechazada");

    const auditorias = ctx.repo.buscar<AuditEvent>("AuditEvent");
    expect(auditorias.some((a) => a.entity?.[0]?.description?.includes("Alerta RPM descartada"))).toBe(true);
  });

  it("una entrada dentro de rango NO genera Task/DetectedIssue (solo se avisa cuando hay una regla de umbral)", async () => {
    const usuario = userEvent.setup();
    const PanelRPM = crearPanelRPM(ctx);
    render(<PanelRPM />);

    const selects = screen.getAllByRole("combobox");
    await usuario.selectOptions(selects[0], "pac-ic");
    await usuario.selectOptions(selects[2], "29463-7");
    await usuario.type(screen.getByPlaceholderText("p. ej. 82.5"), "78.1"); // apenas cambia respecto al basal (78)
    await usuario.click(screen.getByRole("button", { name: "Recibir dato" }));

    expect(await screen.findByText(/NORMAL/)).toBeInTheDocument();
    expect(ctx.repo.buscar<Task>("Task", (t) => t.code?.text === CODIGOS_TAREA.ALERTA_RPM)).toHaveLength(0);
  });
});
