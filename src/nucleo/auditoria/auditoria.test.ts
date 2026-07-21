/**
 * NÚCLEO · Auditoría — test de D-38: la decisión humana debe poder leerse
 * DIRECTAMENTE del AuditEvent, sin tocar el recurso clínico que originó la
 * firma (requisito del rol `calidad`, D-39, que no tiene scope sobre
 * recursos clínicos).
 */
import { describe, it, expect, beforeEach } from "vitest";
import { Repositorio } from "../almacen/repositorio";
import { Autenticacion, USUARIOS_DEMO } from "../auth/auth";
import { Auditoria } from "./auditoria";
import type { AuditEvent, Patient } from "../fhir/tipos";
import { EXT } from "../fhir/tipos";
import { leerExt } from "../fhir/utilidades";

describe("Auditoria.registrar — D-38 (decisión humana sobre el propio AuditEvent)", () => {
  let repo: Repositorio;
  let auditoria: Auditoria;

  beforeEach(async () => {
    repo = new Repositorio();
    await repo.iniciar();
    const auth = new Autenticacion();
    const u = USUARIOS_DEMO.find((x) => x.practitionerId === "prof-medica")!;
    auth.entrar(u.practitionerId, u.pin);
    auditoria = new Auditoria(repo, auth);
  });

  it("con decisionHumana: el AuditEvent lleva EXT.DECISION_HUMANA legible sin leer el recurso clínico", () => {
    const paciente: Patient = { resourceType: "Patient", id: "pac-1", name: [{ text: "Paciente" }] };
    repo.guardar(paciente);

    const evento = auditoria.registrar("U", "Informe firmado (borrador IA editado)", paciente, "documentacion-asistida", "editada");

    // La lectura se hace sobre el EVENTO, no sobre `paciente` (que ni siquiera
    // lleva la extensión: aquí se usa solo como `entity.what` de ejemplo).
    expect(leerExt(evento, EXT.DECISION_HUMANA)).toBe("editada");
    expect(leerExt(paciente, EXT.DECISION_HUMANA)).toBeUndefined();

    // Y el evento guardado en el repositorio es el mismo objeto (persistido).
    const releido = repo.leer<AuditEvent>("AuditEvent", evento.id);
    expect(leerExt(releido!, EXT.DECISION_HUMANA)).toBe("editada");
  });

  it("sin decisionHumana (parámetro opcional): el AuditEvent NO lleva la extensión — no rompe los ~15 puntos de firma existentes ni los eventos de creación de un borrador", () => {
    const evento = auditoria.registrar("C", "Borrador de nota generado por IA (pendiente de revisión)", undefined, "documentacion-asistida");
    expect(leerExt(evento, EXT.DECISION_HUMANA)).toBeUndefined();
  });

  it("las tres decisiones (aceptada/editada/rechazada) se registran y se leen igual, cada una en su propio AuditEvent", () => {
    const e1 = auditoria.registrar("U", "firma 1", undefined, "interconsulta", "aceptada");
    const e2 = auditoria.registrar("U", "firma 2", undefined, "interconsulta", "editada");
    const e3 = auditoria.registrar("U", "firma 3", undefined, "interconsulta", "rechazada");
    expect(leerExt(e1, EXT.DECISION_HUMANA)).toBe("aceptada");
    expect(leerExt(e2, EXT.DECISION_HUMANA)).toBe("editada");
    expect(leerExt(e3, EXT.DECISION_HUMANA)).toBe("rechazada");
  });

  it("auditarCreacionMultiple: decisionHumana es por-recurso (AUD-4 + D-38 combinados) — el Task de una interconsulta no lleva decisión, solo el ServiceRequest", () => {
    const sr: Patient = { resourceType: "Patient", id: "sr-fake", name: [{ text: "SR" }] }; // tipo real da igual para este test de auditoría
    const tarea: Patient = { resourceType: "Patient", id: "tarea-fake", name: [{ text: "Tarea" }] };

    const [eventoSr, eventoTarea] = auditoria.auditarCreacionMultiple(
      [
        { recurso: sr, descripcion: "SR creado", decisionHumana: "aceptada" },
        { recurso: tarea, descripcion: "Task creado" },
      ],
      "interconsulta"
    );

    expect(leerExt(eventoSr, EXT.DECISION_HUMANA)).toBe("aceptada");
    expect(leerExt(eventoTarea, EXT.DECISION_HUMANA)).toBeUndefined();
  });
});
