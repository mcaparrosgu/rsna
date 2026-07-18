/**
 * EXTENSIÓN 6 · Filtro de relación paciente–profesional (GAP-E, D-37).
 *
 * Sin este filtro, `PanelPacientes.tsx` y `PanelAlta.tsx` (nucleo/ui/hospital,
 * compartidos con medicina-interna — D-33) muestran TODA la planta: correcto
 * para el internista, que la cubre entera, pero no para un especialista, que
 * solo debería ver (y poder firmar el alta de) los pacientes con los que
 * tiene una relación clínica declarada.
 *
 * Sin `CareTeam` todavía (limitación documentada en DECISIONES D-37), la
 * única relación clínica que el sistema puede declarar hoy es la
 * interconsulta: `Task.owner` (especialidad destino) + `ServiceRequest`
 * (código CODIGOS_TAREA.INTERCONSULTA — GAPS G-21) bastan, no hace falta
 * inventar un recurso nuevo.
 */
import type { ContextoExtension } from "../../nucleo/extensiones/tipos";
import type { Patient, PractitionerRole, Task } from "../../nucleo/fhir/tipos";
import { CODIGOS_TAREA } from "../../nucleo/fhir/tipos";
import { idDeReferencia } from "../../nucleo/fhir/utilidades";

/** Una interconsulta cerrada sigue contando como relación "reciente" durante esta ventana. */
const DIAS_RELACION_TRAS_CIERRE = 30;

/**
 * Construye el predicado paciente → ¿hay relación? para la sesión actual:
 * true si existe una interconsulta (Task) de este paciente donde el
 * profesional es el solicitante, o donde el destino es su especialidad
 * (PractitionerRole.code), y esa interconsulta está abierta o se cerró hace
 * menos de DIAS_RELACION_TRAS_CIERRE días.
 */
export function crearFiltroPacientesRelacionados(ctx: ContextoExtension): (paciente: Patient) => boolean {
  return (paciente: Patient) => {
    const miRol = ctx.repo.buscar<PractitionerRole>(
      "PractitionerRole",
      (r) => idDeReferencia(r.practitioner) === ctx.sesion.practitionerId
    )[0];
    const miEspecialidad = miRol?.code?.[0]?.text;
    const limite = Date.now() - DIAS_RELACION_TRAS_CIERRE * 24 * 3600 * 1000;

    const interconsultas = ctx.repo.buscar<Task>(
      "Task",
      (t) =>
        t.code?.text === CODIGOS_TAREA.INTERCONSULTA &&
        t.for?.reference === `Patient/${paciente.id}` &&
        (idDeReferencia(t.requester) === ctx.sesion.practitionerId ||
          (Boolean(miEspecialidad) && t.owner?.display === miEspecialidad))
    );

    return interconsultas.some((t) => {
      if (t.businessStatus?.text !== "cerrada") return true; // pendiente o respondida: relación abierta
      const cierre = t.note?.[t.note.length - 1]?.time ?? t.authoredOn;
      return Boolean(cierre && new Date(cierre).getTime() >= limite);
    });
  };
}
