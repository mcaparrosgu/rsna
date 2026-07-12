/**
 * EXTENSIÓN 5 · Medicina interna hospitalaria (H-5 / B-05) — manifiesto.
 * Implementa (Mapa Maestro):
 *   B-05-1 informe de alta asistido — REUTILIZA el patrón DOC del núcleo
 *     (DocumentReference borrador→firma, el mismo de la nota A-06-1 y del
 *     briefing de turno B-03-4; cero duplicación) con la estructura del
 *     RD 1093/2010 (GAPS G-19). Al firmar: alta auditada, cama liberada y
 *     aviso a primaria vía TASK (nudo "el informe tarda 24-72 h en llegar a AP").
 *   B-05-2 dashboard de paciente integrado — AMPLIACIÓN del briefing de la
 *     Ext. 1 (A-06-2, nota G-1/GAPS) con los ámbitos IPS (G-14), el NEWS2
 *     agregado (G-4/B-03-2) y el riesgo de reingreso, todo en una pantalla.
 *   B-05-3 riesgo de ingreso/reingreso — ACTIVACIÓN del anclaje declarado en
 *     el manifiesto de la Ext. 2 (D-14): la implementación vive UNA sola vez
 *     en el núcleo (pasarelaIA.estimarRiesgoIngreso, índice LACE — GAPS G-20)
 *     y esta extensión le pone la primera interfaz. La Ext. 2 puede consumir
 *     la misma función para sus crónicos sin duplicarla.
 * Preparadas (fase posterior, sin código — D-14): B-05-4 prescripción
 * contextualizada (necesita N-3/N-6 ampliado) y C-10 interconsulta virtual.
 */
import type { ManifiestoExtension } from "../../nucleo/extensiones/tipos";

export const manifiesto: ManifiestoExtension = {
  id: "medicina-interna",
  nombre: "Medicina interna · planta y altas",
  version: "0.1.0",
  roles: ["medicina-interna"],
  codigosMapa: ["B-05-1", "B-05-2", "B-05-3"],
  preparadas: ["B-05-4", "C-10"],
  capacidadesNucleo: ["repo", "auth", "auditoria", "eventos", "ia"],
  cargar: () => import("./index"),
};
