/**
 * EXTENSIÓN 1 · Médico de familia — manifiesto.
 * Implementa (Mapa Maestro): A-06-1 scribe · A-06-2 briefing · A-06-3 CDSS · A-06-5 derivaciones.
 * Más las funciones 2-6 y transversales del doc. "Extensiones IA CAP".
 * Preparada (fase posterior, sin código — DECISIONES D-14): A-06-6 teleconsulta.
 */
import type { ManifiestoExtension } from "../../nucleo/extensiones/tipos";

export const manifiesto: ManifiestoExtension = {
  id: "medico-familia",
  nombre: "Consulta de medicina de familia",
  version: "0.1.0",
  roles: ["medico-familia"],
  codigosMapa: ["A-06-1", "A-06-2", "A-06-3", "A-06-5"],
  preparadas: ["A-06-6"],
  capacidadesNucleo: ["repo", "auth", "auditoria", "eventos", "ia", "audio.captura"],
  cargar: () => import("./index"),
};
