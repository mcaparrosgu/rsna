/**
 * EXTENSIÓN 4 · Enfermería hospitalaria de planta (H-3 generalizado) — manifiesto.
 * Implementa (Mapa Maestro): B-03-1 documentación por voz (REUTILIZA el scribe
 * compartido del núcleo, G-2 — misma pieza que A-06-1, cero duplicación),
 * B-03-2 NEWS2 en tiempo real (REUTILIZA las bandas G-4 de la pasarela y añade
 * la puntuación agregada del mismo estándar abierto), B-03-4 briefing de cambio
 * de turno como documento (DOC, borrador→firma) + relevos entre turnos vía TASK,
 * y panel de camas/pacientes de la planta (FHIR Location + Encounter.location).
 * Preparadas (fase posterior, sin código — D-14): B-03-3 verificación de
 * medicación con escáner y B-03-5 stocks predictivos (ambas dependen de N-5).
 */
import type { ManifiestoExtension } from "../../nucleo/extensiones/tipos";

export const manifiesto: ManifiestoExtension = {
  id: "enfermeria-hospitalaria",
  nombre: "Enfermería hospitalaria · planta",
  version: "0.1.0",
  roles: ["enfermeria-hospitalaria"],
  codigosMapa: ["B-03-1", "B-03-2", "B-03-4"],
  preparadas: ["B-03-3", "B-03-5"],
  capacidadesNucleo: ["repo", "auth", "auditoria", "eventos", "ia", "audio.captura"],
  cargar: () => import("./index"),
};
