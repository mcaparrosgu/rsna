/**
 * EXTENSIÓN · Calidad/Dirección (Ítem 5 — panel de indicadores de
 * supervisión). Implementa DISENO_ITEM5_PANEL_INDICADORES.md sobre el núcleo
 * de datos ya cerrado en D-38 (decisión humana en el AuditEvent), G-27
 * (auditar el bloqueo por consentimiento) y D-39 (rol `calidad`, scope
 * user/AuditEvent.r únicamente).
 *
 * Único panel: los tres indicadores (tasa de decisión humana sobre IA, tasa
 * de bloqueo por consentimiento, tasa de descarte de alertas), cada cifra
 * desplegable hasta sus AuditEvent.id exactos. Nada de pacientes, nada de
 * paneles clínicos — el rol calidad no tiene scope sobre ningún otro recurso.
 */
import type { ManifiestoExtension } from "../../nucleo/extensiones/tipos";

export const manifiesto: ManifiestoExtension = {
  id: "calidad",
  nombre: "Calidad / Dirección · panel de indicadores de supervisión",
  version: "0.1.0",
  roles: ["calidad"],
  codigosMapa: ["Item-5"],
  preparadas: [],
  // Panel de solo lectura: únicamente necesita leer AuditEvent del repositorio.
  // No escribe (el scope D-39 es user/AuditEvent.r, sin 'c'/'u'/'d') ni necesita
  // comprobar auth.puede() por sí mismo (el aislamiento ya es estructural).
  capacidadesNucleo: ["repo"],
  cargar: () => import("./index"),
};
