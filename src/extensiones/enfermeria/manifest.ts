/**
 * EXTENSIÓN 2 · Enfermería — manifiesto.
 * Implementa (Mapa Maestro): A-03-4 monitorización remota de crónicos (RPM).
 * Preparadas (fase posterior, sin código — DECISIONES D-14):
 *   C-7 centinela/coordinador del paciente crónico complejo,
 *   E-02-1 chatbot educativo post-diagnóstico en lenguaje claro.
 * B-05-3 (riesgo de ingreso en crónicos) — ✅ ACTIVADA en la Ext. 5: el
 * anclaje que vivía aquí se ha convertido en función del NÚCLEO
 * (pasarelaIA.estimarRiesgoIngreso, índice LACE — GAPS G-20) con su primera
 * interfaz en medicina-interna. Esta extensión puede consumir la MISMA
 * función para sus crónicos cuando lo necesite, sin duplicarla.
 */
import type { ManifiestoExtension } from "../../nucleo/extensiones/tipos";

export const manifiesto: ManifiestoExtension = {
  id: "enfermeria",
  nombre: "Enfermería · monitorización de crónicos",
  version: "0.1.0",
  roles: ["enfermeria"],
  codigosMapa: ["A-03-4"],
  preparadas: ["C-7", "E-02-1"], // B-05-3 activada (núcleo + Ext. 5) — ver cabecera
  capacidadesNucleo: ["repo", "auth", "auditoria", "eventos", "ia"],
  cargar: () => import("./index"),
};
