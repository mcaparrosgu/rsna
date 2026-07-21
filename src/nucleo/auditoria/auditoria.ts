/**
 * NÚCLEO · Auditoría — cada acción relevante queda registrada como AuditEvent FHIR.
 * Exigido por § NORMATIVA del Mapa Maestro y por el AI Act (art. 12, registro;
 * art. 14, supervisión humana verificable). Ver supervision-normativas/.
 */
import type { Repositorio } from "../almacen/repositorio";
import type { Autenticacion } from "../auth/auth";
import type { AuditEvent, DecisionHumana, RecursoRSNA } from "../fhir/tipos";
import { EXT } from "../fhir/tipos";
import { ahora, nuevoId, ponerExt, ref } from "../fhir/utilidades";

export class Auditoria {
  constructor(private repo: Repositorio, private auth: Autenticacion) {}

  /**
   * `decisionHumana` (D-38, opcional): cuando el `registrar` corresponde a
   * una firma que acepta/edita/rechaza una propuesta de IA, el MISMO valor
   * que ya se escribe en `EXT.DECISION_HUMANA` del recurso clínico (D-16) se
   * repite también sobre este AuditEvent. Así el panel de indicadores
   * (Ítem 5) puede calcular la tasa de decisión humana leyendo SOLO
   * AuditEvent, sin necesitar scope sobre el recurso clínico (D-39). Parámetro
   * opcional a propósito: no toca ninguna llamada existente que no decida
   * nada (creación de un borrador, descarte sin alternativa, etc.), y NO
   * tiene efecto retroactivo — solo se escribe en eventos nuevos.
   */
  registrar(
    accion: AuditEvent["action"],
    descripcion: string,
    sobre: RecursoRSNA | undefined,
    proposito: string,
    decisionHumana?: DecisionHumana,
    // `outcome` (G-27, opcional, por defecto "0" = éxito): un bloqueo por falta
    // de consentimiento no es un éxito de la acción que se pedía (comunicar),
    // así que ese evento se registra con "4" (fallo menor: la guarda actuó
    // como debía, no es un fallo del sistema) para poder distinguirlo por
    // `outcome` de las comunicaciones sí enviadas, sin inventar un propósito
    // nuevo (mismo `purposeOfEvent`).
    outcome: AuditEvent["outcome"] = "0"
  ): AuditEvent {
    const s = this.auth.sesion;
    const evento: AuditEvent = {
      resourceType: "AuditEvent",
      id: nuevoId("aud"),
      recorded: ahora(),
      action: accion,
      outcome,
      agent: [{
        who: s ? { reference: `Practitioner/${s.practitionerId}`, display: s.nombre } : undefined,
        requestor: true,
        name: s ? `${s.nombre} (${s.rol})` : "sistema",
      }],
      entity: sobre ? [{ what: ref(sobre), description: descripcion }] : [{ description: descripcion }],
      purposeOfEvent: [{ text: proposito }],
    };
    if (decisionHumana) ponerExt(evento, EXT.DECISION_HUMANA, decisionHumana);
    return this.repo.guardar(evento);
  }

  /**
   * Cuando UNA sola acción del profesional crea VARIOS recursos con
   * `ORIGEN=ia` (HUECOS AUD-1/2/4): un `AuditEvent` por recurso, cada uno
   * enlazado por `entity.what` — nunca un único evento genérico con `sobre`
   * indefinido, que rompe la trazabilidad de qué recurso concreto nació de
   * qué acción. `decisionHumana` (D-38) es por-recurso: en una interconsulta,
   * por ejemplo, solo el ServiceRequest lleva la decisión sobre la prioridad
   * sugerida, no el Task que lo acompaña.
   */
  auditarCreacionMultiple(
    recursos: { recurso: RecursoRSNA; descripcion: string; decisionHumana?: DecisionHumana }[],
    proposito: string
  ): AuditEvent[] {
    return recursos.map(({ recurso, descripcion, decisionHumana }) =>
      this.registrar("C", descripcion, recurso, proposito, decisionHumana)
    );
  }
}
