/**
 * EXTENSIÓN 6 · Especialista (H-6, B-06) — test mínimo de circuito.
 *
 * Circuito de la interconsulta (B-06-5/C-10, patrón NHS e-RS A&G — G-21):
 * la solicitante (cardiología) crea la interconsulta con dossier IA →
 * Task "pendiente" en la cola del destino (traumatología) → el traumatólogo
 * FIRMA su respuesta → "respondida" → la solicitante cierra → "cerrada" +
 * hilo archivado como DocumentReference `final` en la HC + AuditEvent en
 * cada transición. También cubre el dossier de la pasarela y la lista
 * abierta de especialidades.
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
import type { AuditEvent, DocumentReference, Observation, Patient, PractitionerRole, ServiceRequest, Task } from "../../nucleo/fhir/tipos";
import { CODIGOS_TAREA, EXT } from "../../nucleo/fhir/tipos";
import { leerExt } from "../../nucleo/fhir/utilidades";
import { normalizarEspecialidad } from "../../nucleo/fhir/especialidades";
import { crearPanelEspecialista } from "./PanelEspecialista";

async function construirCtx(practitionerId: string, repo?: Repositorio): Promise<ContextoExtension> {
  const r = repo ?? new Repositorio();
  if (!repo) await r.iniciar();
  const auth = new Autenticacion();
  const u = USUARIOS_DEMO.find((x) => x.practitionerId === practitionerId)!;
  const sesion = auth.entrar(u.practitionerId, u.pin);
  return { repo: r, auth, sesion, auditoria: new Auditoria(r, auth), eventos: new BusDeEventos(), ia: pasarelaIA };
}

function sembrar(repo: Repositorio) {
  repo.guardar<Patient>({ resourceType: "Patient", id: "pac-ic", name: [{ text: "Paciente Interconsulta" }], birthDate: "1950-01-01" });
  for (const [id, nombre, esp] of [["prof-trauma", "Dr. Julen Etxeberria", "traumatologia"], ["prof-cardio", "Dra. Nuria Ferrer", "cardiologia"]] as const) {
    repo.guardar<PractitionerRole>({
      resourceType: "PractitionerRole", id: `rol-${id}`,
      practitioner: { reference: `Practitioner/${id}`, display: nombre },
      code: [{ text: esp }],
    });
  }
}

describe("Núcleo — compilarDossierInterconsulta (B-06-5/C-10)", () => {
  it("compila el dossier con lo registrado y sugiere prioridad explicable", () => {
    const r = pasarelaIA.compilarDossierInterconsulta({
      paciente: "Paciente Interconsulta", edad: 76,
      problemasActivos: [{ texto: "Insuficiencia cardíaca", codigo: "I50.9" }],
      medicacionActiva: ["Furosemida 40 mg"], ultimasConstantes: ["FC: 92 lpm"], informesPrevios: [],
      riesgoReingreso: { puntos: 13, banda: "alto" },
    });
    expect(r.dossier).toContain("I50.9");
    expect(r.dossier).toContain("Furosemida");
    expect(r.prioridadSugerida).toBe("urgent"); // riesgo ALTO → urgente, con su porqué
    expect(r.porque.join(" ")).toContain("LACE");
    // Sin señales de gravedad → ordinaria.
    const bajo = pasarelaIA.compilarDossierInterconsulta({
      paciente: "P", problemasActivos: [], medicacionActiva: [], ultimasConstantes: [], informesPrevios: [],
    });
    expect(bajo.prioridadSugerida).toBe("routine");
  });

  it("la lista de especialidades es abierta: el texto libre se normaliza y enruta igual", () => {
    expect(normalizarEspecialidad("  Cirugía Torácica ")).toBe("cirugia-toracica");
  });
});

describe("Extensión Especialista — circuito de interconsulta (pendiente → respondida → cerrada)", () => {
  let repo: Repositorio;
  let ctxCardio: ContextoExtension;
  let ctxTrauma: ContextoExtension;

  beforeEach(async () => {
    ctxCardio = await construirCtx("prof-cardio");
    repo = ctxCardio.repo;
    ctxTrauma = await construirCtx("prof-trauma", repo);
    sembrar(repo);
  });

  it("crea con dossier IA, el destino responde firmando y el solicitante cierra archivando en la HC", async () => {
    const user = userEvent.setup();

    // 1 · La cardióloga crea la interconsulta a traumatología (firma la prioridad).
    const vista1 = render(<CrearPanel ctx={ctxCardio} />);
    await user.selectOptions(screen.getAllByRole("combobox")[1], "pac-ic"); // paciente (el 1º es el selector de especialidad propia)
    await user.selectOptions(screen.getAllByRole("combobox")[2], "traumatologia"); // destino
    await user.type(screen.getByPlaceholderText(/Qué necesitas del otro especialista/), "Dolor de cadera con impotencia funcional, ¿valoración quirúrgica?");
    await user.click(screen.getByText("✓ Firmar y enviar interconsulta"));

    const tarea = repo.buscar<Task>("Task", (t) => t.code?.text === CODIGOS_TAREA.INTERCONSULTA)[0];
    expect(tarea).toBeDefined();
    expect(tarea.businessStatus?.text).toBe("pendiente");
    expect(tarea.owner?.display).toBe("traumatologia");
    const sr = repo.buscar<ServiceRequest>("ServiceRequest", (s) => s.category?.[0]?.text === "interconsulta")[0];
    expect(sr.note?.[0]?.text).toContain("DOSSIER DE INTERCONSULTA"); // dossier IA adjunto

    // AUD-5 (D-16): sin datos de riesgo, la IA sugiere "routine" y el formulario
    // se firma sin tocar el selector (también "routine") → decisión "aceptada".
    expect(leerExt(sr, EXT.DECISION_HUMANA)).toBe("aceptada");

    // AUD-4: la creación deja UN AuditEvent por recurso (ServiceRequest y Task),
    // no uno solo genérico sobre el Task.
    const auditoriaCreacion = repo.buscar<AuditEvent>("AuditEvent", (a) => a.purposeOfEvent?.[0]?.text === "interconsulta");
    expect(auditoriaCreacion.some((a) => a.entity?.[0]?.what?.reference === `ServiceRequest/${sr.id}`)).toBe(true);
    expect(auditoriaCreacion.some((a) => a.entity?.[0]?.what?.reference === `Task/${tarea.id}`)).toBe(true);

    vista1.unmount();

    // 2 · El traumatólogo la ve en su cola y FIRMA la respuesta → "respondida".
    const { unmount } = render(<ResponderPanel ctx={ctxTrauma} />);
    await user.type(screen.getByPlaceholderText("Tu respuesta clínica…"), "Rx compatible con fractura pertrocantérea: avisar a quirófano, dieta absoluta.");
    await user.click(screen.getByText("✓ Firmar respuesta"));
    expect(repo.leer<Task>("Task", tarea.id)!.businessStatus?.text).toBe("respondida");
    expect(repo.leer<Task>("Task", tarea.id)!.note?.[0]?.text).toContain("pertrocantérea");
    unmount();

    // 3 · La solicitante cierra → "cerrada" + hilo archivado en la HC como documento final.
    render(<CrearPanel ctx={ctxCardio} />);
    await user.click(screen.getByText("✓ Dar por resuelta y archivar en la HC"));
    const cerrada = repo.leer<Task>("Task", tarea.id)!;
    expect(cerrada.businessStatus?.text).toBe("cerrada");
    expect(cerrada.status).toBe("completed");
    expect(repo.leer<ServiceRequest>("ServiceRequest", sr.id)!.status).toBe("completed");
    const doc = repo.buscar<DocumentReference>("DocumentReference", (d) => d.type?.text === "Interconsulta")[0];
    expect(doc?.docStatus).toBe("final");
    expect(doc?.subject?.reference).toBe("Patient/pac-ic");

    // 4 · Trazabilidad: cada transición dejó su AuditEvent.
    const auditoria = repo.buscar<AuditEvent>("AuditEvent", (a) =>
      (a.entity ?? []).some((e) => (e.description ?? "").includes("nterconsulta")));
    expect(auditoria.length).toBeGreaterThanOrEqual(5); // creada (SR + Task, AUD-4), respondida, cerrada (Task + documento)
  });

  it("AUD-5: si el firmante NO acepta la prioridad sugerida por la IA, la decisión humana queda registrada como 'editada' (D-16, mismo patrón que PanelAlta.tsx)", async () => {
    const user = userEvent.setup();
    // Paciente con NEWS2 en banda ALTA → la IA sugiere prioridad "urgent".
    repo.guardar<Patient>({ resourceType: "Patient", id: "pac-riesgo", name: [{ text: "Paciente de Riesgo" }], birthDate: "1945-01-01" });
    const pid = "Patient/pac-riesgo";
    const ahoraIso = new Date().toISOString();
    const obsFR: Observation = {
      resourceType: "Observation", id: "obs-fr", status: "final",
      code: { coding: [{ system: "http://loinc.org", code: "9279-1" }], text: "Frecuencia respiratoria" },
      subject: { reference: pid }, effectiveDateTime: ahoraIso, valueQuantity: { value: 8, unit: "rpm" },
    };
    const obsSpo2: Observation = {
      resourceType: "Observation", id: "obs-spo2", status: "final",
      code: { coding: [{ system: "http://loinc.org", code: "59408-5" }], text: "Saturación O₂" },
      subject: { reference: pid }, effectiveDateTime: ahoraIso, valueQuantity: { value: 88, unit: "%" },
    };
    const obsAcvpu: Observation = {
      resourceType: "Observation", id: "obs-acvpu", status: "final",
      code: { text: "Nivel de consciencia (ACVPU)" },
      subject: { reference: pid }, effectiveDateTime: ahoraIso, note: [{ text: "V", time: ahoraIso }],
    };
    [obsFR, obsSpo2, obsAcvpu].forEach((o) => repo.guardar(o));

    render(<CrearPanel ctx={ctxCardio} />);
    await user.selectOptions(screen.getAllByRole("combobox")[1], "pac-riesgo");
    await user.selectOptions(screen.getAllByRole("combobox")[2], "traumatologia");
    await user.type(screen.getByPlaceholderText(/Qué necesitas del otro especialista/), "Deterioro agudo, valorar ingreso conjunto por favor");
    // La IA sugiere "urgent" (NEWS2 alta); el selector de prioridad se deja en
    // su valor por defecto "routine" → la firma NO acepta la sugerencia.
    expect(screen.getByText(/Prioridad sugerida por IA:/).textContent).toContain("urgente");
    await user.click(screen.getByText("✓ Firmar y enviar interconsulta"));

    const sr = repo.buscar<ServiceRequest>("ServiceRequest", (s) => s.subject.reference === pid)[0];
    const tarea = repo.buscar<Task>("Task", (t) => t.for?.reference === pid)[0];
    expect(sr.priority).toBe("routine"); // se firmó SIN aceptar la sugerencia
    expect(leerExt(sr, EXT.DECISION_HUMANA)).toBe("editada");

    const auditoriaCreacion = repo.buscar<AuditEvent>("AuditEvent", (a) => a.purposeOfEvent?.[0]?.text === "interconsulta");
    expect(auditoriaCreacion.some((a) => a.entity?.[0]?.what?.reference === `ServiceRequest/${sr.id}`)).toBe(true);
    expect(auditoriaCreacion.some((a) => a.entity?.[0]?.what?.reference === `Task/${tarea.id}`)).toBe(true);
  });
});

// Envoltorios mínimos: el mismo componente con la sesión de cada profesional.
function CrearPanel({ ctx }: { ctx: ContextoExtension }) {
  const Panel = crearPanelEspecialista(ctx);
  return <Panel />;
}
function ResponderPanel({ ctx }: { ctx: ContextoExtension }) {
  const Panel = crearPanelEspecialista(ctx);
  return <Panel />;
}
