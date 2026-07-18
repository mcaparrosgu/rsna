/**
 * EXTENSIÓN 6 · Filtro de relación paciente–profesional — test (GAP-E, D-37).
 */
import { describe, it, expect, beforeEach } from "vitest";
import { Repositorio } from "../../nucleo/almacen/repositorio";
import { Autenticacion, USUARIOS_DEMO } from "../../nucleo/auth/auth";
import { Auditoria } from "../../nucleo/auditoria/auditoria";
import { BusDeEventos } from "../../nucleo/eventos/bus";
import { pasarelaIA } from "../../nucleo/ia/pasarela";
import type { ContextoExtension } from "../../nucleo/extensiones/tipos";
import type { Patient, PractitionerRole, Task } from "../../nucleo/fhir/tipos";
import { CODIGOS_TAREA } from "../../nucleo/fhir/tipos";
import { crearFiltroPacientesRelacionados } from "./relacion";

async function construirCtx(): Promise<ContextoExtension> {
  const repo = new Repositorio();
  await repo.iniciar();
  const auth = new Autenticacion();
  const cardio = USUARIOS_DEMO.find((u) => u.practitionerId === "prof-cardio")!;
  const sesion = auth.entrar(cardio.practitionerId, cardio.pin);
  repo.guardar<PractitionerRole>({
    resourceType: "PractitionerRole", id: "rol-cardio",
    practitioner: { reference: `Practitioner/${cardio.practitionerId}` },
    code: [{ text: "cardiologia" }],
  });
  return { repo, auth, sesion, auditoria: new Auditoria(repo, auth), eventos: new BusDeEventos(), ia: pasarelaIA };
}

function sembrarPaciente(repo: Repositorio, id: string): Patient {
  const p: Patient = { resourceType: "Patient", id, name: [{ text: `Paciente ${id}` }] };
  repo.guardar(p);
  return p;
}

function haceDias(d: number): string {
  return new Date(Date.now() - d * 24 * 3600 * 1000).toISOString();
}

describe("extensiones/especialista/relacion — filtro paciente-profesional (GAP-E)", () => {
  let ctx: ContextoExtension;

  beforeEach(async () => {
    ctx = await construirCtx();
  });

  it("SIN interconsulta alguna: no hay relación declarada", () => {
    const p = sembrarPaciente(ctx.repo, "pac-sin-relacion");
    const filtro = crearFiltroPacientesRelacionados(ctx);
    expect(filtro(p)).toBe(false);
  });

  it("interconsulta PENDIENTE dirigida a mi especialidad: hay relación", () => {
    const p = sembrarPaciente(ctx.repo, "pac-pendiente");
    ctx.repo.guardar<Task>({
      resourceType: "Task", id: "ic-1", status: "requested", intent: "order",
      code: { text: CODIGOS_TAREA.INTERCONSULTA }, businessStatus: { text: "pendiente" },
      for: { reference: `Patient/${p.id}` }, owner: { display: "cardiologia" },
      requester: { reference: "Practitioner/prof-otro" }, authoredOn: haceDias(1),
    });
    const filtro = crearFiltroPacientesRelacionados(ctx);
    expect(filtro(p)).toBe(true);
  });

  it("interconsulta que YO envié como solicitante (a otra especialidad): también cuenta como relación", () => {
    const p = sembrarPaciente(ctx.repo, "pac-solicitada");
    ctx.repo.guardar<Task>({
      resourceType: "Task", id: "ic-2", status: "requested", intent: "order",
      code: { text: CODIGOS_TAREA.INTERCONSULTA }, businessStatus: { text: "pendiente" },
      for: { reference: `Patient/${p.id}` }, owner: { display: "traumatologia" },
      requester: { reference: `Practitioner/${ctx.sesion.practitionerId}` }, authoredOn: haceDias(1),
    });
    const filtro = crearFiltroPacientesRelacionados(ctx);
    expect(filtro(p)).toBe(true);
  });

  it("interconsulta CERRADA hace 5 días: sigue contando (ventana de 30 días)", () => {
    const p = sembrarPaciente(ctx.repo, "pac-cerrada-reciente");
    ctx.repo.guardar<Task>({
      resourceType: "Task", id: "ic-3", status: "completed", intent: "order",
      code: { text: CODIGOS_TAREA.INTERCONSULTA }, businessStatus: { text: "cerrada" },
      for: { reference: `Patient/${p.id}` }, owner: { display: "cardiologia" },
      requester: { reference: "Practitioner/prof-otro" }, authoredOn: haceDias(10),
      note: [{ text: "cerrada", time: haceDias(5) }],
    });
    const filtro = crearFiltroPacientesRelacionados(ctx);
    expect(filtro(p)).toBe(true);
  });

  it("interconsulta CERRADA hace 60 días: fuera de la ventana, ya no hay relación", () => {
    const p = sembrarPaciente(ctx.repo, "pac-cerrada-antigua");
    ctx.repo.guardar<Task>({
      resourceType: "Task", id: "ic-4", status: "completed", intent: "order",
      code: { text: CODIGOS_TAREA.INTERCONSULTA }, businessStatus: { text: "cerrada" },
      for: { reference: `Patient/${p.id}` }, owner: { display: "cardiologia" },
      requester: { reference: "Practitioner/prof-otro" }, authoredOn: haceDias(65),
      note: [{ text: "cerrada", time: haceDias(60) }],
    });
    const filtro = crearFiltroPacientesRelacionados(ctx);
    expect(filtro(p)).toBe(false);
  });

  it("interconsulta dirigida a OTRA especialidad, sin que yo sea el solicitante: no hay relación", () => {
    const p = sembrarPaciente(ctx.repo, "pac-otra-especialidad");
    ctx.repo.guardar<Task>({
      resourceType: "Task", id: "ic-5", status: "requested", intent: "order",
      code: { text: CODIGOS_TAREA.INTERCONSULTA }, businessStatus: { text: "pendiente" },
      for: { reference: `Patient/${p.id}` }, owner: { display: "traumatologia" },
      requester: { reference: "Practitioner/prof-otro" }, authoredOn: haceDias(1),
    });
    const filtro = crearFiltroPacientesRelacionados(ctx);
    expect(filtro(p)).toBe(false);
  });
});
