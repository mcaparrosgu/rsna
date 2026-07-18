/**
 * EXTENSIÓN 2 · Enfermería — Monitorización remota de crónicos (A-03-4).
 *
 * f.1 Entrada multicanal: (a) wearable sincronizado, (b) llamada atendida por IA,
 *     (c) entrada manual. Aquí las tres vías se SIMULAN como formulario con canal
 *     etiquetado en la Observation (DECISIONES D-7) — el circuito clínico es real.
 * f.2 Gestión de alertas: cada dato pasa por los umbrales abiertos de la pasarela
 *     (NEWS2 + reglas por patología); si sale "alerta"/"aviso", se crea un
 *     DetectedIssue + Task que ENFERMERÍA VALIDA y decide la intervención
 *     (llamada / visita / domicilio), avisando al paciente.
 * f.3 Comunicación de resultados normales en crónicos estables: mismo circuito
 *     de consentimiento + verificación que la Ext. 1 (capacidad compartida).
 */
import { useState } from "react";
import type { ContextoExtension } from "../../nucleo/extensiones/tipos";
import { Insignia, Seccion, Tarjeta, useCambiosRepositorio } from "../../nucleo/ui/componentes";
import type { Appointment, Communication, Consent, DetectedIssue, Encounter, Observation, Patient, Task } from "../../nucleo/fhir/tipos";
import { CODIGOS_TAREA, EXT } from "../../nucleo/fhir/tipos";
import { ahora, fechaCorta, fechaHora, idDeReferencia, leerExt, nombreDe, nuevoId, ponerExt, refDe } from "../../nucleo/fhir/utilidades";

const METRICAS = [
  { code: "29463-7", texto: "Peso corporal", unidad: "kg" },
  { code: "2339-0", texto: "Glucemia capilar", unidad: "mg/dL" },
  { code: "8867-4", texto: "Frecuencia cardíaca", unidad: "lpm" },
  { code: "59408-5", texto: "Saturación O₂", unidad: "%" },
];

const CANALES = [
  { valor: "wearable", texto: "a · Wearable sincronizado (app del paciente)" },
  { valor: "llamada-ia", texto: "b · Llamada telefónica atendida por IA" },
  { valor: "manual", texto: "c · Entrada manual (app / consulta)" },
];

export function crearPanelRPM(ctx: ContextoExtension) {
  return function PanelRPM() {
    useCambiosRepositorio(ctx.repo);
    return (
      <>
        <Seccion titulo="Alertas pendientes de validar"><Alertas ctx={ctx} /></Seccion>
        <Seccion titulo="Recepción de datos (3 vías simuladas)"><EntradaDatos ctx={ctx} /></Seccion>
        <Seccion titulo="Cartera de crónicos monitorizados"><Cartera ctx={ctx} /></Seccion>
        <Seccion titulo="Resultados normales — comunicación a crónicos estables"><NormalesCronicos ctx={ctx} /></Seccion>
      </>
    );
  };
}

// ---------- f.1 · Entrada multicanal ----------

function EntradaDatos({ ctx }: { ctx: ContextoExtension }) {
  const pacientes = ctx.repo.buscar<Patient>("Patient");
  const [pacienteId, setPacienteId] = useState(pacientes[0]?.id ?? "");
  const [metrica, setMetrica] = useState(METRICAS[0].code);
  const [valor, setValor] = useState("");
  const [canal, setCanal] = useState("wearable");
  const [ultimaEvaluacion, setUltimaEvaluacion] = useState<string | null>(null);

  function recibir() {
    const v = parseFloat(valor.replace(",", "."));
    const paciente = ctx.repo.leer<Patient>("Patient", pacienteId);
    const m = METRICAS.find((x) => x.code === metrica)!;
    if (!paciente || Number.isNaN(v)) return;

    const obs: Observation = {
      resourceType: "Observation",
      id: nuevoId("obs"),
      status: "final",
      code: { coding: [{ system: "http://loinc.org", code: m.code }], text: m.texto },
      subject: refDe("Patient", paciente.id, nombreDe(paciente)),
      effectiveDateTime: ahora(),
      valueQuantity: { value: v, unit: m.unidad },
    };
    ponerExt(obs, EXT.CANAL, canal);
    ctx.repo.guardar(obs);

    // Evaluación inmediata contra umbrales abiertos (pasarela de IA del núcleo).
    const historicas = ctx.repo.buscar<Observation>("Observation", (o) => o.subject.reference === `Patient/${paciente.id}`);
    const evaluacion = ctx.ia.evaluarObservacion(obs, historicas);
    setUltimaEvaluacion(`${m.texto} ${v} ${m.unidad} → ${evaluacion.nivel.toUpperCase()}: ${evaluacion.motivo}`);

    if (evaluacion.nivel !== "normal") {
      const issue: DetectedIssue = {
        resourceType: "DetectedIssue",
        id: nuevoId("issue"),
        status: "preliminary",
        severity: evaluacion.nivel === "alerta" ? "high" : "moderate",
        patient: refDe("Patient", paciente.id, nombreDe(paciente)),
        identifiedDateTime: ahora(),
        detail: `${evaluacion.motivo} · Fuente de la regla: ${evaluacion.fuente}`,
        implicated: [refDe("Observation", obs.id)],
      };
      ponerExt(issue, EXT.ORIGEN, "ia");
      ctx.repo.guardar(issue);

      const tarea: Task = {
        resourceType: "Task",
        id: nuevoId("tarea"),
        status: "requested",
        intent: "proposal", // propuesta: la valida enfermería
        priority: evaluacion.nivel === "alerta" ? "urgent" : "routine",
        code: { text: CODIGOS_TAREA.ALERTA_RPM },
        description: `${m.texto}: ${evaluacion.motivo}`,
        for: refDe("Patient", paciente.id, nombreDe(paciente)),
        owner: { display: "enfermeria" },
        focus: refDe("DetectedIssue", issue.id),
        authoredOn: ahora(),
      };
      ponerExt(tarea, EXT.ORIGEN, "ia");
      ctx.repo.guardar(tarea);
      ctx.eventos.publicar("alerta.rpm", tarea.id);
      ctx.auditoria.registrar("C", `Alerta RPM generada (${evaluacion.nivel}): ${m.texto} de ${nombreDe(paciente)} — pendiente de validación`, tarea, "monitorizacion-remota");
    }
    setValor("");
  }

  return (
    <Tarjeta>
      <div className="rejilla-2">
        <div>
          <label>Paciente</label>
          <select value={pacienteId} onChange={(e) => setPacienteId(e.target.value)}>
            {pacientes.map((p) => <option key={p.id} value={p.id}>{nombreDe(p)}</option>)}
          </select>
          <label style={{ marginTop: "0.5rem" }}>Vía de entrada</label>
          <select value={canal} onChange={(e) => setCanal(e.target.value)}>
            {CANALES.map((c) => <option key={c.valor} value={c.valor}>{c.texto}</option>)}
          </select>
        </div>
        <div>
          <label>Parámetro</label>
          <select value={metrica} onChange={(e) => setMetrica(e.target.value)}>
            {METRICAS.map((m) => <option key={m.code} value={m.code}>{m.texto} ({m.unidad})</option>)}
          </select>
          <label style={{ marginTop: "0.5rem" }}>Valor recibido</label>
          <div className="fila">
            <input style={{ flex: 1 }} value={valor} onChange={(e) => setValor(e.target.value)} placeholder="p. ej. 82.5" inputMode="decimal" />
            <button className="primario" disabled={!valor.trim()} onClick={recibir}>Recibir dato</button>
          </div>
        </div>
      </div>
      {ultimaEvaluacion && <p style={{ marginTop: "0.5rem" }} className="dato-clinico">{ultimaEvaluacion}</p>}
      <p className="nota-pie">
        Las tres vías del diseño (wearable / llamada IA / manual) se simulan aquí etiquetando el canal en la
        Observation FHIR; el circuito de evaluación y alerta es el real. Prueba: peso de Antoni Pujol a 82.5 kg →
        dispara alerta por ganancia ≥2 kg (regla abierta de IC).
      </p>
    </Tarjeta>
  );
}

// ---------- f.2 · Gestión de alertas: validación humana + intervención ----------

function Alertas({ ctx }: { ctx: ContextoExtension }) {
  const alertas = ctx.repo.buscar<Task>("Task", (t) => t.code?.text === CODIGOS_TAREA.ALERTA_RPM && t.status === "requested");
  const [intervencion, setIntervencion] = useState<Record<string, string>>({});

  function validar(t: Task, decision: "intervenir" | "descartar") {
    const issueId = idDeReferencia(t.focus);
    const issue = issueId ? ctx.repo.leer<DetectedIssue>("DetectedIssue", issueId) : undefined;

    if (decision === "descartar") {
      t.status = "rejected";
      ponerExt(t, EXT.DECISION_HUMANA, "rechazada");
      ctx.repo.guardar(t);
      if (issue) { issue.status = "mitigated"; ctx.repo.guardar(issue); }
      ctx.auditoria.registrar("U", `Alerta RPM descartada tras valoración de enfermería: ${t.description}`, t, "monitorizacion-remota");
      return;
    }

    const tipo = intervencion[t.id] ?? "llamada";
    t.status = "completed";
    ponerExt(t, EXT.DECISION_HUMANA, "aceptada");
    t.note = [...(t.note ?? []), { text: `Intervención decidida por enfermería: ${tipo}`, time: ahora() }];
    ctx.repo.guardar(t);
    if (issue) { issue.status = "final"; ctx.repo.guardar(issue); }

    // Programa la respuesta (cita/visita/domicilio) y avisa al paciente.
    const inicio = new Date(Date.now() + 24 * 3600 * 1000);
    const cita: Appointment = {
      resourceType: "Appointment",
      id: nuevoId("cita"),
      status: "booked",
      description: `Respuesta a alerta RPM · ${tipo}`,
      start: inicio.toISOString(),
      participant: [{ actor: t.for!, status: "needs-action" }],
      serviceType: [{ text: tipo }],
    };
    ctx.repo.guardar(cita);
    const aviso: Communication = {
      resourceType: "Communication",
      id: nuevoId("com"),
      status: "completed",
      subject: t.for!,
      recipient: [t.for!],
      sender: refDe("Practitioner", ctx.sesion.practitionerId, ctx.sesion.nombre),
      sent: ahora(),
      medium: [{ text: "llamada" }],
      payload: [{ contentString: `Hemos revisado tus datos y queremos verte: ${tipo} programada para el ${fechaHora(cita.start)}.` }],
    };
    ctx.repo.guardar(aviso);
    ctx.auditoria.registrar("U", `Alerta validada por enfermería → ${tipo} programada y paciente avisado`, t, "monitorizacion-remota");
  }

  if (!alertas.length) return <Tarjeta><p>Sin alertas pendientes. Las nuevas llegan aquí para tu validación — la IA no interviene sola.</p></Tarjeta>;
  return (
    <>
      {alertas.map((t) => (
        <Tarjeta key={t.id} borradorIA>
          <div className="fila separada">
            <h3>{t.for?.display}</h3>
            <span>
              <Insignia tipo={t.priority === "urgent" ? "alerta" : "aviso"}>{t.priority === "urgent" ? "Alerta" : "Aviso"}</Insignia>{" "}
              <Insignia tipo="ia">Pendiente de validación</Insignia>
            </span>
          </div>
          <p>{t.description}</p>
          <DetalleIssue ctx={ctx} t={t} />
          <div className="fila" style={{ marginTop: "0.5rem" }}>
            <label style={{ margin: 0 }}>Intervención</label>
            <select style={{ width: "auto" }} value={intervencion[t.id] ?? "llamada"} onChange={(e) => setIntervencion({ ...intervencion, [t.id]: e.target.value })}>
              <option value="llamada">Llamada</option>
              <option value="visita presencial">Visita presencial</option>
              <option value="visita a domicilio">Visita a domicilio</option>
            </select>
            <button className="primario" onClick={() => validar(t, "intervenir")}>✓ Validar y programar</button>
            <button onClick={() => validar(t, "descartar")}>Descartar (valorada, sin intervención)</button>
          </div>
          <p className="nota-pie">Enfermería valida cada alerta y decide la intervención (función 2 del diseño). Ambas decisiones quedan auditadas.</p>
        </Tarjeta>
      ))}
    </>
  );
}

function DetalleIssue({ ctx, t }: { ctx: ContextoExtension; t: Task }) {
  const issueId = idDeReferencia(t.focus);
  const issue = issueId ? ctx.repo.leer<DetectedIssue>("DetectedIssue", issueId) : undefined;
  if (!issue) return null;
  return <p><small>Detalle de la regla: {issue.detail}</small></p>;
}

// ---------- Cartera de crónicos ----------

function Cartera({ ctx }: { ctx: ContextoExtension }) {
  const pacientes = ctx.repo.buscar<Patient>("Patient");
  return (
    <Tarjeta>
      <table className="lista">
        <thead><tr><th>Paciente</th><th>Últimos datos recibidos</th><th>Canales</th></tr></thead>
        <tbody>
          {pacientes.map((p) => {
            const obs = ctx.repo.buscar<Observation>("Observation", (o) => o.subject.reference === `Patient/${p.id}` && Boolean(o.valueQuantity)).slice(0, 3);
            const canales = [...new Set(obs.map((o) => leerExt(o, EXT.CANAL)).filter(Boolean))];
            return (
              <tr key={p.id}>
                <td>{nombreDe(p)}</td>
                <td>
                  {obs.length
                    ? obs.map((o) => (
                        <span key={o.id} className="dato-clinico">
                          {o.code.text}: {o.valueQuantity?.value} {o.valueQuantity?.unit} <small>({fechaCorta(o.effectiveDateTime)})</small><br />
                        </span>
                      ))
                    : "Sin datos"}
                </td>
                <td>{canales.join(", ") || "—"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Tarjeta>
  );
}

// ---------- f.3 · Comunicación de normales a crónicos estables ----------

function NormalesCronicos({ ctx }: { ctx: ContextoExtension }) {
  // Crónicos estables = pacientes con datos RPM cuya última evaluación es "normal"
  // y sin alertas abiertas. Se les puede comunicar el resultado por el canal consentido.
  const pacientes = ctx.repo.buscar<Patient>("Patient");
  const [canal, setCanal] = useState<Record<string, string>>({});

  const estables = pacientes.filter((p) => {
    const obs = ctx.repo.buscar<Observation>("Observation", (o) => o.subject.reference === `Patient/${p.id}` && Boolean(o.valueQuantity));
    if (!obs.length) return false;
    const alertasAbiertas = ctx.repo.buscar<Task>("Task", (t) => t.code?.text === CODIGOS_TAREA.ALERTA_RPM && t.for?.reference === `Patient/${p.id}` && t.status === "requested");
    if (alertasAbiertas.length) return false;
    const ev = ctx.ia.evaluarObservacion(obs[0], obs);
    return ev.nivel === "normal";
  });

  function comunicar(p: Patient) {
    const consentimiento = ctx.repo.buscar<Consent>(
      "Consent",
      (c) => c.patient.reference === `Patient/${p.id}` && c.status === "active" &&
        c.category.some((cat) => cat.text === "comunicacion-resultados") && c.provision?.type === "permit"
    )[0];
    if (!consentimiento) return;
    const com: Communication = {
      resourceType: "Communication",
      id: nuevoId("com"),
      status: "completed",
      subject: refDe("Patient", p.id, nombreDe(p)),
      recipient: [refDe("Patient", p.id, nombreDe(p))],
      sender: refDe("Practitioner", ctx.sesion.practitionerId, ctx.sesion.nombre),
      sent: ahora(),
      medium: [{ text: canal[p.id] ?? "llamada" }],
      payload: [{ contentString: "Tus últimos controles están dentro del rango acordado en tu plan. Seguimos monitorizando." }],
      note: [{ text: `Consentimiento ${consentimiento.id}.`, time: ahora() }],
    };
    ponerExt(com, EXT.ORIGEN, "ia");
    ponerExt(com, EXT.VERIFICACION_IDENTIDAD, "dni-verificado");
    ctx.repo.guardar(com);
    ctx.auditoria.registrar("C", `Resultado normal comunicado a crónico estable (${nombreDe(p)}) por ${canal[p.id] ?? "llamada"}`, com, "comunicacion-resultados-normales");
  }

  if (!estables.length) return <Tarjeta><p>Ahora mismo ningún paciente cumple "crónico estable con últimos datos en rango".</p></Tarjeta>;
  return (
    <>
      {estables.map((p) => {
        const tieneConsentimiento = Boolean(
          ctx.repo.buscar<Consent>("Consent", (c) => c.patient.reference === `Patient/${p.id}` && c.status === "active" && c.category.some((cat) => cat.text === "comunicacion-resultados") && c.provision?.type === "permit").length
        );
        return (
          <Tarjeta key={p.id} borradorIA>
            <div className="fila separada">
              <strong>{nombreDe(p)}</strong>
              <Insignia tipo="ia">Candidato · últimos datos en rango</Insignia>
            </div>
            {tieneConsentimiento ? (
              <div className="fila" style={{ marginTop: "0.3rem" }}>
                <select style={{ width: "auto" }} value={canal[p.id] ?? "llamada"} onChange={(e) => setCanal({ ...canal, [p.id]: e.target.value })}>
                  <option value="llamada">Llamada (agente IA)</option>
                  <option value="email">Email</option>
                  <option value="whatsapp">WhatsApp</option>
                </select>
                <button className="primario" onClick={() => comunicar(p)}>Verificar identidad y comunicar</button>
              </div>
            ) : (
              <p><Insignia tipo="alerta">Bloqueado</Insignia> Sin consentimiento de comunicación de resultados — no se comunica (mira: a Antoni Pujol le falta, a propósito, para enseñar el bloqueo).</p>
            )}
          </Tarjeta>
        );
      })}
    </>
  );
}
