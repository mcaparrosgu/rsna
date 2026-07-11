/**
 * EXTENSIÓN 3 · Proceso de derivación en Atención Primaria (AP-13) — manifiesto.
 * Implementa (Mapa Maestro): A-13-1 generador de volante de calidad (la pieza de
 * redacción vive en la pasarela y la usa la Ext. 1 al firmar), A-13-2 dashboard
 * de trazabilidad (fases de tramitación sobre Task.businessStatus), A-13-4
 * retorno del informe del especialista con aviso al médico.
 * A-13-3 (triaje NLP completo) queda PARCIAL: la cola se ordena reutilizando la
 * priorización SR+PRIO ya construida (G-3) y la revisión de calidad es
 * determinista; el NLP real depende de N-3 (queda preparada).
 *
 * REUTILIZA (no duplica): la pasarela SR+PRIO de la Ext. 1, el recurso
 * ServiceRequest y el patrón Task para cooperar con el rol médico (G-9).
 */
import type { ManifiestoExtension } from "../../nucleo/extensiones/tipos";

export const manifiesto: ManifiestoExtension = {
  id: "derivaciones-ap",
  nombre: "Tramitación de derivaciones (AP)",
  version: "0.1.0",
  roles: ["administracion"],
  codigosMapa: ["A-13-1", "A-13-2", "A-13-4"],
  preparadas: ["A-13-3"],
  capacidadesNucleo: ["repo", "auth", "auditoria", "eventos", "ia"],
  cargar: () => import("./index"),
};
