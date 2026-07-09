/**
 * NÚCLEO · Panel de auditoría — visible en todas las extensiones.
 * Enseña la trazabilidad exigida por § NORMATIVA y AI Act art. 12:
 * quién hizo qué, cuándo, y qué decisión humana hubo sobre cada propuesta de IA.
 */
import type { ContextoExtension } from "../extensiones/tipos";
import { Seccion, Tarjeta, useCambiosRepositorio } from "./componentes";
import type { AuditEvent } from "../fhir/tipos";
import { fechaHora } from "../fhir/utilidades";

export function crearPanelAuditoria(ctx: ContextoExtension) {
  return function PanelAuditoria() {
    useCambiosRepositorio(ctx.repo);
    const eventos = ctx.repo.buscar<AuditEvent>("AuditEvent").slice(0, 60);
    return (
      <Seccion titulo="Registro de auditoría (AuditEvent FHIR)">
        <Tarjeta>
          {eventos.length === 0 && <p>Aún no hay eventos en esta sesión.</p>}
          <table className="lista">
            <thead><tr><th>Cuándo</th><th>Quién</th><th>Qué</th><th>Propósito</th></tr></thead>
            <tbody>
              {eventos.map((e) => (
                <tr key={e.id}>
                  <td style={{ whiteSpace: "nowrap" }}>{fechaHora(e.recorded)}</td>
                  <td>{e.agent[0]?.name ?? "—"}</td>
                  <td>{e.entity?.[0]?.description ?? "—"}</td>
                  <td>{e.purposeOfEvent?.[0]?.text ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="nota-pie">
            Cada firma registra si la propuesta de la IA fue aceptada, editada o rechazada — la métrica base de la
            supervisión humana efectiva (AI Act art. 14) y de la calidad futura de los modelos.
          </p>
        </Tarjeta>
      </Seccion>
    );
  };
}
