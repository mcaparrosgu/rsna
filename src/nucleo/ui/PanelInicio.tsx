/**
 * NÚCLEO · Vista "Inicio" compartida (mejora 2h de la etapa adicional).
 *
 * Misma pieza para las extensiones que la declaren (médico de familia y
 * enfermería de AP) — consistencia entre extensiones sin duplicar código.
 *
 * Contiene:
 * 1. AGENDA DEL DÍA — nombre del paciente, nº identificativo (tamaño reducido)
 *    y tipo de visita (presencial, llamada, trámite — informe, interconsulta,
 *    consulta de HC de enfermería…), leído de Appointment.serviceType.
 * 2. CALENDARIO INTERACTIVO — mes navegable; los días con citas llevan punto;
 *    al pulsar un día, la agenda muestra ese día.
 * 3. DOS BLOQUES DE TAREAS DEL DÍA — "Importantes" y "A tener en cuenta", cada
 *    tarea con casilla de marcado y fecha límite. Estética de tablero tipo base
 *    de datos (patrón de tableros de tareas de herramientas tipo Notion/Trello,
 *    de dominio público como patrón de diseño — GAPS G-16; cero código copiado).
 *    Modelo de datos: recurso FHIR Task (code "tarea-personal", owner = el
 *    profesional, restriction.period.end = fecha límite — campos estándar).
 */
import { useState } from "react";
import type { ContextoExtension } from "../extensiones/tipos";
import { Insignia, Seccion, Tarjeta, useCambiosRepositorio } from "./componentes";
import type { Appointment, Patient, Task } from "../fhir/tipos";
import { CODIGOS_TAREA } from "../fhir/tipos";
import { ahora, fechaCorta, idDeReferencia, nuevoId, refDe } from "../fhir/utilidades";

const DIAS_SEMANA = ["L", "M", "X", "J", "V", "S", "D"];
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

function mismoDia(iso: string | undefined, d: Date): boolean {
  if (!iso) return false;
  const f = new Date(iso);
  return f.getFullYear() === d.getFullYear() && f.getMonth() === d.getMonth() && f.getDate() === d.getDate();
}

function horaDe(iso?: string): string {
  return iso ? new Date(iso).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" }) : "—";
}

export function crearPanelInicio(ctx: ContextoExtension) {
  return function PanelInicio() {
    useCambiosRepositorio(ctx.repo);
    const [diaElegido, setDiaElegido] = useState(new Date());

    return (
      <>
        <Seccion titulo={`Agenda · ${diaElegido.toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" })}`}>
          <div className="rejilla-2">
            <AgendaDelDia ctx={ctx} dia={diaElegido} />
            <Calendario ctx={ctx} diaElegido={diaElegido} alElegir={setDiaElegido} />
          </div>
        </Seccion>
        <Seccion titulo="Tareas del día">
          <div className="rejilla-2">
            <BloqueTareas ctx={ctx} titulo="Importantes" importante />
            <BloqueTareas ctx={ctx} titulo="A tener en cuenta" importante={false} />
          </div>
        </Seccion>
      </>
    );
  };
}

// ---------- 1 · Agenda del día ----------

function AgendaDelDia({ ctx, dia }: { ctx: ContextoExtension; dia: Date }) {
  const mias = (a: Appointment) => {
    const conProfesional = a.participant.some((p) => p.actor.reference?.startsWith("Practitioner/"));
    return !conProfesional || a.participant.some((p) => p.actor.reference === `Practitioner/${ctx.sesion.practitionerId}`);
  };
  const citas = ctx.repo
    .buscar<Appointment>("Appointment", (a) => a.status !== "cancelled" && mismoDia(a.start, dia) && mias(a))
    .sort((a, b) => (a.start ?? "").localeCompare(b.start ?? ""));

  return (
    <Tarjeta>
      {citas.length === 0 && <p className="suave">Sin citas este día.</p>}
      <table className="lista">
        <tbody>
          {citas.map((a) => {
            const pacRef = a.participant.find((p) => p.actor.reference?.startsWith("Patient/"))?.actor;
            const pacienteId = idDeReferencia(pacRef);
            const paciente = pacienteId ? ctx.repo.leer<Patient>("Patient", pacienteId) : undefined;
            const identificador = paciente?.identifier?.[0]?.value;
            const tipo = a.serviceType?.[0]?.text ?? a.description ?? "visita";
            return (
              <tr key={a.id}>
                <td style={{ whiteSpace: "nowrap" }} className="dato-clinico">{horaDe(a.start)}</td>
                <td>
                  <strong>{pacRef?.display ?? "—"}</strong>{" "}
                  {identificador && <small style={{ fontSize: "0.7rem" }}>({identificador})</small>}
                </td>
                <td><Insignia tipo="neutra">{tipo}</Insignia></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Tarjeta>
  );
}

// ---------- 2 · Calendario interactivo ----------

function Calendario({ ctx, diaElegido, alElegir }: { ctx: ContextoExtension; diaElegido: Date; alElegir: (d: Date) => void }) {
  const [vista, setVista] = useState(() => new Date(diaElegido.getFullYear(), diaElegido.getMonth(), 1));
  const hoy = new Date();
  const citas = ctx.repo.buscar<Appointment>("Appointment", (a) => a.status !== "cancelled" && Boolean(a.start));

  // Celdas del mes: empezamos en lunes (convención española).
  const primerDia = new Date(vista.getFullYear(), vista.getMonth(), 1);
  const desplazamiento = (primerDia.getDay() + 6) % 7; // lunes = 0
  const celdas: Date[] = [];
  for (let i = 0; i < 42; i++) {
    celdas.push(new Date(vista.getFullYear(), vista.getMonth(), 1 - desplazamiento + i));
  }

  return (
    <Tarjeta>
      <div className="fila separada" style={{ marginBottom: "0.4rem" }}>
        <button onClick={() => setVista(new Date(vista.getFullYear(), vista.getMonth() - 1, 1))}>‹</button>
        <strong>{MESES[vista.getMonth()]} {vista.getFullYear()}</strong>
        <button onClick={() => setVista(new Date(vista.getFullYear(), vista.getMonth() + 1, 1))}>›</button>
      </div>
      <table className="calendario">
        <thead><tr>{DIAS_SEMANA.map((d) => <th key={d}>{d}</th>)}</tr></thead>
        <tbody>
          {[0, 1, 2, 3, 4, 5].map((fila) => (
            <tr key={fila}>
              {celdas.slice(fila * 7, fila * 7 + 7).map((d) => {
                const tieneCitas = citas.some((a) => mismoDia(a.start, d));
                const clases = [
                  "dia",
                  d.getMonth() !== vista.getMonth() ? "otro-mes" : "",
                  mismoDia(hoy.toISOString(), d) ? "hoy" : "",
                  mismoDia(diaElegido.toISOString(), d) ? "elegido" : "",
                ].join(" ");
                return (
                  <td key={d.toISOString()}>
                    <button className={clases} onClick={() => alElegir(d)}>
                      {d.getDate()}
                      {tieneCitas ? <span className="punto" /> : <span style={{ display: "block", height: 6 }} />}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </Tarjeta>
  );
}

// ---------- 3 · Bloques de tareas ----------

function BloqueTareas({ ctx, titulo, importante }: { ctx: ContextoExtension; titulo: string; importante: boolean }) {
  const [texto, setTexto] = useState("");
  const [limite, setLimite] = useState("");

  const tareas = ctx.repo.buscar<Task>(
    "Task",
    (t) =>
      t.code?.text === CODIGOS_TAREA.TAREA_PERSONAL &&
      t.owner?.reference === `Practitioner/${ctx.sesion.practitionerId}` &&
      (importante ? t.priority === "urgent" || t.priority === "asap" || t.priority === "stat" : (t.priority ?? "routine") === "routine")
  ).sort((a, b) => (a.restriction?.period?.end ?? "9999").localeCompare(b.restriction?.period?.end ?? "9999"));

  function crear() {
    if (!texto.trim()) return;
    const t: Task = {
      resourceType: "Task",
      id: nuevoId("tarea"),
      status: "requested",
      intent: "order",
      priority: importante ? "urgent" : "routine",
      code: { text: CODIGOS_TAREA.TAREA_PERSONAL },
      description: texto.trim(),
      owner: refDe("Practitioner", ctx.sesion.practitionerId, ctx.sesion.nombre),
      authoredOn: ahora(),
      restriction: limite ? { period: { end: new Date(limite + "T23:59:59").toISOString() } } : undefined,
    };
    ctx.repo.guardar(t);
    setTexto("");
    setLimite("");
  }

  function alternar(t: Task) {
    t.status = t.status === "completed" ? "requested" : "completed";
    ctx.repo.guardar(t);
  }

  return (
    <Tarjeta>
      <div className="fila separada" style={{ marginBottom: "0.4rem" }}>
        <h3>{titulo}</h3>
        <Insignia tipo={importante ? "alerta" : "neutra"}>{tareas.filter((t) => t.status !== "completed").length} abiertas</Insignia>
      </div>
      {tareas.length === 0 && <p className="suave">Sin tareas en este bloque.</p>}
      {tareas.map((t) => {
        const limiteISO = t.restriction?.period?.end;
        const vencida = Boolean(limiteISO && t.status !== "completed" && new Date(limiteISO).getTime() < Date.now());
        return (
          <div key={t.id} className={`tarea-fila${t.status === "completed" ? " hecha" : ""}`}>
            <input type="checkbox" checked={t.status === "completed"} onChange={() => alternar(t)} />
            <span className="tarea-texto">{t.description}</span>
            {limiteISO && <span className={`vencimiento${vencida ? " vencida" : ""}`}>{vencida ? "⚠ " : ""}{fechaCorta(limiteISO)}</span>}
          </div>
        );
      })}
      <div className="fila" style={{ marginTop: "0.5rem" }}>
        <input style={{ flex: 2, minWidth: 140 }} placeholder="Nueva tarea…" value={texto} onChange={(e) => setTexto(e.target.value)} />
        <input style={{ flex: 1, minWidth: 130 }} type="date" value={limite} onChange={(e) => setLimite(e.target.value)} />
        <button className="primario" disabled={!texto.trim()} onClick={crear}>Añadir</button>
      </div>
    </Tarjeta>
  );
}
