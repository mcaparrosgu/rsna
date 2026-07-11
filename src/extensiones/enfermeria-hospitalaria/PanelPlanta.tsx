/**
 * EXTENSIÓN 4 · Panel "Planta" — camas/pacientes + NEWS2 en tiempo real (B-03-2).
 *
 * - PANEL DE CAMAS: cada cama (recurso FHIR Location, physicalType 'bd') con su
 *   paciente ingresado (Encounter class IMP + location — campos estándar) y el
 *   NEWS2 AGREGADO calculado por la pasarela (mismo estándar abierto de G-4).
 *   El borde de la tarjeta refleja la banda (baja/media/alta) — nudo 2 del mapa
 *   ("failure to rescue": el deterioro se ve, no se busca).
 * - REGISTRO DE CONSTANTES por paciente: cada registro re-evalúa métrica a
 *   métrica (reglas G-4) y el NEWS2 agregado; si la banda es media/alta se crea
 *   DetectedIssue + Task que ENFERMERÍA VALIDA — la IA nunca actúa sola (mismo
 *   circuito de validación humana que la Ext. 2, patrón reutilizado).
 */
import { useState } from "react";
import type { ContextoExtension } from "../../nucleo/extensiones/tipos";
import { Insignia, Seccion, Tarjeta, useCambiosRepositorio } from "../../nucleo/ui/componentes";
import type { DetectedIssue, Encounter, Location, Observation, Patient, Task } from "../../nucleo/fhir/tipos";
import { EXT } from "../../nucleo/fhir/tipos";
import { ahora, edad, fechaHora, idDeReferencia, nombreDe, nuevoId, ponerExt, refDe } from "../../nucleo/fhir/utilidades";

/** Ingresos activos de la planta: cama → paciente. */
export function ingresosDePlanta(ctx: ContextoExtension): { cama: Location; encounter: Encounter; paciente: Patient }[] {
  const camas = ctx.repo.buscar<Location>("Location", (l) => l.physicalType?.text === "bd" && l.status !== "inactive");
  const resultado: { cama: Location; encounter: Encounter; paciente: Patient }[] = [];
  for (const cama of camas) {
    const enc = ctx.repo.buscar<Encounter>(
      "Encounter",
      (e) => e.status === "in-progress" && e.class?.code === "IMP" && Boolean(e.location?.some((l) => l.location.reference === `Location/${cama.id}`))
    )[0];
    const pacienteId = enc ? idDeReferencia(enc.subject) : undefined;
    const paciente = pacienteId ? ctx.repo.leer<Patient>("Patient", pacienteId) : undefined;
    if (enc && paciente) resultado.push({ cama, encounter: enc, paciente });
    else resultado.push({ cama, encounter: enc as Encounter, paciente: paciente as Patient }); // cama libre → paciente undefined
  }
  return resultado.sort((a, b) => (a.cama.name ?? "").localeCompare(b.cama.name ?? ""));
}

export function observacionesDe(ctx: ContextoExtension, pacienteId: string): Observation[] {
  return ctx.repo.buscar<Observation>("Observation", (o) => o.subject.reference === `Patient/${pacienteId}`);
}

export function crearPanelPlanta(ctx: ContextoExtension) {
  return function PanelPlanta() {
    useCambiosRepositorio(ctx.repo);
    const ingresos = ingresosDePlanta(ctx);
    const ocupadas = ingresos.filter((i) => i.paciente);

    return (
      <>
        <Seccion titulo="Alertas de deterioro pendientes de validar">
          <AlertasNEWS2 ctx={ctx} />
        </Seccion>
        <Seccion titulo={`Planta · ${ocupadas.length}/${ingresos.length} camas ocupadas`}>
          <div className="camas-rejilla">
            {ingresos.map(({ cama, encounter, paciente }) => (
              <TarjetaCama key={cama.id} ctx={ctx} cama={cama} encounter={encounter} paciente={paciente} />
            ))}
          </div>
          <p className="nota-pie" style={{ marginTop: "0.6rem" }}>
            NEWS2 agregado (Royal College of Physicians, mismo estándar abierto de G-4) con la última constante
            disponible de cada parámetro. Escala 1 de SpO₂ y aire ambiente asumido — las limitaciones se muestran en
            cada cama. La monitorización continua real depende de N-5 (IoMT) y N-8 (monitores del HIS).
          </p>
        </Seccion>
        <Seccion titulo="Registrar constantes">
          <RegistroConstantes ctx={ctx} ingresos={ocupadas} />
        </Seccion>
      </>
    );
  };
}

// ---------- Tarjeta de cama con NEWS2 ----------

function TarjetaCama({ ctx, cama, paciente }: { ctx: ContextoExtension; cama: Location; encounter?: Encounter; paciente?: Patient }) {
  if (!paciente) {
    return (
      <div className="cama">
        <div className="cama-nombre">{cama.name}</div>
        <p className="suave">Cama libre</p>
      </div>
    );
  }
  const obs = observacionesDe(ctx, paciente.id);
  const news = ctx.ia.calcularNEWS2(obs);
  const alertaAbierta = ctx.repo.buscar<Task>(
    "Task",
    (t) => t.code?.text === "alerta-news2" && t.for?.reference === `Patient/${paciente.id}` && t.status === "requested"
  ).length > 0;

  return (
    <div className={`cama${news.banda === "alta" ? " news-alta" : news.banda === "media" ? " news-media" : ""}`}>
      <div className="fila separada">
        <div className="cama-nombre">{cama.name}</div>
        <Insignia tipo={news.banda === "alta" ? "alerta" : news.banda === "media" ? "aviso" : "firmado"}>
          NEWS2 {news.total} · {news.banda}
        </Insignia>
      </div>
      <p style={{ margin: "0.25rem 0" }}>
        <strong>{nombreDe(paciente)}</strong> · {edad(paciente.birthDate)} años{" "}
        {alertaAbierta && <Insignia tipo="ia">alerta pendiente</Insignia>}
      </p>
      {news.detalle.slice(0, 6).map((d, i) => (
        <p key={i} className="dato-clinico" style={{ margin: "0.05rem 0", fontSize: "0.8rem" }}>{d}</p>
      ))}
      {news.faltan.length > 0 && <p><small>Sin dato: {news.faltan.join(" · ")}</small></p>}
    </div>
  );
}

// ---------- Registro de constantes + evaluación ----------

const ACVPU = ["A · Alerta", "C · Confusión nueva", "V · Responde a voz", "P · Responde a dolor", "U · No responde"];

function RegistroConstantes({ ctx, ingresos }: { ctx: ContextoExtension; ingresos: { cama: Location; paciente: Patient }[] }) {
  const [pacienteId, setPacienteId] = useState(ingresos[0]?.paciente.id ?? "");
  const [v, setV] = useState<Record<string, string>>({});
  const [acvpu, setAcvpu] = useState("A");
  const [resultado, setResultado] = useState<string | null>(null);

  if (!ingresos.length) return <Tarjeta><p>No hay pacientes ingresados.</p></Tarjeta>;
  const paciente = ctx.repo.leer<Patient>("Patient", pacienteId) ?? ingresos[0].paciente;

  const CAMPOS: { clave: string; loinc: string; texto: string; unidad: string }[] = [
    { clave: "fr", loinc: "9279-1", texto: "Frecuencia respiratoria", unidad: "rpm" },
    { clave: "spo2", loinc: "59408-5", texto: "Saturación O₂", unidad: "%" },
    { clave: "temp", loinc: "8310-5", texto: "Temperatura", unidad: "°C" },
    { clave: "fc", loinc: "8867-4", texto: "Frecuencia cardíaca", unidad: "lpm" },
  ];

  function registrar() {
    const pRef = refDe("Patient", paciente.id, nombreDe(paciente));
    const avisosMetrica: string[] = [];

    for (const campo of CAMPOS) {
      const valor = parseFloat((v[campo.clave] ?? "").replace(",", "."));
      if (Number.isNaN(valor)) continue;
      const obs: Observation = {
        resourceType: "Observation", id: nuevoId("obs"), status: "final",
        code: { coding: [{ system: "http://loinc.org", code: campo.loinc }], text: campo.texto },
        subject: pRef, effectiveDateTime: ahora(),
        valueQuantity: { value: valor, unit: campo.unidad },
      };
      ponerExt(obs, EXT.CANAL, "manual");
      ctx.repo.guardar(obs);
      const ev = ctx.ia.evaluarObservacion(obs, observacionesDe(ctx, paciente.id)); // reglas por métrica G-4 (reutilizadas)
      if (ev.nivel !== "normal") avisosMetrica.push(`${campo.texto}: ${ev.motivo}`);
    }
    // TA (componentes) y ACVPU
    const sist = parseFloat((v.tas ?? "").replace(",", "."));
    const diast = parseFloat((v.tad ?? "").replace(",", "."));
    if (!Number.isNaN(sist) && !Number.isNaN(diast)) {
      const obs: Observation = {
        resourceType: "Observation", id: nuevoId("obs"), status: "final",
        code: { coding: [{ system: "http://loinc.org", code: "85354-9" }], text: "Tensión arterial" },
        subject: pRef, effectiveDateTime: ahora(),
        component: [
          { code: { coding: [{ system: "http://loinc.org", code: "8480-6" }], text: "Sistólica" }, valueQuantity: { value: sist, unit: "mmHg" } },
          { code: { coding: [{ system: "http://loinc.org", code: "8462-4" }], text: "Diastólica" }, valueQuantity: { value: diast, unit: "mmHg" } },
        ],
      };
      ponerExt(obs, EXT.CANAL, "manual");
      ctx.repo.guardar(obs);
    }
    const obsACVPU: Observation = {
      resourceType: "Observation", id: nuevoId("obs"), status: "final",
      code: { text: "Nivel de consciencia (ACVPU)" },
      subject: pRef, effectiveDateTime: ahora(),
      note: [{ text: acvpu, time: ahora() }],
    };
    ponerExt(obsACVPU, EXT.CANAL, "manual");
    ctx.repo.guardar(obsACVPU);

    // NEWS2 agregado tras el registro → alerta si banda media/alta (validación humana).
    const news = ctx.ia.calcularNEWS2(observacionesDe(ctx, paciente.id));
    setResultado(`NEWS2 ${news.total} (banda ${news.banda}) · ${news.detalle.join(" · ")}`);
    ctx.auditoria.registrar("C", `Constantes registradas en planta para ${nombreDe(paciente)} → NEWS2 ${news.total} (${news.banda})`, undefined, "constantes-planta");

    const yaAbierta = ctx.repo.buscar<Task>(
      "Task",
      (t) => t.code?.text === "alerta-news2" && t.for?.reference === `Patient/${paciente.id}` && t.status === "requested"
    ).length > 0;
    if (news.banda !== "baja" && !yaAbierta) {
      const issue: DetectedIssue = {
        resourceType: "DetectedIssue", id: nuevoId("issue"), status: "preliminary",
        severity: news.banda === "alta" ? "high" : "moderate",
        patient: pRef, identifiedDateTime: ahora(),
        detail: `NEWS2 ${news.total} (banda ${news.banda}): ${news.detalle.join("; ")}${avisosMetrica.length ? ` · Además: ${avisosMetrica.join("; ")}` : ""} · Fuente: NEWS2 (Royal College of Physicians)`,
      };
      ponerExt(issue, EXT.ORIGEN, "ia");
      ctx.repo.guardar(issue);
      const tarea: Task = {
        resourceType: "Task", id: nuevoId("tarea"), status: "requested", intent: "proposal",
        priority: news.banda === "alta" ? "stat" : "urgent",
        code: { text: "alerta-news2" },
        description: `Deterioro posible: NEWS2 ${news.total} (${news.banda}) — ${nombreDe(paciente)}`,
        for: pRef, owner: { display: "enfermeria-hospitalaria" },
        focus: refDe("DetectedIssue", issue.id), authoredOn: ahora(),
      };
      ponerExt(tarea, EXT.ORIGEN, "ia");
      ctx.repo.guardar(tarea);
      ctx.eventos.publicar("alerta.news2", tarea.id);
      ctx.auditoria.registrar("C", `Alerta NEWS2 generada (${news.banda}) para ${nombreDe(paciente)} — pendiente de validación humana`, tarea, "deteccion-deterioro");
    }
    setV({});
  }

  return (
    <Tarjeta>
      <div className="fila" style={{ marginBottom: "0.5rem" }}>
        <label style={{ margin: 0 }}>Paciente</label>
        <select style={{ width: "auto" }} value={pacienteId} onChange={(e) => setPacienteId(e.target.value)}>
          {ingresos.map((i) => <option key={i.paciente.id} value={i.paciente.id}>{i.cama.name} · {nombreDe(i.paciente)}</option>)}
        </select>
      </div>
      <div className="rejilla-2">
        <div>
          {CAMPOS.map((c) => (
            <div key={c.clave} className="fila" style={{ marginBottom: "0.3rem" }}>
              <label style={{ margin: 0, flex: 1 }}>{c.texto} ({c.unidad})</label>
              <input style={{ width: 110 }} inputMode="decimal" value={v[c.clave] ?? ""} onChange={(e) => setV({ ...v, [c.clave]: e.target.value })} />
            </div>
          ))}
        </div>
        <div>
          <div className="fila" style={{ marginBottom: "0.3rem" }}>
            <label style={{ margin: 0, flex: 1 }}>TA (mmHg)</label>
            <input style={{ width: 70 }} placeholder="sist." inputMode="decimal" value={v.tas ?? ""} onChange={(e) => setV({ ...v, tas: e.target.value })} />
            <span>/</span>
            <input style={{ width: 70 }} placeholder="diast." inputMode="decimal" value={v.tad ?? ""} onChange={(e) => setV({ ...v, tad: e.target.value })} />
          </div>
          <label>Nivel de consciencia (ACVPU)</label>
          <select value={acvpu} onChange={(e) => setAcvpu(e.target.value)}>
            {ACVPU.map((a) => <option key={a} value={a[0]}>{a}</option>)}
          </select>
        </div>
      </div>
      <div className="fila" style={{ marginTop: "0.5rem" }}>
        <button className="primario" onClick={registrar}>Registrar y evaluar (NEWS2)</button>
      </div>
      {resultado && <p className="dato-clinico" style={{ marginTop: "0.4rem" }}>{resultado}</p>}
      <p className="nota-pie">
        Prueba: registra a Josep (302-A) una FR de 26, SpO₂ 91 y ACVPU V → NEWS2 en banda alta → alerta pendiente de tu
        validación. La IA señala; la intervención la decides tú.
      </p>
    </Tarjeta>
  );
}

// ---------- Alertas NEWS2: validación humana (mismo circuito que la Ext. 2) ----------

function AlertasNEWS2({ ctx }: { ctx: ContextoExtension }) {
  const alertas = ctx.repo.buscar<Task>("Task", (t) => t.code?.text === "alerta-news2" && t.status === "requested");
  const [intervencion, setIntervencion] = useState<Record<string, string>>({});

  function validar(t: Task, decision: "intervenir" | "descartar") {
    const issueId = idDeReferencia(t.focus);
    const issue = issueId ? ctx.repo.leer<DetectedIssue>("DetectedIssue", issueId) : undefined;

    if (decision === "descartar") {
      t.status = "rejected";
      ponerExt(t, EXT.DECISION_HUMANA, "rechazada");
      ctx.repo.guardar(t);
      if (issue) { issue.status = "mitigated"; ctx.repo.guardar(issue); }
      ctx.auditoria.registrar("U", `Alerta NEWS2 descartada tras valoración de enfermería: ${t.description}`, t, "deteccion-deterioro");
      return;
    }
    const tipo = intervencion[t.id] ?? "avisar al médico de guardia";
    t.status = "completed";
    ponerExt(t, EXT.DECISION_HUMANA, "aceptada");
    t.note = [...(t.note ?? []), { text: `Intervención decidida por enfermería: ${tipo}`, time: ahora() }];
    ctx.repo.guardar(t);
    if (issue) { issue.status = "final"; ctx.repo.guardar(issue); }
    ctx.auditoria.registrar("U", `Alerta NEWS2 validada → ${tipo} (${t.for?.display})`, t, "deteccion-deterioro");
  }

  if (!alertas.length) return <Tarjeta><p>Sin alertas pendientes. Las nuevas llegan aquí para tu validación — la IA no interviene sola.</p></Tarjeta>;
  return (
    <>
      {alertas.map((t) => (
        <Tarjeta key={t.id} borradorIA>
          <div className="fila separada">
            <h3>{t.for?.display}</h3>
            <span>
              <Insignia tipo={t.priority === "stat" ? "alerta" : "aviso"}>{t.priority === "stat" ? "Banda alta" : "Banda media"}</Insignia>{" "}
              <Insignia tipo="ia">Pendiente de validación</Insignia>
            </span>
          </div>
          <p>{t.description} <small>· {fechaHora(t.authoredOn)}</small></p>
          <div className="fila" style={{ marginTop: "0.5rem" }}>
            <label style={{ margin: 0 }}>Intervención</label>
            <select style={{ width: "auto" }} value={intervencion[t.id] ?? "avisar al médico de guardia"} onChange={(e) => setIntervencion({ ...intervencion, [t.id]: e.target.value })}>
              <option>avisar al médico de guardia</option>
              <option>aumentar frecuencia de constantes</option>
              <option>revisión inmediata en la cama</option>
            </select>
            <button className="primario" onClick={() => validar(t, "intervenir")}>✓ Validar y actuar</button>
            <button onClick={() => validar(t, "descartar")}>Descartar (valorada, sin intervención)</button>
          </div>
          <p className="nota-pie">Protocolo de respuesta según banda NEWS2 (estándar abierto). Ambas decisiones quedan auditadas.</p>
        </Tarjeta>
      ))}
    </>
  );
}
