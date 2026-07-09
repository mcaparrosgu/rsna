/**
 * EXTENSIÓN 2 · Enfermería — manifiesto.
 * Implementa (Mapa Maestro): A-03-4 monitorización remota de crónicos (RPM).
 * Preparadas (fase posterior, sin código — DECISIONES D-14):
 *   B-05-3 predicción de riesgo de ingreso en crónicos (30-60 días),
 *   C-7 centinela/coordinador del paciente crónico complejo,
 *   E-02-1 chatbot educativo post-diagnóstico en lenguaje claro.
 */
import type { ManifiestoExtension } from "../../nucleo/extensiones/tipos";

export const manifiesto: ManifiestoExtension = {
  id: "enfermeria",
  nombre: "Enfermería · monitorización de crónicos",
  version: "0.1.0",
  roles: ["enfermeria"],
  codigosMapa: ["A-03-4"],
  preparadas: ["B-05-3", "C-7", "E-02-1"],
  capacidadesNucleo: ["repo", "auth", "auditoria", "eventos", "ia"],
  cargar: () => import("./index"),
};
