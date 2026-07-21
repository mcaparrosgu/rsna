/**
 * EXTENSIÓN Calidad/Dirección · Panel de indicadores de supervisión (Ítem 5).
 * DISENO_ITEM5_PANEL_INDICADORES.md, sobre el núcleo de cálculo en
 * nucleo/indicadores/indicadores.ts.
 *
 * REGLA DE ORO DE ESTE COMPONENTE (§3.2 del diseño, G-28 sin resolver):
 * NUNCA renderiza `entity.description` ni `entity.what.display` de ningún
 * AuditEvent — ambos pueden llevar nombres de pacientes en texto libre. Todo
 * lo que se pinta sale de `id`, `recorded`, `action`, `outcome` y
 * `purposeOfEvent`. Si tienes que añadir un campo nuevo a este panel,
 * compruébalo contra esa lista antes de tocar `entity`.
 */
import { useMemo, useState } from "react";
import type { ContextoExtension } from "../../nucleo/extensiones/tipos";
import { Insignia, Seccion, Tarjeta, useCambiosRepositorio } from "../../nucleo/ui/componentes";
import type { AuditEvent } from "../../nucleo/fhir/tipos";
import { fechaCorta, fechaHora } from "../../nucleo/fhir/utilidades";
import {
  calcularIndicador1,
  calcularIndicador2,
  calcularIndicador3,
  estadoCifra,
  UMBRAL_HONESTIDAD_ESTADISTICA,
  PROPOSITOS_EXCLUIDOS_INDICADOR_1,
  type CifraAuditable,
  type Periodo,
  type ResultadoIndicador1,
} from "../../nucleo/indicadores/indicadores";

function hoyISO(offsetDias = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDias);
  return d.toISOString().slice(0, 10);
}

export function crearPanelIndicadores(ctx: ContextoExtension) {
  return function PanelIndicadores() {
    useCambiosRepositorio(ctx.repo);
    const eventos = ctx.repo.buscar<AuditEvent>("AuditEvent");
    const eventosPorId = useMemo(() => new Map(eventos.map((e) => [e.id, e])), [eventos]);
    const primerEvento = useMemo(
      () => [...eventos].sort((a, b) => a.recorded.localeCompare(b.recorded))[0],
      [eventos]
    );

    // Por defecto: desde hace un año hasta mañana (cerrado-abierto), para que
    // la demo muestre todo lo sembrado sin que quien lo revise tenga que
    // adivinar el rango. El diseño (§0) exige mostrar la fecha de inicio real
    // de la serie, no aparentar que mide desde siempre — de ahí el aviso del
    // primer AuditEvent, independiente del selector de periodo.
    const [desde, setDesde] = useState(() => hoyISO(-365));
    const [hasta, setHasta] = useState(() => hoyISO(1));
    const periodo: Periodo = useMemo(
      () => ({ desde: `${desde}T00:00:00.000Z`, hasta: `${hasta}T00:00:00.000Z` }),
      [desde, hasta]
    );

    const indicador1 = useMemo(() => calcularIndicador1(eventos, periodo), [eventos, periodo]);
    const indicador2 = useMemo(() => calcularIndicador2(eventos, periodo), [eventos, periodo]);
    const indicador3 = useMemo(() => calcularIndicador3(eventos, periodo), [eventos, periodo]);

    function exportarJSON() {
      const payload = { periodo, generadoEn: new Date().toISOString(), indicador1, indicador2, indicador3 };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `indicadores-supervision_${desde}_a_${hasta}.json`;
      a.click();
      URL.revokeObjectURL(url);
    }

    return (
      <>
        <Seccion
          titulo="Panel de indicadores de supervisión (Ítem 5)"
          extra={<button onClick={exportarJSON}>⬇ Exportar JSON (art. 12)</button>}
        >
          <Tarjeta>
            <p className="suave" style={{ margin: 0 }}>
              Rol <strong>calidad/dirección</strong> (D-39): solo lectura de <code>AuditEvent</code>{" "}
              (<code>user/AuditEvent.r</code>). Sin pacientes, sin recursos clínicos, sin descripciones en texto
              libre — solo agregados sobre id, fecha, acción, resultado y propósito.
            </p>
            {primerEvento ? (
              <p className="nota-pie">
                Primer <code>AuditEvent</code> del sistema: {fechaHora(primerEvento.recorded)}. Los indicadores 1 y 2
                solo cuentan desde que D-38/G-27 se desplegaron: no hay reconstrucción retroactiva de eventos
                históricos (§0 del diseño).
              </p>
            ) : (
              <p className="nota-pie">Todavía no hay ningún AuditEvent en el sistema.</p>
            )}
            <div className="fila" style={{ marginTop: "0.6rem" }}>
              <label style={{ margin: 0 }}>Periodo desde</label>
              <input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} />
              <label style={{ margin: 0 }}>hasta</label>
              <input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} />
            </div>
          </Tarjeta>
        </Seccion>

        <Seccion titulo="Indicador 1 · Tasa de decisión humana sobre IA, por función">
          {indicador1.map((r) => (
            <FilaIndicador1 key={r.proposito} r={r} eventosPorId={eventosPorId} />
          ))}
        </Seccion>

        <Seccion titulo="Indicador 2 · Tasa de bloqueo por consentimiento">
          <CifraDetalle cifra={indicador2} eventosPorId={eventosPorId} />
        </Seccion>

        <Seccion titulo="Indicador 3 · Tasa de descarte de alertas, por tipo">
          {indicador3.map((r) => (
            <CifraDetalle key={r.proposito} cifra={r.cifra} eventosPorId={eventosPorId} />
          ))}
        </Seccion>

        <Seccion titulo="Propósitos que no alimentan ningún indicador (§4.4, la exclusión también es auditable)">
          <Tarjeta>
            <ul style={{ margin: 0, paddingLeft: "1.2rem" }}>
              {PROPOSITOS_EXCLUIDOS_INDICADOR_1.map((p) => (
                <li key={p.proposito} style={{ marginBottom: "0.3rem" }}>
                  <code>{p.proposito}</code>: {p.porque}
                </li>
              ))}
            </ul>
          </Tarjeta>
        </Seccion>
      </>
    );
  };
}

// ---------- Piezas de presentación (todas reciben solo campos seguros) ----------

/**
 * Limitaciones conocidas de instrumentación de dos filas concretas del
 * indicador 1 (INFORME_TAREA3_PANEL.md / PROPUESTA_NOTAS_LIMITACIONES_PANEL.md):
 * sin esta nota, un "sin actividad"/"100%" en estas dos filas se lee como
 * "no ha pasado nada" cuando en realidad es "esto no se puede medir todavía"
 * — la misma ambigüedad que el diseño ya evita en el resto del panel (§1.3).
 */
const NOTAS_LIMITACION_CONOCIDA: Partial<Record<string, string>> = {
  "priorizacion-derivacion":
    "Este número refleja solo la decisión sobre la PRIORIDAD sugerida por la IA. El volante " +
    "enriquecido (el resumen clínico que se adjunta automáticamente al firmar) no pasa por " +
    "ningún paso de revisión en la pantalla de firma —el profesional no lo ve antes de " +
    "guardarse— y no tiene su propio evento de auditoría: viaja dentro del mismo evento que la " +
    "prioridad. No hay hoy ninguna señal, en ningún sitio, de si su contenido concreto se " +
    "consideró correcto o se editó.",
  "seguridad-medicacion":
    "Este indicador todavía no puede medirse de forma fiable. Los avisos de seguridad de " +
    "medicación se generan al abrir la consulta y no dejan un registro propio en ese momento — " +
    "solo queda constancia cuando el profesional responde. Por eso mostrará \"sin actividad\" " +
    "aunque haya respuestas registradas en el sistema: es una limitación de cómo se audita hoy, " +
    "no una ausencia real de supervisión.",
};

function MensajeEstado({ cifra }: { cifra: CifraAuditable }) {
  const estado = estadoCifra(cifra);
  if (estado === "sin-actividad") {
    return <p className="suave" style={{ margin: 0 }}>Sin actividad de IA registrada en este periodo para esta función.</p>;
  }
  if (estado === "sin-decision") {
    return (
      <p style={{ margin: 0 }}>
        <Insignia tipo="aviso">Sin decisión humana</Insignia>{" "}
        {cifra.denominador.valor} propuesta{cifra.denominador.valor === 1 ? "" : "s"} de IA sin ninguna decisión
        humana registrada en este periodo.
      </p>
    );
  }
  return null;
}

function FilaIndicador1({ r, eventosPorId }: { r: ResultadoIndicador1; eventosPorId: Map<string, AuditEvent> }) {
  const conDatos = estadoCifra(r.cifra) === "con-datos";
  return (
    <div style={{ marginBottom: "0.75rem" }}>
      <CifraDetalle cifra={r.cifra} eventosPorId={eventosPorId} notaLimitacion={NOTAS_LIMITACION_CONOCIDA[r.proposito]} />
      {conDatos && (
        <p className="nota-pie" style={{ marginTop: "-0.5rem" }}>
          Desglose: {r.desglose.aceptada.valor} aceptada(s) · {r.desglose.editada.valor} editada(s) ·{" "}
          {r.desglose.rechazada.valor} rechazada(s).
        </p>
      )}
    </div>
  );
}

function CifraDetalle({
  cifra,
  eventosPorId,
  notaLimitacion,
}: {
  cifra: CifraAuditable;
  eventosPorId: Map<string, AuditEvent>;
  notaLimitacion?: string;
}) {
  const estado = estadoCifra(cifra);
  return (
    <Tarjeta>
      <div className="fila separada">
        <h3 style={{ margin: 0 }}>{cifra.etiqueta}</h3>
        {cifra.porcentaje !== undefined && <Insignia tipo="neutra">{Math.round(cifra.porcentaje * 100)}%</Insignia>}
      </div>
      <MensajeEstado cifra={cifra} />
      {estado === "con-datos" && (
        <p style={{ margin: "0.3rem 0" }}>
          <strong>{cifra.numerador.valor}</strong> de <strong>{cifra.denominador.valor}</strong>
          {cifra.porcentaje === undefined && (
            <> — muestra insuficiente para un porcentaje (regla: n &lt; {UMBRAL_HONESTIDAD_ESTADISTICA}).</>
          )}
        </p>
      )}
      {notaLimitacion && (
        <p className="nota-pie" style={{ borderTop: "none", paddingTop: 0 }}>
          <Insignia tipo="aviso">Limitación conocida</Insignia> {notaLimitacion}
        </p>
      )}
      <details>
        <summary>Ver el detalle auditable (regla, periodo, AuditEvent.id)</summary>
        <p className="nota-pie" style={{ marginTop: "0.4rem" }}>{cifra.regla}</p>
        <p className="nota-pie">
          Periodo: {fechaCorta(cifra.periodo.desde)} – {fechaCorta(cifra.periodo.hasta)}
        </p>
        <TablaEventos titulo="Denominador" ids={cifra.denominador.auditEventIds} eventosPorId={eventosPorId} />
        <TablaEventos titulo="Numerador" ids={cifra.numerador.auditEventIds} eventosPorId={eventosPorId} />
      </details>
    </Tarjeta>
  );
}

/** Único punto que pinta filas de AuditEvent en este panel: por diseño, solo
 * lee id/recorded/action/purposeOfEvent — nunca entity.description ni
 * entity.what.display (G-28). */
function TablaEventos({ titulo, ids, eventosPorId }: { titulo: string; ids: string[]; eventosPorId: Map<string, AuditEvent> }) {
  if (!ids.length) return <p className="nota-pie">{titulo}: sin eventos.</p>;
  return (
    <div style={{ marginTop: "0.5rem" }}>
      <label style={{ fontSize: "0.78rem" }}>{titulo} ({ids.length})</label>
      <table className="lista">
        <thead>
          <tr><th>AuditEvent.id</th><th>Cuándo</th><th>Acción</th><th>Propósito</th></tr>
        </thead>
        <tbody>
          {ids.map((id) => {
            const e = eventosPorId.get(id);
            return (
              <tr key={id}>
                <td className="dato-clinico">{id}</td>
                <td style={{ whiteSpace: "nowrap" }}>{e ? fechaHora(e.recorded) : "—"}</td>
                <td>{e?.action ?? "—"}</td>
                <td>{e?.purposeOfEvent?.[0]?.text ?? "—"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
