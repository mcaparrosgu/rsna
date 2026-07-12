/**
 * NÚCLEO · ui/hospital (nacido en la Ext. 5, PROMOCIONADO en la Ext. 6 — D-33:
 * medicina interna y especialistas comparten estas pantallas y las extensiones
 * no se importan entre sí, mismo criterio que D-30/planta y el Scribe).
 * EXTENSIÓN 5 · Cálculo del riesgo de reingreso (B-05-3) para un ingreso.
 *
 * La ESCALA vive en el núcleo (pasarelaIA.estimarRiesgoIngreso, índice LACE —
 * GAPS G-20); este módulo solo TRADUCE los recursos FHIR del paciente a la
 * entrada de la escala, de forma trazable:
 *   L → Encounter.period.start del ingreso actual
 *   A → extensión rsna tipo-ingreso ('urgente' | 'programado')
 *   C → códigos CIE-10 de las Condition activas
 *   E → Encounters class EMER de los últimos 6 meses
 */
import type { ContextoExtension } from "../../extensiones/tipos";
import type { Condition, Encounter } from "../../fhir/tipos";
import { EXT } from "../../fhir/tipos";
import { leerExt } from "../../fhir/utilidades";

export function riesgoDeIngreso(ctx: ContextoExtension, pacienteId: string, ingreso: Encounter) {
  const pid = `Patient/${pacienteId}`;
  const dia = 24 * 3600 * 1000;

  const inicio = ingreso.period?.start ? new Date(ingreso.period.start).getTime() : Date.now();
  const diasEstancia = Math.max(0, (Date.now() - inicio) / dia);

  const ingresoUrgente = leerExt(ingreso, EXT.TIPO_INGRESO) === "urgente";

  const codigosCIEActivos = ctx.repo
    .buscar<Condition>("Condition", (c) => c.subject.reference === pid && c.clinicalStatus?.text === "active")
    .map((c) => c.code.coding?.[0]?.code)
    .filter((c): c is string => Boolean(c));

  const hace6m = Date.now() - 180 * dia;
  const visitasUrgencias6m = ctx.repo.buscar<Encounter>(
    "Encounter",
    (e) => e.class?.code === "EMER" && e.subject.reference === pid && Boolean(e.period?.start) && new Date(e.period!.start!).getTime() >= hace6m
  ).length;

  return ctx.ia.estimarRiesgoIngreso({ diasEstancia, ingresoUrgente, codigosCIEActivos, visitasUrgencias6m });
}
