/**
 * NÚCLEO · Lecturas de planta hospitalaria compartidas entre extensiones.
 *
 * Nació en la Ext. 4 (enfermería hospitalaria) y se PROMOCIONA al núcleo en la
 * Ext. 5 (medicina interna): dos roles distintos leen la misma planta (camas =
 * FHIR Location 'bd', ingreso = Encounter class IMP con location — G-18/D-25)
 * y la regla del proyecto es no duplicar ni importar entre extensiones
 * (ARQUITECTURA: las extensiones solo hablan con el núcleo).
 */
import type { Repositorio } from "../almacen/repositorio";
import type { Encounter, Location, Observation, Patient } from "./tipos";
import { idDeReferencia } from "./utilidades";

export interface IngresoDePlanta {
  cama: Location;
  encounter: Encounter;
  paciente: Patient;
}

/** Ingresos activos de la planta: cama → paciente (las camas libres van con paciente undefined). */
export function ingresosDePlanta(repo: Repositorio): IngresoDePlanta[] {
  const camas = repo.buscar<Location>("Location", (l) => l.physicalType?.text === "bd" && l.status !== "inactive");
  const resultado: IngresoDePlanta[] = [];
  for (const cama of camas) {
    const enc = repo.buscar<Encounter>(
      "Encounter",
      (e) => e.status === "in-progress" && e.class?.code === "IMP" && Boolean(e.location?.some((l) => l.location.reference === `Location/${cama.id}`))
    )[0];
    const pacienteId = enc ? idDeReferencia(enc.subject) : undefined;
    const paciente = pacienteId ? repo.leer<Patient>("Patient", pacienteId) : undefined;
    if (enc && paciente) resultado.push({ cama, encounter: enc, paciente });
    else resultado.push({ cama, encounter: enc as Encounter, paciente: paciente as Patient }); // cama libre → paciente undefined
  }
  return resultado.sort((a, b) => (a.cama.name ?? "").localeCompare(b.cama.name ?? ""));
}

/** Observaciones de un paciente (las listas del repositorio ya vienen ordenadas por fecha). */
export function observacionesDe(repo: Repositorio, pacienteId: string): Observation[] {
  return repo.buscar<Observation>("Observation", (o) => o.subject.reference === `Patient/${pacienteId}`);
}
