/**
 * EXTENSIÓN 4 · Panel "Relevo de turno" (B-03-4 · nudo 4 del mapa: el traspaso
 * verbal de 15-30 min pierde información crítica — 30% de los eventos adversos).
 *
 * Dos piezas:
 * 1. TAREAS DE RELEVO (TASK): lo que el turno saliente deja pendiente al
 *    entrante, por paciente, con prioridad y casilla de completado. Mismo
 *    recurso Task del núcleo (G-9) — trazable, nada se pierde en el traspaso.
 * 2. BRIEFING DE TURNO como DOCUMENTO (DOC, borrador→firma): la IA compila un
 *    resumen estructurado por paciente ingresado (cama, problemas, NEWS2
 *    actual, alertas abiertas, relevos pendientes) → DocumentReference en
 *    `preliminary` → la enfermera lo revisa/edita → FIRMA → `final` + AuditEvent.
 *    Regla de oro intacta: el briefing no existe en la historia hasta la firma.
 */
import { useState } from "react";
import type { ContextoExtension } from "../../nucleo/extensiones/tipos";
import { Insignia, Seccion, Tarjeta, useCambiosRepositorio } from "../../nucleo/ui/componentes";
import type { Condition, DocumentReference, Patient, Task } from "../../nucleo/fhir/tipos";
import { CODIGOS_TAREA, EXT } from "../../nucleo/fhir/tipos";
import { ahora, fechaHora, nombreDe, nuevoId, ponerExt, refDe } from "../../nucleo/fhir/utilidades";
import { ingresosDePlanta, observacionesDe } from "./PanelPlanta";

export function crearPanelRelevo(ctx: ContextoExtension) {
  return function PanelRelevo() {
    useCambiosRepositorio(ctx.repo);
    return (
      <>
        <Seccion titulo="Relevos pendientes para el turno entrante"><Relevos ctx={ctx} /></Seccion>
        <Seccion titulo="Briefing de cambio de turno (documento borrador → firma)"><Briefing ctx={ctx} /></Seccion>
      </>
    );
  };
}

// ---------- 1 · Tareas de relevo (TASK) ----------

function Relevos({ ctx }: { ctx: ContextoExtension }) {
  const ingresos = ingresosDePlanta(ctx).filter((i) => i.paciente);
  const [pacienteId, setPacienteId] = useState(ingresos[0]?.paciente.id ?? "");
  const [texto, setTexto] = useState("");
  const [urgente, setUrgente] = useState(false);

  const relevos = ctx.repo.buscar<Task>(
    "Task",
    (t) => t.code?.text === CODIGOS_TAREA.RELEVO_TURNO && t.owner?.display === "enfermeria-hospitalaria"
  ).sort((a, b) => (a.status === "completed" ? 1 : 0) - (b.status === "completed" ? 1 : 0));

  function crear() {
    if (!texto.trim()) return;
    const paciente = ctx.repo.leer<Patient>("Patient", pacienteId);
    const t: Task = {
      resourceType: "Task", id: nuevoId("rel"), status: "requested", intent: "order",
      priority: urgente ? "urgent" : "routine",
      code: { text: CODIGOS_TAREA.RELEVO_TURNO },
      description: texto.trim(),
      for: paciente ? refDe("Patient", paciente.id, nombreDe(paciente)) : undefined,
      requester: refDe("Practitioner", ctx.sesion.practitionerId, ctx.sesion.nombre),
      owner: { display: "enfermeria-hospitalaria" },
      authoredOn: ahora(),
    };
    ctx.repo.guardar(t);
    ctx.auditoria.registrar("C", `Relevo de turno creado (${paciente ? nombreDe(paciente) : "planta"}): ${texto.trim()}`, t, "relevo-turno");
    setTexto("");
    setUrgente(false);
  }

  function alternar(t: Task) {
    t.status = t.status === "completed" ? "requested" : "completed";
    ctx.repo.guardar(t);
    if (t.status === "completed") ctx.auditoria.registrar("U", `Relevo completado por el turno entrante: ${t.description}`, t, "relevo-turno");
  }

  return (
    <Tarjeta>
      {relevos.length === 0 && <p className="suave">Sin relevos pendientes.</p>}
      {relevos.map((t) => (
        <div key={t.id} className={`tarea-fila${t.status === "completed" ? " hecha" : ""}`}>
          <input type="checkbox" checked={t.status === "completed"} onChange={() => alternar(t)} />
          <span className="tarea-texto">
            {t.priority === "urgent" && <Insignia tipo="alerta">urgente</Insignia>} <strong>{t.for?.display ?? "Planta"}</strong> — {t.description}{" "}
            <small>· dejado por {t.requester?.display ?? "turno anterior"}</small>
          </span>
        </div>
      ))}
      <div className="fila" style={{ marginTop: "0.5rem" }}>
        <select style={{ width: "auto" }} value={pacienteId} onChange={(e) => setPacienteId(e.target.value)}>
          {ingresos.map((i) => <option key={i.paciente.id} value={i.paciente.id}>{i.cama.name} · {nombreDe(i.paciente)}</option>)}
        </select>
        <input style={{ flex: 1, minWidth: 180 }} placeholder="Nuevo relevo para el turno entrante…" value={texto} onChange={(e) => setTexto(e.target.value)} />
        <label style={{ margin: 0, fontWeight: 400 }}><input type="checkbox" checked={urgente} onChange={(e) => setUrgente(e.target.checked)} /> urgente</label>
        <button className="primario" disabled={!texto.trim()} onClick={crear}>Dejar relevo</button>
      </div>
    </Tarjeta>
  );
}

// ---------- 2 · Briefing de turno (DOC, borrador → firma) ----------

function Briefing({ ctx }: { ctx: ContextoExtension }) {
  const borradores = ctx.repo.buscar<DocumentReference>(
    "DocumentReference",
    (d) => d.type?.text === "Briefing de turno" && d.docStatus === "preliminary" && d.status === "current"
  );
  const firmados = ctx.repo.buscar<DocumentReference>(
    "DocumentReference",
    (d) => d.type?.text === "Briefing de turno" && d.docStatus === "final"
  ).slice(0, 5);
  const [editado, setEditado] = useState<Record<string, boolean>>({});

  function generarBorrador() {
    const ingresos = ingresosDePlanta(ctx).filter((i) => i.paciente);
    const bloques = ingresos.map(({ cama, paciente }) => {
      const pid = `Patient/${paciente.id}`;
      const problemas = ctx.repo.buscar<Condition>("Condition", (c) => c.subject.reference === pid && c.clinicalStatus?.text === "active");
      const news = ctx.ia.calcularNEWS2(observacionesDe(ctx, paciente.id));
      const alertas = ctx.repo.buscar<Task>("Task", (t) => t.code?.text === CODIGOS_TAREA.ALERTA_NEWS2 && t.for?.reference === pid && t.status === "requested");
      const relevos = ctx.repo.buscar<Task>("Task", (t) => t.code?.text === CODIGOS_TAREA.RELEVO_TURNO && t.for?.reference === pid && t.status !== "completed");
      return [
        `— ${cama.name} · ${nombreDe(paciente)}`,
        `  Problemas: ${problemas.map((c) => c.code.text).join("; ") || "sin problemas registrados"}.`,
        `  NEWS2 actual: ${news.total} (banda ${news.banda}).${news.faltan.length ? ` Sin dato: ${news.faltan.join(", ")}.` : ""}`,
        `  Alertas abiertas: ${alertas.length ? alertas.map((a) => a.description).join("; ") : "ninguna"}.`,
        `  Relevos pendientes: ${relevos.length ? relevos.map((r) => r.description).join("; ") : "ninguno"}.`,
      ].join("\n");
    });
    const texto = [
      `BRIEFING DE CAMBIO DE TURNO — ${new Date().toLocaleString("es-ES")}`,
      `Turno saliente: ${ctx.sesion.nombre}`,
      ``,
      ...bloques,
      ``,
      `[REVISAR Y COMPLETAR: incidencias no registradas, familia, pendientes de farmacia…]`,
    ].join("\n\n");

    const doc: DocumentReference = {
      resourceType: "DocumentReference", id: nuevoId("brf"), status: "current",
      docStatus: "preliminary",
      type: { text: "Briefing de turno" },
      date: ahora(),
      description: `Planta · ${ingresos.length} pacientes`,
      content: [{ attachment: { contentType: "text/plain", data: btoa(unescape(encodeURIComponent(texto))), title: "briefing-turno.txt" } }],
    };
    ponerExt(doc, EXT.ORIGEN, "ia");
    ctx.repo.guardar(doc);
    ctx.auditoria.registrar("C", "Borrador de briefing de turno generado por IA (pendiente de revisión)", doc, "relevo-turno");
  }

  function firmar(d: DocumentReference) {
    d.docStatus = "final";
    d.author = [refDe("Practitioner", ctx.sesion.practitionerId, ctx.sesion.nombre)];
    ponerExt(d, EXT.DECISION_HUMANA, editado[d.id] ? "editada" : "aceptada"); // D-16
    ctx.repo.guardar(d);
    ctx.auditoria.registrar("U", `Briefing de turno firmado (borrador IA ${editado[d.id] ? "EDITADO" : "aceptado tal cual"})`, d, "relevo-turno", editado[d.id] ? "editada" : "aceptada");
  }

  return (
    <>
      <Tarjeta>
        <div className="fila separada">
          <p style={{ margin: 0 }}>
            Compila cama, problemas, NEWS2, alertas y relevos de cada paciente en un documento estructurado — objetivo
            del mapa: traspaso de 25 a 8 minutos sin perder información.
          </p>
          <button className="primario" onClick={generarBorrador}>Generar borrador de briefing</button>
        </div>
      </Tarjeta>
      {borradores.map((d) => (
        <Tarjeta key={d.id} borradorIA>
          <div className="fila separada">
            <h3>Borrador de briefing · {fechaHora(d.date)}</h3>
            <Insignia tipo="ia">Propuesta de IA · sin firmar</Insignia>
          </div>
          {d.content[0]?.attachment.data && (
            <textarea
              style={{ minHeight: 180 }}
              defaultValue={decodeURIComponent(escape(atob(d.content[0].attachment.data)))}
              onChange={(e) => {
                d.content[0].attachment.data = btoa(unescape(encodeURIComponent(e.target.value)));
                setEditado({ ...editado, [d.id]: true });
              }}
            />
          )}
          <div className="fila" style={{ marginTop: "0.5rem" }}>
            <button className="primario" onClick={() => firmar(d)}>✓ Revisar y firmar briefing</button>
            <button onClick={() => { d.status = "superseded"; ctx.repo.guardar(d); ctx.auditoria.registrar("U", "Borrador de briefing descartado", d, "relevo-turno"); }}>Descartar</button>
          </div>
          <p className="nota-pie">El briefing no entra en la historia hasta tu firma; la firma registra si lo editaste (AuditEvent, D-16).</p>
        </Tarjeta>
      ))}
      {firmados.length > 0 && (
        <Tarjeta>
          <h3>Briefings firmados</h3>
          {firmados.map((d) => (
            <p key={d.id}>
              <Insignia tipo="firmado">Firmado</Insignia> {fechaHora(d.date)} · {d.description} · {d.author?.[0]?.display}{" "}
              <small>· decisión sobre el borrador IA: {d.extension?.find((e) => e.url === EXT.DECISION_HUMANA)?.valueString}</small>
            </p>
          ))}
        </Tarjeta>
      )}
    </>
  );
}
