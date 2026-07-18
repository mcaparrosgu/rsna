/**
 * NÚCLEO · Auditoría — cada acción relevante queda registrada como AuditEvent FHIR.
 * Exigido por § NORMATIVA del Mapa Maestro y por el AI Act (art. 12, registro;
 * art. 14, supervisión humana verificable). Ver supervision-normativas/.
 */
import type { Repositorio } from "../almacen/repositorio";
import type { Autenticacion } from "../auth/auth";
import type { AuditEvent, RecursoRSNA } from "../fhir/tipos";
import { ahora, nuevoId, ref } from "../fhir/utilidades";

export class Auditoria {
  constructor(private repo: Repositorio, private auth: Autenticacion) {}

  registrar(
    accion: AuditEvent["action"],
    descripcion: string,
    sobre: RecursoRSNA | undefined,
    proposito: string
  ): AuditEvent {
    const s = this.auth.sesion;
    const evento: AuditEvent = {
      resourceType: "AuditEvent",
      id: nuevoId("aud"),
      recorded: ahora(),
      action: accion,
      outcome: "0",
      agent: [{
        who: s ? { reference: `Practitioner/${s.practitionerId}`, display: s.nombre } : undefined,
        requestor: true,
        name: s ? `${s.nombre} (${s.rol})` : "sistema",
      }],
      entity: sobre ? [{ what: ref(sobre), description: descripcion }] : [{ description: descripcion }],
      purposeOfEvent: [{ text: proposito }],
    };
    return this.repo.guardar(evento);
  }

  /**
   * Cuando UNA sola acción del profesional crea VARIOS recursos con
   * `ORIGEN=ia` (HUECOS AUD-1/2/4): un `AuditEvent` por recurso, cada uno
   * enlazado por `entity.what` — nunca un único evento genérico con `sobre`
   * indefinido, que rompe la trazabilidad de qué recurso concreto nació de
   * qué acción.
   */
  auditarCreacionMultiple(
    recursos: { recurso: RecursoRSNA; descripcion: string }[],
    proposito: string
  ): AuditEvent[] {
    return recursos.map(({ recurso, descripcion }) => this.registrar("C", descripcion, recurso, proposito));
  }
}
