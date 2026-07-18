/**
 * EXTENSIÓN 4 · Enfermería hospitalaria de planta (H-3, B-03-2) — test de
 * circuito completo.
 *
 * dato de entrada (constantes registradas en la cama) → sugerencia IA
 * (pasarelaIA.calcularNEWS2, banda de deterioro) → validación humana de
 * enfermería (validar/descartar la alerta) → firma (decisión-humana) →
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
import type { AuditEvent, DetectedIssue, Encounter, Location, Patient, Task } from "../../nucleo/fhir/tipos";
import { CODIGOS_TAREA } from "../../nucleo/fhir/tipos";
import { EXT } from "../../nucleo/fhir/tipos";
import { leerExt } from "../../nucleo/fhir/utilidades";
import { crearPanelPlanta } from "./PanelPlanta";

async function construirCtx(): Promise<ContextoExtension> {
  const repo = new Repositorio();
  await repo.iniciar();
  const auth = new Autenticacion();
  const enf = USUARIOS_DEMO.find((u) => u.rol === "enfermeria-hospitalaria")!;
  const sesion = auth.entrar(enf.practitionerId, enf.pin);
  const auditoria = new Auditoria(repo, auth);
  const eventos = new BusDeEventos();
  return { repo, auth, sesion, auditoria, eventos, ia: pasarelaIA };
}

/** Cama ocupada sin constantes todavía: el "dato de entrada" lo aporta el test. */
function sembrarIngreso(repo: Repositorio) {
  const paciente: Patient = { resourceType: "Patient", id: "pac-planta", name: [{ text: "Ingresado de Prueba" }], birthDate: "1955-01-01" };
  repo.guardar(paciente);
  repo.guardar<Location>({ resourceType: "Location", id: "planta-t", status: "active", name: "Planta T", physicalType: { text: "wa" } });
  repo.guardar<Location>({ resourceType: "Location", id: "cama-t1", status: "active", name: "Cama T1", physicalType: { text: "bd" }, partOf: { reference: "Location/planta-t" } });
  repo.guardar<Encounter>({
    resourceType: "Encounter", id: "ing-planta", status: "in-progress",
    class: { code: "IMP", display: "Hospitalización" },
    subject: { reference: "Patient/pac-planta", display: "Ingresado de Prueba" },
    location: [{ location: { reference: "Location/cama-t1", display: "Cama T1" } }],
  });
  return paciente;
}

describe("Extensión Enfermería hospitalaria — circuito completo (NEWS2, B-03-2)", () => {
  let ctx: ContextoExtension;

  beforeEach(async () => {
    ctx = await construirCtx();
    sembrarIngreso(ctx.repo);
  });

  it("dato de entrada (constantes) → NEWS2 (IA) → validación de enfermería → firma → AuditEvent", async () => {
    const usuario = userEvent.setup();
    const PanelPlanta = crearPanelPlanta(ctx);
    const { rerender } = render(<PanelPlanta />);

    // 1) DATO DE ENTRADA: constantes compatibles con banda ALTA de NEWS2
    // (FR 26 → 3pt, SpO₂ 91 → 3pt, ACVPU V → 3pt ⇒ total ≥7).
    // Las etiquetas del formulario (RegistroConstantes) no llevan htmlFor: se
    // seleccionan los campos por orden (FR, SpO₂, Temp, FC — el orden fijo de CAMPOS).
    const camposConstantes = screen.getAllByRole("textbox");
    await usuario.type(camposConstantes[0], "26");
    await usuario.type(camposConstantes[1], "91");
    await usuario.type(camposConstantes[2], "36.8");
    await usuario.type(camposConstantes[3], "88");
    await usuario.selectOptions(screen.getByDisplayValue("A · Alerta"), "V");
    await usuario.click(screen.getByRole("button", { name: "Registrar y evaluar (NEWS2)" }));

    // 2) SUGERENCIA IA: NEWS2 agregado calculado por la pasarela, mostrado y explicable.
    expect(await screen.findByText(/NEWS2 \d+ \(banda alta\)/)).toBeInTheDocument();

    const tareaAlerta = ctx.repo.buscar<Task>("Task", (t) => t.code?.text === CODIGOS_TAREA.ALERTA_NEWS2 && t.status === "requested")[0];
    expect(tareaAlerta).toBeDefined();
    expect(tareaAlerta.intent).toBe("proposal"); // la IA propone, no ejecuta
    expect(leerExt(tareaAlerta, EXT.ORIGEN)).toBe("ia");
    expect(leerExt(tareaAlerta, EXT.DECISION_HUMANA)).toBeUndefined(); // sin firma todavía

    const issue = ctx.repo.buscar<DetectedIssue>("DetectedIssue", (i) => i.status === "preliminary")[0];
    expect(issue).toBeDefined();
    expect(issue.severity).toBe("high");

    rerender(<PanelPlanta />);

    // La cama muestra visualmente la banda alta (nudo "failure to rescue": se ve, no se busca).
    expect(document.querySelector(".cama.news-alta")).toBeTruthy();

    // 3) VALIDACIÓN HUMANA + 4) FIRMA: enfermería valida y decide la intervención.
    const tarjetaAlerta = document.querySelector(".tarjeta.borrador-ia") as HTMLElement;
    expect(tarjetaAlerta).toBeTruthy();
    const selectIntervencion = tarjetaAlerta.querySelector("select") as HTMLSelectElement;
    await usuario.selectOptions(selectIntervencion, "revisión inmediata en la cama");
    const botones = Array.from(tarjetaAlerta.querySelectorAll("button"));
    await usuario.click(botones.find((b) => b.textContent?.includes("Validar y actuar"))!);

    const tareaValidada = ctx.repo.leer<Task>("Task", tareaAlerta.id)!;
    expect(tareaValidada.status).toBe("completed");
    expect(leerExt(tareaValidada, EXT.DECISION_HUMANA)).toBe("aceptada"); // firma humana explícita
    const issueFinal = ctx.repo.leer<DetectedIssue>("DetectedIssue", issue.id)!;
    expect(issueFinal.status).toBe("final");

    // 5) REGISTRO EN AuditEvent: coherente (quién, cuándo, qué recurso, qué acción).
    const auditorias = ctx.repo.buscar<AuditEvent>("AuditEvent");
    const auditoriaGeneracion = auditorias.find((a) => a.entity?.[0]?.description?.includes("Alerta NEWS2 generada"));
    const auditoriaValidacion = auditorias.find((a) => a.entity?.[0]?.description?.includes("Alerta NEWS2 validada"));
    expect(auditoriaGeneracion).toBeDefined();
    expect(auditoriaValidacion).toBeDefined();
    expect(auditoriaValidacion!.action).toBe("U");
    expect(auditoriaValidacion!.agent[0].name).toContain("enfermeria-hospitalaria");
    expect(auditoriaValidacion!.entity?.[0].what?.reference).toBe(`Task/${tareaAlerta.id}`);
    expect(auditoriaValidacion!.recorded).toBeTruthy();
  });

  it("regla estructural: constantes en banda baja NO generan alerta pendiente de validar (solo se avisa cuando hay deterioro)", async () => {
    const usuario = userEvent.setup();
    const PanelPlanta = crearPanelPlanta(ctx);
    render(<PanelPlanta />);

    const campos = screen.getAllByRole("textbox");
    await usuario.type(campos[0], "16");
    await usuario.type(campos[1], "97");
    await usuario.type(campos[2], "36.6");
    await usuario.type(campos[3], "78");
    await usuario.click(screen.getByRole("button", { name: "Registrar y evaluar (NEWS2)" }));

    expect(await screen.findByText(/NEWS2 \d+ \(banda baja\)/)).toBeInTheDocument();
    expect(ctx.repo.buscar<Task>("Task", (t) => t.code?.text === CODIGOS_TAREA.ALERTA_NEWS2)).toHaveLength(0);
  });

  it("descartar una alerta NEWS2 exige decisión humana explícita y queda auditada", async () => {
    const usuario = userEvent.setup();
    const PanelPlanta = crearPanelPlanta(ctx);
    const { rerender } = render(<PanelPlanta />);

    const campos = screen.getAllByRole("textbox");
    await usuario.type(campos[0], "26");
    await usuario.type(campos[1], "91");
    await usuario.type(campos[2], "36.8");
    await usuario.type(campos[3], "88");
    await usuario.click(screen.getByRole("button", { name: "Registrar y evaluar (NEWS2)" }));
    rerender(<PanelPlanta />);

    const tareaAlerta = ctx.repo.buscar<Task>("Task", (t) => t.code?.text === CODIGOS_TAREA.ALERTA_NEWS2)[0];
    await usuario.click(screen.getByRole("button", { name: /Descartar/ }));

    const tareaDescartada = ctx.repo.leer<Task>("Task", tareaAlerta.id)!;
    expect(tareaDescartada.status).toBe("rejected");
    expect(leerExt(tareaDescartada, EXT.DECISION_HUMANA)).toBe("rechazada");
    const auditorias = ctx.repo.buscar<AuditEvent>("AuditEvent");
    expect(auditorias.some((a) => a.entity?.[0]?.description?.includes("Alerta NEWS2 descartada"))).toBe(true);
  });
});
