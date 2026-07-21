/**
 * EXTENSIÓN 1 · Panel "Consulta": el flujo central del médico.
 * 1) Selección de paciente → BRIEFING preconsulta de 5 puntos (A-06-2).
 * 2) Tarjetas CDSS de seguridad de medicación y revisión +2 años (A-06-3),
 *    ahora con TRES RESPUESTAS del profesional (mejora 2b), con la terminología
 *    de los CPOE reales (GAPS G-13):
 *      · "Mantener pauta actual"  = override — el aviso reaparece en la próxima consulta
 *      · "Retirar de la prescripción" = discontinue — detiene la MedicationRequest
 *      · "Tratamiento crónico/indefinido" = suprimir el aviso (deja de avisar)
 *    Cada respuesta se persiste como DetectedIssue con la clave estable de la
 *    regla y queda auditada.
 * 3) SCRIBE compartido del núcleo (A-06-1 · G-2): inicio automático con
 *    consentimiento verificado (mejora 2a) y doble confirmación al descartar (2c).
 */
import { useState } from "react";
import type { ContextoExtension } from "../../nucleo/extensiones/tipos";
import { Insignia, Seccion, Tarjeta, useCambiosRepositorio } from "../../nucleo/ui/componentes";
import { Scribe } from "../../nucleo/ui/Scribe";
import type {
  Appointment, Condition, DetectedIssue, DocumentReference, Encounter, Flag,
  MedicationRequest, Observation, Patient, ServiceRequest, Task,
} from "../../nucleo/fhir/tipos";
import { CODIGOS_TAREA, EXT } from "../../nucleo/fhir/tipos";
import { ahora, edad, fechaCorta, leerExt, nombreDe, nuevoId, ponerExt, refDe } from "../../nucleo/fhir/utilidades";
import type { DeteccionAccion, TarjetaCDSS } from "../../nucleo/ia/pasarela";

export function crearPanelConsulta(ctx: ContextoExtension) {
  return function PanelConsulta() {
    useCambiosRepositorio(ctx.repo);
    const pacientes = ctx.repo.buscar<Patient>("Patient");
    const [pacienteId, setPacienteId] = useState<string>(pacientes[0]?.id ?? "");
    const paciente = ctx.repo.leer<Patient>("Patient", pacienteId);

    if (!paciente) return <p>No hay pacientes en el repositorio.</p>;

    return (
      <>
        <Seccion
          titulo="Consulta"
          extra={
            <select style={{ width: "auto" }} value={pacienteId} onChange={(e) => setPacienteId(e.target.value)}>
              {pacientes.map((p) => (
                <option key={p.id} value={p.id}>{nombreDe(p)}</option>
              ))}
            </select>
          }
        >
          <Briefing ctx={ctx} paciente={paciente} />
        </Seccion>
        <Seccion titulo="Avisos de seguridad (CDSS)">
          <TarjetasCDSS ctx={ctx} paciente={paciente} />
        </Seccion>
        <Seccion titulo="Documentación de la consulta (scribe)">
          <Scribe
            ctx={ctx}
            paciente={paciente}
            opciones={{
              tipoNota: "Nota de consulta",
              autoInicio: true,
              ejemplo:
                "Ejemplo para probar: La paciente refiere dolor lumbar desde hace tres semanas que no cede con paracetamol. " +
                "Exploración: tensión 145 sobre 92, dolor a la palpación paravertebral. " +
                "Derivo a traumatología. Control en 2 semanas. Necesita justificante para el trabajo.",
              alProponerAccion: (p, a) => proponerAccion(ctx, p, a),
            }}
          />
        </Seccion>
      </>
    );
  };
}

// ---------- A-06-2 · Briefing preconsulta: la ficha de 5 puntos ----------

function Briefing({ ctx, paciente }: { ctx: ContextoExtension; paciente: Patient }) {
  const pid = `Patient/${paciente.id}`;
  const condiciones = ctx.repo.buscar<Condition>("Condition", (c) => c.subject.reference === pid && c.clinicalStatus?.text === "active");
  const medicaciones = ctx.repo.buscar<MedicationRequest>("MedicationRequest", (m) => m.subject.reference === pid && m.status === "active");
  const flags = ctx.repo.buscar<Flag>("Flag", (f) => f.subject.reference === pid && f.status === "active");
  const ultimaVisita = ctx.repo.buscar<Encounter>("Encounter", (e) => e.subject.reference === pid && e.status === "finished")[0];
  const observaciones = ctx.repo.buscar<Observation>("Observation", (o) => o.subject.reference === pid).slice(0, 3);

  return (
    <Tarjeta>
      <div className="fila separada">
        <h3>
          {nombreDe(paciente)} · {edad(paciente.birthDate)} años{" "}
          {flags.map((f) => (
            <Insignia key={f.id} tipo="alerta">⚑ {f.code.text}</Insignia>
          ))}
        </h3>
        <Insignia tipo="neutra">Briefing preconsulta · 5 puntos</Insignia>
      </div>
      <div className="rejilla-2" style={{ marginTop: "0.5rem" }}>
        <div>
          <label>1 · Problemas activos</label>
          <p>{condiciones.length ? condiciones.map((c) => c.code.text).join(" · ") : "Ninguno registrado"}</p>
          <label style={{ marginTop: "0.5rem" }}>2 · Medicación activa</label>
          <p>{medicaciones.length ? medicaciones.map((m) => m.medicationCodeableConcept.text).join(" · ") : "Sin medicación activa"}</p>
          <label style={{ marginTop: "0.5rem" }}>3 · Última visita</label>
          <p>
            {ultimaVisita
              ? `${fechaCorta(ultimaVisita.period?.start)} — ${ultimaVisita.reasonCode?.[0]?.text ?? "sin motivo registrado"}`
              : "Sin visitas previas"}
          </p>
        </div>
        <div>
          <label>4 · Últimos datos (RPM y consulta)</label>
          {observaciones.length ? (
            observaciones.map((o) => (
              <p key={o.id} className="dato-clinico">
                {o.code.text}: {o.valueQuantity ? `${o.valueQuantity.value} ${o.valueQuantity.unit}` : o.note?.[0]?.text ?? "—"}{" "}
                <small>({fechaCorta(o.effectiveDateTime)})</small>
              </p>
            ))
          ) : (
            <p>Sin datos recientes</p>
          )}
          <label style={{ marginTop: "0.5rem" }}>5 · Pendientes</label>
          <Pendientes ctx={ctx} pid={pid} />
        </div>
      </div>
      <p className="nota-pie">Generado por el núcleo a partir de la historia (A-06-2). No sustituye la lectura de la HC completa.</p>
    </Tarjeta>
  );
}

function Pendientes({ ctx, pid }: { ctx: ContextoExtension; pid: string }) {
  const derivaciones = ctx.repo.buscar("ServiceRequest", (s: any) => s.subject?.reference === pid && (s.status === "active" || s.status === "draft"));
  const tareas = ctx.repo.buscar("Task", (t: any) => t.for?.reference === pid && t.status !== "completed" && t.status !== "rejected");
  if (!derivaciones.length && !tareas.length) return <p>Nada pendiente</p>;
  return (
    <p>
      {derivaciones.length > 0 && `${derivaciones.length} derivación(es) en curso. `}
      {tareas.length > 0 && `${tareas.length} tarea(s)/alerta(s) abiertas.`}
    </p>
  );
}

// ---------- A-06-3 · Tarjetas CDSS con tres respuestas persistentes (mejora 2b) ----------

type RespuestaCDSS = "mantener" | "retirada" | "cronico";

/** Última respuesta registrada del profesional para una regla (DetectedIssue con clave estable). */
function respuestaRegistrada(ctx: ContextoExtension, claveRegla: string): { respuesta: RespuestaCDSS; fecha?: string } | null {
  const issue = ctx.repo.buscar<DetectedIssue>("DetectedIssue", (i) => leerExt(i, EXT.CLAVE_REGLA) === claveRegla)[0];
  const respuesta = issue ? (leerExt(issue, EXT.RESPUESTA_CDSS) as RespuestaCDSS | undefined) : undefined;
  if (!issue || !respuesta) return null;
  return { respuesta, fecha: issue.mitigation?.[issue.mitigation.length - 1]?.date };
}

function esHoy(iso?: string): boolean {
  if (!iso) return false;
  return new Date(iso).toDateString() === new Date().toDateString();
}

function TarjetasCDSS({ ctx, paciente }: { ctx: ContextoExtension; paciente: Patient }) {
  const [motivos, setMotivos] = useState<Record<string, string>>({});
  const [retirarId, setRetirarId] = useState<Record<string, string>>({}); // qué medicación retirar en tarjetas con 2 implicadas

  const medicaciones = ctx.repo.buscar<MedicationRequest>(
    "MedicationRequest",
    (m) => m.subject.reference === `Patient/${paciente.id}`
  );
  const tarjetas = ctx.ia.evaluarMedicacion(medicaciones);

  // Filtro por respuesta previa: 'cronico' no vuelve a avisar; 'mantener' reaparece
  // en la próxima consulta (operativamente: al día siguiente — DECISIONES D-19).
  const silenciadas = tarjetas.filter((t) => respuestaRegistrada(ctx, t.claveRegla)?.respuesta === "cronico");
  const visibles = tarjetas.filter((t) => {
    const r = respuestaRegistrada(ctx, t.claveRegla);
    if (!r) return true;
    if (r.respuesta === "cronico") return false;
    if (r.respuesta === "mantener") return !esHoy(r.fecha);
    return true; // 'retirada' desaparece sola al detenerse la medicación
  });

  function responder(t: TarjetaCDSS, respuesta: RespuestaCDSS) {
    const motivo = motivos[t.id]?.trim();

    // 'Retirar de la prescripción' (discontinue): detiene la MedicationRequest elegida.
    if (respuesta === "retirada") {
      const idMed = t.medicacionesImplicadas.length > 1 ? retirarId[t.id] ?? t.medicacionesImplicadas[0] : t.medicacionesImplicadas[0];
      const med = ctx.repo.leer<MedicationRequest>("MedicationRequest", idMed);
      if (!med) return;
      med.status = "stopped";
      ponerExt(med, EXT.DECISION_HUMANA, "aceptada"); // el médico acepta la sugerencia de seguridad
      ctx.repo.guardar(med);
      ctx.auditoria.registrar("U", `Medicación retirada de la prescripción tras aviso CDSS: ${med.medicationCodeableConcept.text}${motivo ? ` — motivo: ${motivo}` : ""}`, med, "seguridad-medicacion", "aceptada");
    }

    // Persistir la respuesta como DetectedIssue con la clave estable de la regla.
    let issue = ctx.repo.buscar<DetectedIssue>("DetectedIssue", (i) => leerExt(i, EXT.CLAVE_REGLA) === t.claveRegla)[0];
    if (!issue) {
      issue = {
        resourceType: "DetectedIssue",
        id: nuevoId("issue"),
        status: "preliminary",
        code: { text: "aviso-cdss" },
        severity: t.indicator === "critical" ? "high" : t.indicator === "warning" ? "moderate" : "low",
        patient: refDe("Patient", paciente.id, nombreDe(paciente)),
        identifiedDateTime: ahora(),
        detail: t.resumen,
        implicated: t.medicacionesImplicadas.map((id) => refDe("MedicationRequest", id)),
      };
      ponerExt(issue, EXT.ORIGEN, "ia");
      ponerExt(issue, EXT.CLAVE_REGLA, t.claveRegla);
    }
    ponerExt(issue, EXT.RESPUESTA_CDSS, respuesta);
    issue.status = respuesta === "retirada" ? "mitigated" : respuesta === "cronico" ? "final" : "preliminary";
    const ETIQUETA: Record<RespuestaCDSS, string> = {
      mantener: "Mantener pauta actual (override) — el aviso reaparecerá en la próxima consulta",
      retirada: "Retirar de la prescripción (discontinue)",
      cronico: "Tratamiento crónico/indefinido — dejar de avisar",
    };
    issue.mitigation = [
      ...(issue.mitigation ?? []),
      { action: { text: `${ETIQUETA[respuesta]}${motivo ? ` · motivo: ${motivo}` : ""}` }, date: ahora(), author: refDe("Practitioner", ctx.sesion.practitionerId, ctx.sesion.nombre) },
    ];
    ctx.repo.guardar(issue);
    ctx.auditoria.registrar("U", `Respuesta a aviso CDSS «${t.resumen}»: ${ETIQUETA[respuesta]}`, issue, "seguridad-medicacion");
  }

  function reactivar(t: TarjetaCDSS) {
    const issue = ctx.repo.buscar<DetectedIssue>("DetectedIssue", (i) => leerExt(i, EXT.CLAVE_REGLA) === t.claveRegla)[0];
    if (!issue) return;
    ponerExt(issue, EXT.RESPUESTA_CDSS, "mantener"); // vuelve al circuito normal (reaparece)
    issue.status = "preliminary";
    issue.mitigation = [...(issue.mitigation ?? []), { action: { text: "Aviso reactivado por el profesional" }, date: ahora() }];
    ctx.repo.guardar(issue);
    ctx.auditoria.registrar("U", `Aviso CDSS reactivado: ${t.resumen}`, issue, "seguridad-medicacion");
  }

  if (!tarjetas.length) return <Tarjeta><p>Sin avisos para este paciente.</p></Tarjeta>;
  return (
    <>
      {visibles.map((t) => {
        const respuestaPrevia = respuestaRegistrada(ctx, t.claveRegla);
        const medsImplicadas = t.medicacionesImplicadas
          .map((id) => ctx.repo.leer<MedicationRequest>("MedicationRequest", id))
          .filter(Boolean) as MedicationRequest[];
        return (
          <Tarjeta key={t.id}>
            <div className="fila separada">
              <strong>{t.resumen}</strong>
              <Insignia tipo={t.indicator === "critical" ? "alerta" : t.indicator === "warning" ? "aviso" : "neutra"}>
                {t.indicator === "critical" ? "Crítico" : t.indicator === "warning" ? "Precaución" : "Informativo"}
              </Insignia>
            </div>
            <p>{t.detalle}</p>
            {respuestaPrevia?.respuesta === "mantener" && (
              <p><Insignia tipo="neutra">Reaparecido</Insignia> <small>En la consulta anterior se decidió mantener la pauta ({fechaCorta(respuestaPrevia.fecha)}).</small></p>
            )}
            <label style={{ marginTop: "0.4rem" }}>Motivo (opcional — queda auditado)</label>
            <input
              value={motivos[t.id] ?? ""}
              onChange={(e) => setMotivos({ ...motivos, [t.id]: e.target.value })}
              placeholder="p. ej. beneficio supera el riesgo, pauta de hematología…"
            />
            <div className="fila" style={{ marginTop: "0.5rem" }}>
              <button onClick={() => responder(t, "mantener")}>Mantener pauta actual</button>
              {medsImplicadas.length > 1 && (
                <select style={{ width: "auto" }} value={retirarId[t.id] ?? medsImplicadas[0].id} onChange={(e) => setRetirarId({ ...retirarId, [t.id]: e.target.value })}>
                  {medsImplicadas.map((m) => <option key={m.id} value={m.id}>{m.medicationCodeableConcept.text}</option>)}
                </select>
              )}
              <button className="peligro" onClick={() => responder(t, "retirada")}>Retirar de la prescripción</button>
              <button onClick={() => responder(t, "cronico")}>Tratamiento crónico/indefinido</button>
            </div>
            <p className="nota-pie">
              «Mantener pauta» = override: el aviso reaparecerá en la próxima consulta. «Tratamiento crónico» deja de
              avisar (el aviso sigue visible en la pestaña Medicación y puede reactivarse). Terminología de los CPOE
              reales (GAPS G-13). Fuente de la regla: {t.fuente}. La decisión clínica es tuya (Ley 41/2002).
            </p>
          </Tarjeta>
        );
      })}
      {visibles.length === 0 && <Tarjeta><p>Sin avisos pendientes para este paciente en esta consulta.</p></Tarjeta>}
      {silenciadas.length > 0 && (
        <Tarjeta>
          <small>
            {silenciadas.length} aviso(s) silenciado(s) como tratamiento crónico/indefinido:{" "}
            {silenciadas.map((t) => (
              <span key={t.id}>
                {t.resumen} <button style={{ fontSize: "0.72rem", padding: "0.1rem 0.4rem" }} onClick={() => reactivar(t)}>volver a avisar</button>{" "}
              </span>
            ))}
          </small>
        </Tarjeta>
      )}
    </>
  );
}

// ---------- Acciones detectadas por el scribe → propuestas (nunca se ejecutan solas) ----------

export function proponerAccion(ctx: ContextoExtension, paciente: Patient, a: DeteccionAccion) {
  const pacienteRef = refDe("Patient", paciente.id, nombreDe(paciente));
  const descripcion = `Propuesta creada desde scribe: ${a.tipo} — ${a.detalle}`;
  // HUECOS AUD-1/AUD-2: cada propuesta detectada por el scribe (hasta 4 por
  // consulta: derivación, cita, documento, tarea a otro rol) es un recurso
  // distinto y necesita SU PROPIO AuditEvent enlazado por entity.what — antes
  // se emitía un único registrar(..., undefined, ...) que no referenciaba
  // ningún recurso concreto.
  if (a.tipo === "derivacion") {
    const sr: ServiceRequest = {
      resourceType: "ServiceRequest",
      id: nuevoId("der"),
      status: "draft" as const,
      intent: "proposal" as const,
      category: [{ text: "derivacion" }],
      code: { text: a.detalle.replace(/^Derivación a\s*/i, "") },
      subject: pacienteRef,
      authoredOn: ahora(),
      note: [{ text: `Detectada en consulta: «${a.fragmento.slice(0, 140)}»`, time: ahora() }],
    };
    ponerExt(sr, EXT.ORIGEN, "ia");
    ctx.repo.guardar(sr);
    ctx.eventos.publicar("derivacion.propuesta", sr.id);
    ctx.auditoria.auditarCreacionMultiple([{ recurso: sr, descripcion }], "accion-detectada-en-consulta");
  } else if (a.tipo === "cita") {
    const ap: Appointment = {
      resourceType: "Appointment",
      id: nuevoId("cita"),
      status: "proposed" as const,
      description: a.detalle,
      participant: [{ actor: pacienteRef, status: "needs-action" as const }],
    };
    ponerExt(ap, EXT.ORIGEN, "ia");
    ctx.repo.guardar(ap);
    ctx.auditoria.auditarCreacionMultiple([{ recurso: ap, descripcion }], "accion-detectada-en-consulta");
  } else if (a.tipo === "documento") {
    const esJustificante = /justificante/i.test(a.detalle);
    const doc: DocumentReference = {
      resourceType: "DocumentReference",
      id: nuevoId("doc"),
      status: "current" as const,
      docStatus: "preliminary" as const,
      type: { text: esJustificante ? "Justificante de asistencia" : a.detalle },
      subject: pacienteRef,
      date: ahora(),
      content: [{ attachment: { contentType: "text/plain", title: a.detalle } }],
    };
    ponerExt(doc, EXT.ORIGEN, "ia");
    ctx.repo.guardar(doc);
    ctx.auditoria.auditarCreacionMultiple([{ recurso: doc, descripcion }], "accion-detectada-en-consulta");
  } else {
    const rolDestino = /enfermer/i.test(a.detalle) ? "enfermeria" : "administracion";
    const t: Task = {
      resourceType: "Task",
      id: nuevoId("tarea"),
      status: "requested" as const,
      intent: "order" as const,
      code: { text: CODIGOS_TAREA.PETICION_ROL },
      description: a.detalle,
      for: pacienteRef,
      requester: refDe("Practitioner", ctx.sesion.practitionerId, ctx.sesion.nombre),
      owner: { display: rolDestino },
      authoredOn: ahora(),
    };
    ponerExt(t, EXT.ORIGEN, "ia");
    ctx.repo.guardar(t);
    ctx.eventos.publicar("tarea.creada", t.id);
    ctx.auditoria.auditarCreacionMultiple([{ recurso: t, descripcion }], "accion-detectada-en-consulta");
  }
}
