/**
 * EXTENSIÓN 1 · Médico de familia — test de circuito completo.
 *
 * dato de entrada → sugerencia de la pasarela IA → validación/edición humana
 * → firma (rol medico-familia) → AuditEvent.
 *
 * Circuito elegido: DERIVACIÓN (A-06-5). Es el más representativo porque
 * pasa por dos motores de IA encadenados (priorizarDerivacion + redactarVolante)
 * y dos AuditEvent (creación del borrador + firma), ambos con decisión humana
 * explícita registrada (EXT.DECISION_HUMANA).
 */
import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Repositorio } from "../../nucleo/almacen/repositorio";
import { Autenticacion, USUARIOS_DEMO } from "../../nucleo/auth/auth";
import { Auditoria } from "../../nucleo/auditoria/auditoria";
import { BusDeEventos } from "../../nucleo/eventos/bus";
import { pasarelaIA } from "../../nucleo/ia/pasarela";
import type { ContextoExtension } from "../../nucleo/extensiones/tipos";
import type { ServiceRequest, AuditEvent, DocumentReference, Patient, Task } from "../../nucleo/fhir/tipos";
import { CODIGOS_TAREA, EXT } from "../../nucleo/fhir/tipos";
import { leerExt } from "../../nucleo/fhir/utilidades";
import { crearPanelDerivaciones } from "./PanelDerivaciones";
import { crearPanelGestion } from "./PanelGestion";
import { proponerAccion } from "./PanelConsulta";

async function construirCtx(): Promise<ContextoExtension> {
  const repo = new Repositorio();
  await repo.iniciar();
  const auth = new Autenticacion();
  const medica = USUARIOS_DEMO.find((u) => u.rol === "medico-familia")!;
  const sesion = auth.entrar(medica.practitionerId, medica.pin);
  const auditoria = new Auditoria(repo, auth);
  const eventos = new BusDeEventos();
  return { repo, auth, sesion, auditoria, eventos, ia: pasarelaIA };
}

function sembrarPaciente(repo: Repositorio) {
  const paciente: Patient = {
    resourceType: "Patient", id: "pac-test",
    name: [{ text: "Paciente de Prueba" }],
    birthDate: "1970-01-01", // <75 años: no añade el criterio de edad a la priorización (evita interferir en el test)
  };
  repo.guardar(paciente);
  return paciente;
}

describe("Extensión Médico de familia — circuito completo (derivación, A-06-5)", () => {
  let ctx: ContextoExtension;

  beforeEach(async () => {
    ctx = await construirCtx();
    sembrarPaciente(ctx.repo);
  });

  it("dato → sugerencia IA → edición humana → firma → AuditEvent, con priorización explicable", async () => {
    const usuario = userEvent.setup();
    const PanelDerivaciones = crearPanelDerivaciones(ctx);
    render(<PanelDerivaciones />);

    // 1) DATO DE ENTRADA: el médico crea el borrador de derivación.
    await usuario.type(screen.getByPlaceholderText("Traumatología, Cardiología…"), "Traumatología");
    await usuario.type(
      screen.getByPlaceholderText("Lumbalgia de 3 semanas sin respuesta a…"),
      "Sospecha de malignidad, dolor incapacitante"
    );
    await usuario.click(screen.getByRole("button", { name: "Crear borrador de volante" }));

    // El borrador nace SIN firmar (intent proposal / status draft).
    let borradores = ctx.repo.buscar<ServiceRequest>("ServiceRequest", (s) => s.status === "draft");
    expect(borradores).toHaveLength(1);
    expect(borradores[0].intent).toBe("proposal");
    expect(leerExt(borradores[0], EXT.DECISION_HUMANA)).toBeUndefined(); // sin decisión humana todavía

    // 2) SUGERENCIA DE LA IA: la tarjeta de borrador muestra la prioridad sugerida
    // y el "porqué" (pasarelaIA.priorizarDerivacion), explicable (AI Act art. 13).
    expect(screen.getByText(/Prioridad sugerida:/)).toBeInTheDocument();

    // 3) VALIDACIÓN/EDICIÓN HUMANA: el médico marca criterios clínicos que
    // CAMBIAN la prioridad sugerida por el motor determinista.
    await usuario.click(screen.getByLabelText("Sospecha de malignidad"));
    await usuario.click(screen.getByLabelText("Dolor incapacitante"));
    // sospechaMaligna(+3) + dolorIncapacitante(+1) = 4 puntos → "asap" (P2 · Preferente)
    expect(await screen.findByText(/Sospecha de malignidad declarada \(\+3\)/)).toBeInTheDocument();
    expect(screen.getAllByText(/P2 · Preferente/).length).toBeGreaterThan(0);

    // Regla estructural: SIN firma, la propuesta sigue sin ser definitiva.
    borradores = ctx.repo.buscar<ServiceRequest>("ServiceRequest", (s) => s.status === "draft");
    expect(borradores).toHaveLength(1);
    expect(ctx.repo.buscar<ServiceRequest>("ServiceRequest", (s) => s.status === "active")).toHaveLength(0);

    // 4) FIRMA por un usuario con rol autorizado (medico-familia, sesión activa).
    await usuario.click(screen.getByRole("button", { name: "✓ Firmar y enviar derivación" }));

    // Tras la firma: intent proposal → order, status draft → active.
    const firmadas = ctx.repo.buscar<ServiceRequest>("ServiceRequest", (s) => s.status === "active");
    expect(firmadas).toHaveLength(1);
    const sr = firmadas[0];
    expect(sr.intent).toBe("order");
    expect(sr.priority).toBe("asap");
    // La decisión humana queda registrada: como se editaron los criterios
    // (mantuvo la prioridad sugerida sin volver a tocar el selector), cuenta "aceptada".
    expect(leerExt(sr, EXT.DECISION_HUMANA)).toBe("aceptada");

    // El volante ENRIQUECIDO (redactarVolante, 2º motor de IA) se genera y
    // adjunta como DocumentReference FINAL en el mismo acto de firma.
    const volanteRef = sr.supportingInfo?.[0]?.reference;
    expect(volanteRef).toMatch(/^DocumentReference\//);
    const volante = ctx.repo.leer<DocumentReference>("DocumentReference", volanteRef!.split("/")[1]);
    expect(volante?.docStatus).toBe("final");

    // 5) REGISTRO EN AuditEvent: coherente (quién, cuándo, qué recurso, qué acción).
    const auditorias = ctx.repo.buscar<AuditEvent>("AuditEvent");
    const auditoriaFirma = auditorias.find((a) => a.entity?.[0]?.description?.includes("Derivación firmada"));
    expect(auditoriaFirma).toBeDefined();
    expect(auditoriaFirma!.action).toBe("U");
    expect(auditoriaFirma!.agent[0].name).toContain("medico-familia"); // QUIÉN (rol autorizado)
    expect(auditoriaFirma!.agent[0].who?.reference).toBe(`Practitioner/${ctx.sesion.practitionerId}`);
    expect(auditoriaFirma!.recorded).toBeTruthy(); // CUÁNDO
    expect(auditoriaFirma!.entity?.[0].what?.reference).toBe(`ServiceRequest/${sr.id}`); // QUÉ RECURSO
    expect(auditoriaFirma!.purposeOfEvent?.[0].text).toBe("priorizacion-derivacion"); // QUÉ ACCIÓN

    // También hubo auditoría en la CREACIÓN del borrador (paso 1).
    expect(auditorias.some((a) => a.entity?.[0]?.description?.includes("Borrador de derivación creado"))).toBe(true);
  });

  it("regla estructural: descartar un borrador NUNCA lo deja en estado firmado/activo", async () => {
    const usuario = userEvent.setup();
    const PanelDerivaciones = crearPanelDerivaciones(ctx);
    const { rerender } = render(<PanelDerivaciones />);

    await usuario.type(screen.getByPlaceholderText("Traumatología, Cardiología…"), "Dermatología");
    await usuario.click(screen.getByRole("button", { name: "Crear borrador de volante" }));
    rerender(<PanelDerivaciones />);

    await usuario.click(await screen.findByRole("button", { name: "Descartar" }));

    expect(ctx.repo.buscar<ServiceRequest>("ServiceRequest", (s) => s.status === "active")).toHaveLength(0);
    expect(ctx.repo.buscar<ServiceRequest>("ServiceRequest", (s) => s.status === "revoked")).toHaveLength(1);
  });

  it("re-priorización en lista de espera exige motivo y queda auditada (autorización explícita)", async () => {
    const usuario = userEvent.setup();
    const PanelDerivaciones = crearPanelDerivaciones(ctx);
    const { rerender } = render(<PanelDerivaciones />);

    await usuario.type(screen.getByPlaceholderText("Traumatología, Cardiología…"), "Neurología");
    await usuario.click(screen.getByRole("button", { name: "Crear borrador de volante" }));
    rerender(<PanelDerivaciones />);
    await usuario.click(await screen.findByRole("button", { name: "✓ Firmar y enviar derivación" }));
    rerender(<PanelDerivaciones />);

    const sr = ctx.repo.buscar<ServiceRequest>("ServiceRequest", (s) => s.status === "active")[0];
    const tarjetaEnLista = screen.getByText(/Neurología/).closest(".tarjeta") as HTMLElement;
    await usuario.click(within(tarjetaEnLista).getByRole("button", { name: /re-priorizar/ }));

    // Botón deshabilitado sin motivo: la re-priorización exige justificación humana.
    const botonAutorizar = screen.getByRole("button", { name: "✓ Autorizar re-priorización" });
    expect(botonAutorizar).toBeDisabled();

    await usuario.type(screen.getByPlaceholderText(/Motivo clínico del cambio/), "El paciente ha empeorado bruscamente");
    expect(botonAutorizar).toBeEnabled();
    await usuario.click(botonAutorizar);

    const auditorias = ctx.repo.buscar<AuditEvent>("AuditEvent");
    expect(
      auditorias.some((a) => a.entity?.[0]?.what?.reference === `ServiceRequest/${sr.id}` && a.entity[0].description?.includes("Re-priorización autorizada"))
    ).toBe(true);
  });
});

describe("Extensión Médico de familia — PanelGestion.Tareas filtra por pertenencia declarada, no por exclusión (INFORME_CALIDAD.md §1.2.a)", () => {
  let ctx: ContextoExtension;

  beforeEach(async () => {
    ctx = await construirCtx();
    sembrarPaciente(ctx.repo);
  });

  it("NO muestra tareas de otros roles (alerta NEWS2, relevo de turno, interconsulta ajena) y SÍ muestra las suyas (petición a otro rol, informe de alta)", () => {
    // Tareas que pertenecen a OTROS roles: con el filtro de EXCLUSIÓN anterior
    // (t.code?.text !== "alerta-rpm" && !== "seguimiento-derivacion" && !== "tarea-personal")
    // estas tres se colaban en la bandeja del médico de familia sin pertenecerle.
    const alertaNews2: Task = {
      resourceType: "Task", id: "fuga-news2", status: "requested", intent: "proposal",
      code: { text: CODIGOS_TAREA.ALERTA_NEWS2 },
      description: "FUGA: alerta NEWS2 de enfermería hospitalaria",
      owner: { display: "enfermeria-hospitalaria" }, authoredOn: new Date().toISOString(),
    };
    const relevoTurno: Task = {
      resourceType: "Task", id: "fuga-relevo", status: "requested", intent: "order",
      code: { text: CODIGOS_TAREA.RELEVO_TURNO },
      description: "FUGA: relevo de turno de planta",
      owner: { display: "enfermeria-hospitalaria" }, authoredOn: new Date().toISOString(),
    };
    const interconsultaAjena: Task = {
      resourceType: "Task", id: "fuga-ic", status: "requested", intent: "order",
      code: { text: CODIGOS_TAREA.INTERCONSULTA },
      description: "FUGA: interconsulta entre otros especialistas",
      owner: { display: "cardiologia" },
      requester: { reference: "Practitioner/prof-traumato", display: "Dr. Otro Especialista" },
      authoredOn: new Date().toISOString(),
    };
    // Tareas que SÍ pertenecen a esta bandeja.
    const peticionPropia: Task = {
      resourceType: "Task", id: "propia-peticion", status: "requested", intent: "order",
      code: { text: CODIGOS_TAREA.PETICION_ROL },
      description: "Petición propia a enfermería desde el scribe",
      owner: { display: "enfermeria" },
      requester: { reference: `Practitioner/${ctx.sesion.practitionerId}`, display: ctx.sesion.nombre },
      authoredOn: new Date().toISOString(),
    };
    const informeAltaPropio: Task = {
      resourceType: "Task", id: "propia-alta", status: "requested", intent: "order",
      code: { text: CODIGOS_TAREA.INFORME_ALTA },
      description: "Aviso de informe de alta para medicina de familia",
      owner: { display: "medico-familia" }, authoredOn: new Date().toISOString(),
    };
    [alertaNews2, relevoTurno, interconsultaAjena, peticionPropia, informeAltaPropio].forEach((t) => ctx.repo.guardar(t));

    const PanelGestion = crearPanelGestion(ctx);
    render(<PanelGestion />);

    expect(screen.queryByText(/FUGA:/)).not.toBeInTheDocument();
    expect(screen.getByText("Petición propia a enfermería desde el scribe")).toBeInTheDocument();
    expect(screen.getByText("Aviso de informe de alta para medicina de familia")).toBeInTheDocument();
  });
});

describe("Extensión Médico de familia — proponerAccion audita CADA recurso por separado (HUECOS AUD-1/AUD-2)", () => {
  let ctx: ContextoExtension;
  let paciente: Patient;

  beforeEach(async () => {
    ctx = await construirCtx();
    paciente = sembrarPaciente(ctx.repo);
  });

  it("una derivación detectada por el scribe deja un AuditEvent enlazado a ESE ServiceRequest (no uno genérico sin recurso)", () => {
    proponerAccion(ctx, paciente, { tipo: "derivacion", detalle: "Derivación a Cardiología", fragmento: "la derivo a cardiología" });

    const sr = ctx.repo.buscar<ServiceRequest>("ServiceRequest", (s) => s.subject.reference === `Patient/${paciente.id}`)[0];
    expect(sr).toBeDefined();
    const auditorias = ctx.repo.buscar<AuditEvent>("AuditEvent");
    const propia = auditorias.find((a) => a.entity?.[0]?.what?.reference === `ServiceRequest/${sr.id}`);
    expect(propia).toBeDefined();
    expect(propia!.purposeOfEvent?.[0]?.text).toBe("accion-detectada-en-consulta");
    // Regla estructural del hueco: NINGÚN AuditEvent de esta acción queda sin recurso (entity.what indefinido).
    expect(auditorias.every((a) => a.entity?.[0]?.what !== undefined)).toBe(true);
  });

  it("una derivación Y un documento detectados en la MISMA consulta dejan DOS AuditEvent distintos, cada uno enlazado a su propio recurso", () => {
    proponerAccion(ctx, paciente, { tipo: "derivacion", detalle: "Derivación a Neumología", fragmento: "…" });
    proponerAccion(ctx, paciente, { tipo: "documento", detalle: "justificante de asistencia", fragmento: "…" });

    const sr = ctx.repo.buscar<ServiceRequest>("ServiceRequest", (s) => s.subject.reference === `Patient/${paciente.id}`)[0];
    const doc = ctx.repo.buscar<DocumentReference>("DocumentReference", (d) => d.subject?.reference === `Patient/${paciente.id}`)[0];
    const auditorias = ctx.repo.buscar<AuditEvent>("AuditEvent", (a) => a.purposeOfEvent?.[0]?.text === "accion-detectada-en-consulta");
    expect(auditorias).toHaveLength(2); // antes: un único evento genérico compartido
    expect(auditorias.some((a) => a.entity?.[0]?.what?.reference === `ServiceRequest/${sr.id}`)).toBe(true);
    expect(auditorias.some((a) => a.entity?.[0]?.what?.reference === `DocumentReference/${doc.id}`)).toBe(true);
  });
});
