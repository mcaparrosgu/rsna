/**
 * EXTENSIÓN 1 · Panel "Historial clínico" (mejora 2g de la etapa adicional).
 *
 * 1) RESUMEN SINTETIZADO primero, estructurado por ámbitos clínicos. La
 *    estructura sigue el patrón del International Patient Summary (IPS) de
 *    HL7 — el estándar abierto de "resumen de paciente": alergias/avisos,
 *    problemas activos y medicación como secciones obligatorias, más últimas
 *    constantes y procesos en curso — adaptado a los recursos FHIR que RSNA
 *    ya tiene (GAPS G-14).
 * 2) CRONOLOGÍA de entradas, cada una con COLOR DE FONDO según el ROL del
 *    profesional que la escribió (paleta accesible: pasteles de tono
 *    diferenciado + borde, texto oscuro encima, sin depender solo del color:
 *    el rol también se escribe). Estructura de cada entrada: fecha, hora,
 *    profesional, y resumen en negrita de máximo 4 líneas.
 */
import { useState } from "react";
import type { ContextoExtension } from "../../nucleo/extensiones/tipos";
import { Insignia, Seccion, Tarjeta, useCambiosRepositorio } from "../../nucleo/ui/componentes";
import type {
  Communication, Condition, DocumentReference, Encounter, Flag, MedicationRequest,
  Observation, Patient, PractitionerRole, Reference, ServiceRequest, Task,
} from "../../nucleo/fhir/tipos";
import { fechaCorta, idDeReferencia, nombreDe } from "../../nucleo/fhir/utilidades";

// ---------- Rol del autor → color de fondo (variable CSS del tema) ----------

const COLOR_ROL: { clave: string; etiqueta: string; variable: string }[] = [
  { clave: "medico-familia", etiqueta: "Medicina de familia", variable: "--rol-medicina-familia" },
  { clave: "enfermeria", etiqueta: "Enfermería", variable: "--rol-enfermeria" },
  { clave: "trabajo-social", etiqueta: "Trabajo social", variable: "--rol-trabajo-social" },
  { clave: "especialista", etiqueta: "Especialista", variable: "--rol-especialista" },
  { clave: "ginecologia", etiqueta: "Ginecología", variable: "--rol-ginecologia" },
  { clave: "otro", etiqueta: "Otros", variable: "--rol-otro" },
];

function rolDeProfesional(ctx: ContextoExtension, quien?: Reference): { etiqueta: string; variable: string } {
  const id = idDeReferencia(quien);
  const rol = id
    ? ctx.repo.buscar<PractitionerRole>("PractitionerRole", (r) => r.practitioner.reference === `Practitioner/${id}`)[0]?.code?.[0]?.text
    : undefined;
  const clave =
    !rol ? "otro"
    : /enfermeria/.test(rol) ? "enfermeria"
    : /ginecolog/.test(rol) ? "ginecologia"
    : /trabajo/.test(rol) ? "trabajo-social"
    : rol === "medico-familia" ? "medico-familia"
    : "especialista"; // traumatología, cardiología… cualquier especialidad hospitalaria
  const c = COLOR_ROL.find((x) => x.clave === clave) ?? COLOR_ROL[COLOR_ROL.length - 1];
  return { etiqueta: rol && clave === "especialista" ? `Especialista · ${rol}` : c.etiqueta, variable: c.variable };
}

// ---------- Entradas de la cronología ----------

interface EntradaHistorial {
  id: string;
  fecha?: string;
  autor?: Reference;
  tipo: string;
  resumen: string;
}

function entradasDe(ctx: ContextoExtension, pid: string): EntradaHistorial[] {
  const entradas: EntradaHistorial[] = [];

  for (const e of ctx.repo.buscar<Encounter>("Encounter", (x) => x.subject.reference === pid)) {
    entradas.push({
      id: e.id,
      fecha: e.period?.start,
      autor: e.participant?.[0]?.individual,
      tipo: e.class?.code === "IMP" ? "Ingreso" : "Visita",
      resumen: e.reasonCode?.[0]?.text ?? "(sin motivo registrado)",
    });
  }
  for (const d of ctx.repo.buscar<DocumentReference>("DocumentReference", (x) => x.subject?.reference === pid && x.docStatus === "final")) {
    entradas.push({ id: d.id, fecha: d.date, autor: d.author?.[0], tipo: d.type?.text ?? "Documento", resumen: d.description || d.type?.text || "Documento firmado" });
  }
  for (const c of ctx.repo.buscar<Communication>("Communication", (x) => x.subject.reference === pid)) {
    entradas.push({ id: c.id, fecha: c.sent, autor: c.sender, tipo: "Comunicación", resumen: c.payload?.[0]?.contentString ?? "Comunicación al paciente" });
  }
  for (const s of ctx.repo.buscar<ServiceRequest>("ServiceRequest", (x) => x.subject.reference === pid && x.intent === "order")) {
    entradas.push({ id: s.id, fecha: s.authoredOn, autor: s.requester, tipo: "Derivación/petición", resumen: `${s.code?.text ?? ""} — ${s.reasonCode?.[0]?.text ?? "firmada"}` });
  }
  return entradas.sort((a, b) => (b.fecha ?? "").localeCompare(a.fecha ?? ""));
}

// ---------- Panel ----------

export function crearPanelHistorial(ctx: ContextoExtension) {
  return function PanelHistorial() {
    useCambiosRepositorio(ctx.repo);
    const pacientes = ctx.repo.buscar<Patient>("Patient");
    const [pacienteId, setPacienteId] = useState(pacientes[0]?.id ?? "");
    const paciente = ctx.repo.leer<Patient>("Patient", pacienteId);
    if (!paciente) return <p>No hay pacientes.</p>;
    const pid = `Patient/${paciente.id}`;

    return (
      <>
        <Seccion
          titulo="Historial clínico"
          extra={
            <select style={{ width: "auto" }} value={pacienteId} onChange={(e) => setPacienteId(e.target.value)}>
              {pacientes.map((p) => <option key={p.id} value={p.id}>{nombreDe(p)}</option>)}
            </select>
          }
        >
          <ResumenIPS ctx={ctx} pid={pid} paciente={paciente} />
        </Seccion>
        <Seccion titulo="Cronología (color según el rol que escribió cada entrada)">
          <Leyenda />
          <Cronologia ctx={ctx} pid={pid} />
        </Seccion>
      </>
    );
  };
}

/** 1 · Resumen sintetizado por ámbitos clínicos (patrón HL7 IPS — GAPS G-14). */
function ResumenIPS({ ctx, pid, paciente }: { ctx: ContextoExtension; pid: string; paciente: Patient }) {
  const flags = ctx.repo.buscar<Flag>("Flag", (f) => f.subject.reference === pid && f.status === "active");
  const problemas = ctx.repo.buscar<Condition>("Condition", (c) => c.subject.reference === pid && c.clinicalStatus?.text === "active");
  const meds = ctx.repo.buscar<MedicationRequest>("MedicationRequest", (m) => m.subject.reference === pid && m.status === "active");

  // Últimas constantes: la observación más reciente de cada métrica.
  const porMetrica = new Map<string, Observation>();
  for (const o of ctx.repo.buscar<Observation>("Observation", (x) => x.subject.reference === pid && Boolean(x.valueQuantity || x.component))) {
    const clave = o.code.coding?.[0]?.code ?? o.code.text ?? "";
    if (!porMetrica.has(clave)) porMetrica.set(clave, o); // buscar() ya ordena de más reciente a más antigua
  }
  const constantes = [...porMetrica.values()].slice(0, 6);

  const derivaciones = ctx.repo.buscar<ServiceRequest>("ServiceRequest", (s) => s.subject.reference === pid && s.status === "active");
  const tareas = ctx.repo.buscar<Task>("Task", (t) => t.for?.reference === pid && t.status !== "completed" && t.status !== "rejected");
  const docs = ctx.repo.buscar<DocumentReference>("DocumentReference", (d) => d.subject?.reference === pid && d.docStatus === "final").slice(0, 3);

  return (
    <Tarjeta>
      <div className="fila separada">
        <h3>Resumen sintetizado · {nombreDe(paciente)}</h3>
        <Insignia tipo="neutra">Estructura IPS (HL7)</Insignia>
      </div>
      <div className="rejilla-2" style={{ marginTop: "0.4rem" }}>
        <div>
          <label>Alergias y avisos</label>
          <p>{flags.length ? flags.map((f) => `⚑ ${f.code.text}`).join(" · ") : "Sin avisos activos"}</p>
          <label style={{ marginTop: "0.5rem" }}>Problemas activos</label>
          <p>{problemas.length ? problemas.map((c) => c.code.text).join(" · ") : "Ninguno registrado"}</p>
          <label style={{ marginTop: "0.5rem" }}>Medicación activa</label>
          <p>{meds.length ? meds.map((m) => m.medicationCodeableConcept.text).join(" · ") : "Sin medicación activa"}</p>
        </div>
        <div>
          <label>Últimas constantes</label>
          {constantes.length ? constantes.map((o) => (
            <p key={o.id} className="dato-clinico">
              {o.code.text}: {o.valueQuantity ? `${o.valueQuantity.value} ${o.valueQuantity.unit}` : o.component?.map((c) => c.valueQuantity?.value).join("/")}{" "}
              <small>({fechaCorta(o.effectiveDateTime)})</small>
            </p>
          )) : <p>Sin constantes registradas</p>}
          <label style={{ marginTop: "0.5rem" }}>Procesos en curso</label>
          <p>
            {derivaciones.length ? `${derivaciones.length} derivación(es)/petición(es) activas. ` : ""}
            {tareas.length ? `${tareas.length} tarea(s) abiertas. ` : ""}
            {!derivaciones.length && !tareas.length && "Nada en curso"}
          </p>
          <label style={{ marginTop: "0.5rem" }}>Últimos documentos</label>
          <p>{docs.length ? docs.map((d) => d.type?.text).join(" · ") : "Sin documentos"}</p>
        </div>
      </div>
      <p className="nota-pie">
        Síntesis generada por el núcleo con la estructura del International Patient Summary (alergias, problemas y
        medicación como ámbitos obligatorios). No sustituye la lectura de las entradas completas.
      </p>
    </Tarjeta>
  );
}

function Leyenda() {
  return (
    <p style={{ marginBottom: "0.5rem" }}>
      {COLOR_ROL.map((c) => (
        <span key={c.clave} style={{ marginRight: "0.7rem", fontSize: "0.78rem" }}>
          <span style={{ display: "inline-block", width: 12, height: 12, borderRadius: 3, background: `var(${c.variable})`, border: "1px solid var(--linea)", verticalAlign: "middle", marginRight: 4 }} />
          {c.etiqueta}
        </span>
      ))}
    </p>
  );
}

/** 2 · Cronología: fecha, hora, profesional y resumen en negrita (máx. 4 líneas). */
function Cronologia({ ctx, pid }: { ctx: ContextoExtension; pid: string }) {
  const entradas = entradasDe(ctx, pid);
  if (!entradas.length) return <Tarjeta><p>Sin entradas en el historial.</p></Tarjeta>;
  return (
    <>
      {entradas.map((e) => {
        const rol = rolDeProfesional(ctx, e.autor);
        const fecha = e.fecha ? new Date(e.fecha) : undefined;
        return (
          <div key={e.id} className="hist-entrada" style={{ background: `var(${rol.variable})`, borderLeftColor: "var(--tinta-suave)" }}>
            <div className="fila separada">
              <small>
                {fecha ? fecha.toLocaleDateString("es-ES", { day: "2-digit", month: "short", year: "numeric" }) : "—"} ·{" "}
                {fecha ? fecha.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" }) : "—"} ·{" "}
                <strong>{e.autor?.display ?? "profesional no registrado"}</strong> ({rol.etiqueta})
              </small>
              <Insignia tipo="neutra">{e.tipo}</Insignia>
            </div>
            <div className="hist-resumen">{e.resumen}</div>
          </div>
        );
      })}
    </>
  );
}
