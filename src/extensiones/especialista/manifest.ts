/**
 * EXTENSIÓN 6 · Especialista hospitalario (H-6 / B-06) — manifiesto.
 * Implementa (Mapa Maestro):
 *   B-06-1 resumen pre-consulta — REUTILIZA el dashboard de paciente del
 *     núcleo (ui/hospital/PanelPacientes, nacido en H-5 como ampliación del
 *     briefing A-06-2 y PROMOCIONADO en esta extensión, D-33): mismos ámbitos
 *     IPS (G-14), NEWS2 agregado (G-4) y riesgo de reingreso LACE (G-20).
 *   B-06-5 / C-10 sistema de interconsulta virtual asistida — panel nuevo
 *     (PanelEspecialista): ServiceRequest + Task con businessStatus
 *     (pendiente → respondida → cerrada), dossier compilado por IA y
 *     prioridad sugerida con su porqué (la firma el humano, D-16), plazos
 *     24/48 h, y archivo del hilo en la HC al cerrar. Patrón abierto:
 *     Advice & Guidance del NHS e-RS sobre FHIR R4 (GAPS G-21). Sustituye
 *     el circuito de papel + llamada telefónica.
 *   Informe de alta — mismo patrón DOC borrador→firma de H-5 (B-05-1,
 *     RD 1093/2010), compartido desde el núcleo: los especialistas con
 *     pacientes ingresados firman altas por el MISMO circuito auditado.
 * La ESPECIALIDAD concreta (traumatología, cardiología… lista abierta en
 * nucleo/fhir/especialidades) viaja en PractitionerRole.code; el rol de
 * carga es único: "especialista".
 * Preparadas (fase posterior, sin código — D-14): B-06-2 predicción de
 * duración de consulta (N-3), B-06-3 alta inteligente de especialista (N-3)
 * y B-06-4 checklist preoperatorio automático (N-8/agenda quirúrgica).
 */
import type { ManifiestoExtension } from "../../nucleo/extensiones/tipos";

export const manifiesto: ManifiestoExtension = {
  id: "especialista",
  nombre: "Especialista hospitalario · interconsultas",
  version: "0.1.0",
  roles: ["especialista"],
  codigosMapa: ["B-06-1", "B-06-5", "C-10"],
  preparadas: ["B-06-2", "B-06-3", "B-06-4"],
  capacidadesNucleo: ["repo", "auth", "auditoria", "eventos", "ia"],
  cargar: () => import("./index"),
};
