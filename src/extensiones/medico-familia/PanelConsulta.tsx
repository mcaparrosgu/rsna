/**
 * EXTENSIÓN 1 · Panel "Consulta": el flujo central del médico.
 * 1) Selección de paciente → BRIEFING preconsulta de 5 puntos (A-06-2).
 * 2) Tarjetas CDSS de seguridad de medicación y revisión +2 años (A-06-3 + transversales).
 * 3) SCRIBE: consentimiento → escucha/transcripción → borrador SOAP → revisión → FIRMA (A-06-1).
 *    Al firmar, las acciones detectadas se convierten en propuestas (derivación, cita, documento, tarea).
 */
import { useMemo, useRef, useState } from "react";
import type { ContextoExtension } from "../../nucleo/extensiones/tipos";
import { Insignia, Seccion, Tarjeta, useCambiosRepositorio } from "../../nucleo/ui/componentes";
import type {
  Appointment, Condition, Consent, DocumentReference, Encounter, Flag, MedicationRequest,
  Observation, Patient, ServiceRequest, Task,
} from "../../nucleo/fhir/tipos";
import { EXT } from "../../nucleo/fhir/tipos";
import {
  ahora, edad, fechaCorta, fechaHora, nombreDe, nuevoId, ponerExt, refDe,
} from "../../nucleo/fhir/utilidades";
import type { DeteccionAccion, NotaEstructurada } from "../../nucleo/ia/pasarela";

// ---- Reconocimiento de voz del navegador (Web Speech API, estándar W3C — GAPS G-2) ----
type Reconocedor = { start: () => void; stop: () => void } | null;
function crearReconocedor(alTexto: (t: string) => void): Reconocedor {
  const w = window as unknown as { SpeechRecognition?: any; webkitSpeechRecognition?: any };
  const Clase = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  if (!Clase) return null;
  const r = new Clase();
  r.lang = "es-ES";
  r.continuous = true;
  r.interimResults = false;
  r.onresult = (ev: any) => {
    let texto = "";
    for (let i = ev.resultIndex; i < ev.results.length; i++) texto += ev.results[i][0].transcript + ". ";
    alTexto(texto);
  };
  return r;
}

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
          <Scribe ctx={ctx} paciente={paciente} />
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

// ---------- A-06-3 · Tarjetas CDSS (formato CDS Hooks) ----------

function TarjetasCDSS({ ctx, paciente }: { ctx: ContextoExtension; paciente: Patient }) {
  const medicaciones = ctx.repo.buscar<MedicationRequest>(
    "MedicationRequest",
    (m) => m.subject.reference === `Patient/${paciente.id}`
  );
  const tarjetas = ctx.ia.evaluarMedicacion(medicaciones);
  if (!tarjetas.length) return <Tarjeta><p>Sin avisos para este paciente.</p></Tarjeta>;
  return (
    <>
      {tarjetas.map((t) => (
        <Tarjeta key={t.id}>
          <div className="fila separada">
            <strong>{t.resumen}</strong>
            <Insignia tipo={t.indicator === "critical" ? "alerta" : t.indicator === "warning" ? "aviso" : "neutra"}>
              {t.indicator === "critical" ? "Crítico" : t.indicator === "warning" ? "Precaución" : "Informativo"}
            </Insignia>
          </div>
          <p>{t.detalle}</p>
          <p className="nota-pie">Fuente de la regla: {t.fuente}. Es una sugerencia — la decisión clínica es tuya (Ley 41/2002).</p>
        </Tarjeta>
      ))}
    </>
  );
}

// ---------- A-06-1 · Scribe: consentimiento → transcripción → borrador → firma ----------

function Scribe({ ctx, paciente }: { ctx: ContextoExtension; paciente: Patient }) {
  const [transcripcion, setTranscripcion] = useState("");
  const [escuchando, setEscuchando] = useState(false);
  const [nota, setNota] = useState<NotaEstructurada | null>(null);
  const [editada, setEditada] = useState(false);
  const reconocedor = useRef<Reconocedor>(null);

  const consentimiento = ctx.repo.buscar<Consent>(
    "Consent",
    (c) => c.patient.reference === `Patient/${paciente.id}` && c.status === "active" &&
      c.category.some((cat) => cat.text === "grabacion-consulta") && c.provision?.type === "permit"
  )[0];

  const soportaVoz = useMemo(
    () => Boolean((window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition),
    []
  );

  function alternarEscucha() {
    if (escuchando) {
      reconocedor.current?.stop();
      setEscuchando(false);
      return;
    }
    reconocedor.current = crearReconocedor((t) => setTranscripcion((prev) => prev + t));
    reconocedor.current?.start();
    setEscuchando(true);
    ctx.auditoria.registrar("E", `Inicio de captura de audio de consulta (consentimiento ${consentimiento?.id})`, undefined, "documentacion-asistida");
  }

  function generarBorrador() {
    const n = ctx.ia.estructurarNota(transcripcion);
    setNota(n);
    setEditada(false);
    ctx.auditoria.registrar("C", "Borrador de nota generado por IA (pendiente de revisión)", undefined, "documentacion-asistida");
  }

  function firmar() {
    if (!nota) return;
    const texto =
      `NOTA DE CONSULTA (SOAP)\n\nS · ${nota.subjetivo}\n\nO · ${nota.objetivo}\n\nV · ${nota.valoracion}\n\nP · ${nota.plan}`;
    const doc: DocumentReference = {
      resourceType: "DocumentReference",
      id: nuevoId("doc"),
      status: "current",
      docStatus: "final", // firmada
      type: { text: "Nota de consulta" },
      subject: refDe("Patient", paciente.id, nombreDe(paciente)),
      date: ahora(),
      author: [refDe("Practitioner", ctx.sesion.practitionerId, ctx.sesion.nombre)],
      description: nota.codigosCIESugeridos.map((c) => `${c.display} (${c.code})`).join("; "),
      content: [{ attachment: { contentType: "text/plain", data: btoa(unescape(encodeURIComponent(texto))), title: "nota-soap.txt" } }],
    };
    ponerExt(doc, EXT.ORIGEN, "ia");
    ponerExt(doc, EXT.DECISION_HUMANA, editada ? "editada" : "aceptada"); // D-16
    ctx.repo.guardar(doc);
    ctx.auditoria.registrar("U", `Nota firmada (borrador IA ${editada ? "EDITADO" : "aceptado tal cual"})`, doc, "documentacion-asistida");

    // Las acciones detectadas pasan a propuestas para sus paneles (nunca se ejecutan solas).
    for (const a of nota.accionesDetectadas) proponerAccion(ctx, paciente, a);
    setNota(null);
    setTranscripcion("");
  }

  if (!consentimiento) {
    return (
      <Tarjeta>
        <p>
          <Insignia tipo="alerta">Bloqueado</Insignia> No consta consentimiento activo de grabación de consulta para este
          paciente. El scribe no puede activarse sin él (RGPD art. 9 — ver supervision-normativas/).
        </p>
      </Tarjeta>
    );
  }

  return (
    <>
      <Tarjeta>
        <div className="fila separada">
          <span>
            <Insignia tipo="firmado">Consentimiento verificado</Insignia>{" "}
            <small>grabación de consulta · {fechaCorta(consentimiento.dateTime)}</small>
          </span>
          {soportaVoz ? (
            <button className={escuchando ? "peligro" : "primario"} onClick={alternarEscucha}>
              {escuchando ? "■ Detener escucha" : "● Escuchar consulta"}
            </button>
          ) : (
            <Insignia tipo="neutra">Este navegador no expone micrófono — usa el modo texto</Insignia>
          )}
        </div>
        <label style={{ marginTop: "0.6rem" }}>Transcripción de la consulta (editable)</label>
        <textarea
          value={transcripcion}
          onChange={(e) => setTranscripcion(e.target.value)}
          placeholder={
            "Ejemplo para probar: La paciente refiere dolor lumbar desde hace tres semanas que no cede con paracetamol. " +
            "Exploración: tensión 145 sobre 92, dolor a la palpación paravertebral. " +
            "Derivo a traumatología. Control en 2 semanas. Necesita justificante para el trabajo."
          }
        />
        <div className="fila" style={{ marginTop: "0.5rem" }}>
          <button className="primario" disabled={!transcripcion.trim()} onClick={generarBorrador}>
            Generar borrador de nota
          </button>
        </div>
      </Tarjeta>

      {nota && (
        <Tarjeta borradorIA>
          <div className="fila separada">
            <h3>Borrador de nota SOAP</h3>
            <Insignia tipo="ia">Propuesta de IA · sin firmar</Insignia>
          </div>
          {(["subjetivo", "objetivo", "valoracion", "plan"] as const).map((campo) => (
            <div key={campo}>
              <label>{campo === "valoracion" ? "Valoración" : campo[0].toUpperCase() + campo.slice(1)}</label>
              <textarea
                style={{ minHeight: 56 }}
                value={nota[campo]}
                onChange={(e) => {
                  setNota({ ...nota, [campo]: e.target.value });
                  setEditada(true);
                }}
              />
            </div>
          ))}
          {nota.accionesDetectadas.length > 0 && (
            <>
              <label style={{ marginTop: "0.5rem" }}>Acciones detectadas en la conversación (se crearán como propuestas al firmar)</label>
              {nota.accionesDetectadas.map((a, i) => (
                <p key={i}>
                  <Insignia tipo="ia">{a.tipo}</Insignia> {a.detalle}{" "}
                  <small>· disparada por: «{a.fragmento.slice(0, 90)}»</small>
                </p>
              ))}
            </>
          )}
          <div className="fila" style={{ marginTop: "0.6rem" }}>
            <button className="primario" onClick={firmar}>✓ Revisar y firmar</button>
            <button onClick={() => setNota(null)}>Descartar borrador</button>
          </div>
          <p className="nota-pie">
            Nada de este borrador entra en la historia hasta tu firma. La firma registra si lo aceptaste tal cual o lo
            editaste (AuditEvent — AI Act art. 12/14).
          </p>
        </Tarjeta>
      )}

      <HistorialNotas ctx={ctx} paciente={paciente} />
    </>
  );
}

/** Convierte una acción detectada por el scribe en una PROPUESTA en el recurso adecuado. */
function proponerAccion(ctx: ContextoExtension, paciente: Patient, a: DeteccionAccion) {
  const pacienteRef = refDe("Patient", paciente.id, nombreDe(paciente));
  if (a.tipo === "derivacion") {
    const sr: ServiceRequest = {
      resourceType: "ServiceRequest",
      id: nuevoId("der"),
      status: "draft" as const,
      intent: "proposal" as const,
      code: { text: a.detalle.replace(/^Derivación a\s*/i, "") },
      subject: pacienteRef,
      authoredOn: ahora(),
      note: [{ text: `Detectada en consulta: «${a.fragmento.slice(0, 140)}»`, time: ahora() }],
    };
    ponerExt(sr, EXT.ORIGEN, "ia");
    ctx.repo.guardar(sr);
    ctx.eventos.publicar("derivacion.propuesta", sr.id);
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
  } else if (a.tipo === "documento") {
    const doc: DocumentReference = {
      resourceType: "DocumentReference",
      id: nuevoId("doc"),
      status: "current" as const,
      docStatus: "preliminary" as const,
      type: { text: a.detalle },
      subject: pacienteRef,
      date: ahora(),
      content: [{ attachment: { contentType: "text/plain", title: a.detalle } }],
    };
    ponerExt(doc, EXT.ORIGEN, "ia");
    ctx.repo.guardar(doc);
  } else {
    const rolDestino = /enfermer/i.test(a.detalle) ? "enfermeria" : "administracion";
    const t: Task = {
      resourceType: "Task",
      id: nuevoId("tarea"),
      status: "requested" as const,
      intent: "order" as const,
      description: a.detalle,
      for: pacienteRef,
      owner: { display: rolDestino },
      authoredOn: ahora(),
    };
    ponerExt(t, EXT.ORIGEN, "ia");
    ctx.repo.guardar(t);
    ctx.eventos.publicar("tarea.creada", t.id);
  }
  ctx.auditoria.registrar("C", `Propuesta creada desde scribe: ${a.tipo} — ${a.detalle}`, undefined, "accion-detectada-en-consulta");
}

function HistorialNotas({ ctx, paciente }: { ctx: ContextoExtension; paciente: Patient }) {
  const notas = ctx.repo.buscar<DocumentReference>(
    "DocumentReference",
    (d) => d.subject?.reference === `Patient/${paciente.id}` && d.type?.text === "Nota de consulta"
  );
  if (!notas.length) return null;
  return (
    <Tarjeta>
      <h3>Notas firmadas de este paciente</h3>
      {notas.map((n) => (
        <p key={n.id}>
          <Insignia tipo="firmado">Firmada</Insignia> {fechaHora(n.date)} · {n.description || "sin códigos"} ·{" "}
          <small>decisión sobre el borrador IA: {n.extension?.find((e) => e.url === EXT.DECISION_HUMANA)?.valueString}</small>
        </p>
      ))}
    </Tarjeta>
  );
}
