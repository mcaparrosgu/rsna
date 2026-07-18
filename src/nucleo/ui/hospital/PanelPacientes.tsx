/**
 * NÚCLEO · ui/hospital (nacido en la Ext. 5, PROMOCIONADO en la Ext. 6 — D-33:
 * medicina interna y especialistas comparten estas pantallas y las extensiones
 * no se importan entre sí, mismo criterio que D-30/planta y el Scribe).
 * EXTENSIÓN 5 · Panel "Mis pacientes" — dashboard de paciente integrado
 * (B-05-2 · nudo 3 del mapa: "decisiones con información incompleta,
 * 10-15 min/paciente buscando info").
 *
 * Es la AMPLIACIÓN del briefing preconsulta de la Ext. 1 (A-06-2, la ficha de
 * 5 puntos — nota G-1 de GAPS) al contexto de hospitalización: mismos ámbitos
 * IPS (G-14: problemas, medicación, constantes, documentos, pendientes) más
 * lo que la planta ya calcula — NEWS2 agregado (G-4/B-03-2) y el riesgo de
 * reingreso B-05-3 (índice LACE del núcleo, G-20). Todo de LECTURA: este
 * panel agrega, no decide.
 */
import { useState } from "react";
import type { ContextoExtension } from "../../extensiones/tipos";
import { Insignia, Seccion, Tarjeta, useCambiosRepositorio } from "../componentes";
import type { Condition, DocumentReference, Flag, MedicationRequest, Patient, Task } from "../../fhir/tipos";
import { edad, fechaCorta, fechaHora, nombreDe } from "../../fhir/utilidades";
import { ingresosDePlanta, observacionesDe, type IngresoDePlanta } from "../../fhir/planta";
import { riesgoDeIngreso } from "./riesgo";

/**
 * GAP-E (D-37): filtro OPCIONAL de relación paciente–profesional. Sin filtro
 * (medicina-interna: cubre la planta entera, y eso es correcto), se ven todos
 * los ingresos. Con filtro (especialista: solo pacientes con interconsulta
 * suya), solo pasan los que devuelven true.
 */
export function crearPanelPacientes(ctx: ContextoExtension, filtroRelacion?: (paciente: Patient) => boolean) {
  return function PanelPacientes() {
    useCambiosRepositorio(ctx.repo);
    const ingresos = ingresosDePlanta(ctx.repo)
      .filter((i) => i.paciente)
      .filter((i) => !filtroRelacion || filtroRelacion(i.paciente));
    const [pacienteId, setPacienteId] = useState(ingresos[0]?.paciente.id ?? "");
    const ingreso = ingresos.find((i) => i.paciente.id === pacienteId) ?? ingresos[0];

    if (!ingreso) return <p>No hay pacientes ingresados en la planta.</p>;

    return (
      <>
        <Seccion
          titulo={`Mis pacientes · ${ingresos.length} ingresado(s)`}
          extra={
            <select style={{ width: "auto" }} value={ingreso.paciente.id} onChange={(e) => setPacienteId(e.target.value)}>
              {ingresos.map((i) => <option key={i.paciente.id} value={i.paciente.id}>{i.cama.name} · {nombreDe(i.paciente)}</option>)}
            </select>
          }
        >
          <Dashboard ctx={ctx} ingreso={ingreso} />
        </Seccion>
      </>
    );
  };
}

// ---------- B-05-2 · La pantalla única ----------

function Dashboard({ ctx, ingreso }: { ctx: ContextoExtension; ingreso: IngresoDePlanta }) {
  const { paciente, encounter, cama } = ingreso;
  const pid = `Patient/${paciente.id}`;

  const flags = ctx.repo.buscar<Flag>("Flag", (f) => f.subject.reference === pid && f.status === "active");
  const problemas = ctx.repo.buscar<Condition>("Condition", (c) => c.subject.reference === pid && c.clinicalStatus?.text === "active");
  const medicaciones = ctx.repo.buscar<MedicationRequest>("MedicationRequest", (m) => m.subject.reference === pid && m.status === "active");
  const observaciones = observacionesDe(ctx.repo, paciente.id);
  const news = ctx.ia.calcularNEWS2(observaciones);
  const riesgo = riesgoDeIngreso(ctx, paciente.id, encounter);
  const documentos = ctx.repo.buscar<DocumentReference>(
    "DocumentReference",
    (d) => d.subject?.reference === pid && d.docStatus === "final" && d.status === "current"
  ).slice(0, 4);
  const pendientes = ctx.repo.buscar<Task>(
    "Task",
    (t) => t.for?.reference === pid && t.status !== "completed" && t.status !== "rejected"
  );
  const diasEstancia = encounter.period?.start
    ? Math.floor((Date.now() - new Date(encounter.period.start).getTime()) / (24 * 3600 * 1000))
    : 0;

  return (
    <Tarjeta>
      <div className="fila separada">
        <h3>
          {nombreDe(paciente)} · {edad(paciente.birthDate)} años · {cama.name}{" "}
          {flags.map((f) => <Insignia key={f.id} tipo="alerta">⚑ {f.code.text}</Insignia>)}
        </h3>
        <Insignia tipo="neutra">Día +{diasEstancia} de ingreso</Insignia>
      </div>
      <p className="suave" style={{ margin: "0.2rem 0 0.6rem" }}>
        Motivo de ingreso: {encounter.reasonCode?.[0]?.text ?? "sin motivo registrado"}
      </p>

      {/* B-05-3 · riesgo de reingreso, siempre con su porqué desplegable */}
      <div className="fila" style={{ marginBottom: "0.6rem" }}>
        <Insignia tipo={riesgo.banda === "alto" ? "alerta" : riesgo.banda === "moderado" ? "aviso" : "firmado"}>
          Riesgo de reingreso {riesgo.banda.toUpperCase()} · LACE {riesgo.puntos}
        </Insignia>
        <Insignia tipo={news.banda === "alta" ? "alerta" : news.banda === "media" ? "aviso" : "firmado"}>
          NEWS2 {news.total} · banda {news.banda}
        </Insignia>
      </div>
      <details style={{ marginBottom: "0.6rem" }}>
        <summary>¿Por qué este riesgo? (explicabilidad, AI Act art. 13)</summary>
        <ul>{riesgo.porque.map((p, i) => <li key={i}>{p}</li>)}</ul>
        <p className="nota-pie">{riesgo.fuente}. La escala señala; la decisión clínica es tuya.</p>
      </details>

      <div className="rejilla-2">
        <div>
          <label>Problemas activos (CIE-10)</label>
          <p>{problemas.length ? problemas.map((c) => `${c.code.text}${c.code.coding?.[0]?.code ? ` (${c.code.coding[0].code})` : ""}`).join(" · ") : "Ninguno registrado"}</p>
          <label style={{ marginTop: "0.5rem" }}>Medicación activa del episodio</label>
          <p>{medicaciones.length ? medicaciones.map((m) => m.medicationCodeableConcept.text).join(" · ") : "Sin medicación activa"}</p>
          <label style={{ marginTop: "0.5rem" }}>Documentos firmados</label>
          {documentos.length
            ? documentos.map((d) => <p key={d.id} className="dato-clinico">{d.type?.text ?? "Documento"} · {fechaHora(d.date)}</p>)
            : <p>Ninguno todavía</p>}
        </div>
        <div>
          <label>Últimas constantes {news.faltan.length > 0 && <small>· sin dato: {news.faltan.join(", ")}</small>}</label>
          {observaciones.slice(0, 4).map((o) => (
            <p key={o.id} className="dato-clinico">
              {o.code.text}: {o.valueQuantity
                ? `${o.valueQuantity.value} ${o.valueQuantity.unit}`
                : o.component
                  ? o.component.map((c) => c.valueQuantity?.value).join("/")
                  : o.note?.[0]?.text ?? "—"}{" "}
              <small>({fechaCorta(o.effectiveDateTime)})</small>
            </p>
          ))}
          {observaciones.length === 0 && <p>Sin constantes registradas</p>}
          <label style={{ marginTop: "0.5rem" }}>Pendientes y alertas abiertas</label>
          {pendientes.length
            ? pendientes.map((t) => <p key={t.id} className="dato-clinico">{t.priority === "urgent" && <Insignia tipo="alerta">urgente</Insignia>} {t.description}</p>)
            : <p>Nada pendiente</p>}
        </div>
      </div>
      <p className="nota-pie">
        Dashboard de paciente integrado (B-05-2): ampliación del briefing A-06-2 con los ámbitos IPS (G-14), el NEWS2
        agregado de la planta (B-03-2) y el riesgo de reingreso (B-05-3, núcleo). Agrega lo registrado — no sustituye la
        lectura de la HC completa.
      </p>
    </Tarjeta>
  );
}
