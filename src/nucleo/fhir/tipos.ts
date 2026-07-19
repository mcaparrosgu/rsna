/**
 * NÚCLEO · Modelo de datos — subconjunto tipado de HL7 FHIR R4.
 *
 * Regla del proyecto: los NOMBRES DE CAMPO son los del estándar FHIR (en inglés,
 * no se traducen: son el contrato de interoperabilidad). Los comentarios y el
 * resto del código, en español.
 *
 * Convención RSNA (regla de oro): todo lo generado por IA nace en estado
 * borrador ('draft' | 'preliminary' | 'requested') y lleva la extensión
 * rsna-origen = 'ia'. Solo la firma de un humano lo pasa a definitivo.
 */

// ---------- Tipos primitivos y compartidos de FHIR ----------

export interface Coding {
  system?: string; // URI del vocabulario (p. ej. http://hl7.org/fhir/sid/icd-10)
  code?: string;
  display?: string;
}

export interface CodeableConcept {
  coding?: Coding[];
  text?: string;
}

export interface Reference {
  reference?: string; // "Patient/p1"
  display?: string;
}

export interface HumanName {
  family?: string;
  given?: string[];
  text?: string;
}

export interface Quantity {
  value?: number;
  unit?: string; // "kg", "mmHg", "mg/dL", "lpm", "%"
}

export interface Period {
  start?: string; // fechas ISO-8601
  end?: string;
}

export interface Annotation {
  authorReference?: Reference;
  time?: string;
  text: string;
}

/** Extensión FHIR estándar: pares url/valor para datos fuera del estándar. */
export interface Extension {
  url: string;
  valueString?: string;
  valueBoolean?: boolean;
  valueDateTime?: string;
}

/** URLs de extensión propias de RSNA (namespace propio, como exige FHIR). */
export const EXT = {
  ORIGEN: "https://rsna.example/fhir/ext/origen", // 'ia' | 'humano'
  DECISION_HUMANA: "https://rsna.example/fhir/ext/decision-humana", // 'aceptada' | 'editada' | 'rechazada'
  CANAL: "https://rsna.example/fhir/ext/canal", // 'wearable' | 'llamada-ia' | 'manual' | 'email' | 'whatsapp' | 'llamada'
  VERIFICACION_IDENTIDAD: "https://rsna.example/fhir/ext/verificacion-identidad", // 'dni-verificado' | 'pendiente'
  // Tipo de ingreso hospitalario: 'urgente' (vía urgencias) | 'programado'.
  // Es el componente A del índice LACE (GAPS G-20, B-05-3); en FHIR completo
  // viaja en Encounter.hospitalization.admitSource — aquí, extensión propia
  // sobre el subconjunto tipado (D-2).
  TIPO_INGRESO: "https://rsna.example/fhir/ext/tipo-ingreso",
  // Respuesta del profesional a un aviso CDSS (terminología de los CPOE reales, GAPS G-13):
  // 'mantener' (override: el aviso reaparece en la próxima consulta) | 'retirada' | 'cronico' (suprimir aviso).
  RESPUESTA_CDSS: "https://rsna.example/fhir/ext/respuesta-cdss",
  CLAVE_REGLA: "https://rsna.example/fhir/ext/clave-regla", // identifica de forma estable la regla CDSS que generó el aviso
  // Idempotencia diaria del AuditEvent de bloqueo por consentimiento (GAPS
  // G-27): valor = el `CandidatoComunicacion.id` que se bloqueó. La fecha NO
  // viaja en el valor (evita depender de un formato de fecha canónico); se
  // comprueba comparando `AuditEvent.recorded` con "hoy" (mismo criterio de
  // día natural que D-19 ya usa para "reaparece al día siguiente").
  CLAVE_BLOQUEO_COMUNICACION: "https://rsna.example/fhir/ext/clave-bloqueo-comunicacion",
} as const;

/** Valor de EXT.DECISION_HUMANA (D-16). Tipado aparte (D-38) para que el AuditEvent
 * de la firma pueda llevar el mismo valor que el recurso clínico, sin repetir el
 * literal de cadena en cada punto de llamada. */
export type DecisionHumana = "aceptada" | "editada" | "rechazada";

/**
 * Discriminador tipado de `Task.code.text` (INFORME_CALIDAD.md §1.2.a): antes,
 * cada productor escribía la cadena a mano y cada bandeja filtraba por lista de
 * EXCLUSIÓN ("todo menos X, Y, Z"), así que un código nuevo se colaba en
 * bandejas ajenas por defecto. Con esta constante, cada bandeja declara los
 * códigos que le pertenecen (INCLUSIÓN), igual que ya hacían
 * `enfermeria/PanelTareas.tsx` (owner) y `nucleo/ui/PanelInicio.tsx` (owner).
 * NOTA: "aviso-cdss" NO está aquí porque es código de `DetectedIssue`, no de
 * `Task` (discriminador de otro recurso, aunque comparta la idea).
 */
export const CODIGOS_TAREA = {
  ALERTA_RPM: "alerta-rpm",
  ALERTA_NEWS2: "alerta-news2",
  RELEVO_TURNO: "relevo-turno",
  SEGUIMIENTO_DERIVACION: "seguimiento-derivacion",
  TAREA_PERSONAL: "tarea-personal",
  INFORME_ALTA: "informe-alta",
  INTERCONSULTA: "interconsulta",
  // Petición genérica del scribe a otro rol (medico-familia/PanelConsulta.tsx,
  // función proponerAccion): antes se creaba sin código; sin código no hay
  // forma declarativa de saber a qué bandeja pertenece.
  PETICION_ROL: "peticion-a-rol",
} as const;

// ---------- Base de todo recurso ----------

export interface Resource {
  resourceType: string;
  id: string;
  meta?: { lastUpdated?: string };
  extension?: Extension[];
}

// ---------- Personas y roles ----------

export interface Patient extends Resource {
  resourceType: "Patient";
  identifier?: { system?: string; value?: string }[]; // CIP / DNI
  name?: HumanName[];
  birthDate?: string;
  gender?: "male" | "female" | "other" | "unknown";
  telecom?: { system: "phone" | "email"; value: string }[];
}

export interface Practitioner extends Resource {
  resourceType: "Practitioner";
  name?: HumanName[];
}

/** El rol es la pieza que decide qué extensiones se cargan. */
export type RolRSNA =
  | "medico-familia"
  | "enfermeria"
  | "enfermeria-hospitalaria"
  | "medicina-interna"
  | "especialista" // Ext. 6 (H-6/B-06): la especialidad concreta viaja en PractitionerRole.code (campo estándar), no en el rol
  | "administracion"
  | "paciente" // preparado, sin extensión en esta fase
  | "calidad"; // D-39 (Ítem 5): calidad/dirección, scope mínimo — solo lectura de AuditEvent, sin recursos clínicos

export interface PractitionerRole extends Resource {
  resourceType: "PractitionerRole";
  practitioner: Reference;
  code?: CodeableConcept[]; // aquí viaja el RolRSNA
}

// ---------- Actividad clínica ----------

export interface Encounter extends Resource {
  resourceType: "Encounter";
  status: "planned" | "in-progress" | "finished" | "cancelled";
  class?: Coding; // AMB (presencial) | VR (tele) | HH (domicilio) | IMP (ingreso hospitalario)
  subject: Reference; // paciente
  participant?: { individual: Reference }[];
  period?: Period;
  reasonCode?: CodeableConcept[];
  /** Dónde ocurre/ocurrió: en hospitalización, la cama (Location) — campo estándar FHIR. */
  location?: { location: Reference }[];
}

/** Ubicación física: planta, habitación, cama (subconjunto del recurso FHIR Location). */
export interface Location extends Resource {
  resourceType: "Location";
  status?: "active" | "inactive";
  name?: string; // "Cama 301-A"
  physicalType?: CodeableConcept; // 'bd' (bed) | 'wa' (ward) — vocabulario FHIR location-physical-type
  partOf?: Reference; // la cama es parte de la planta
}

export interface Observation extends Resource {
  resourceType: "Observation";
  status: "preliminary" | "final" | "amended" | "cancelled";
  code: CodeableConcept; // qué se mide (LOINC cuando existe)
  subject: Reference;
  effectiveDateTime?: string;
  valueQuantity?: Quantity;
  component?: { code: CodeableConcept; valueQuantity?: Quantity }[]; // p. ej. TA sistólica+diastólica
  note?: Annotation[];
}

export interface Condition extends Resource {
  resourceType: "Condition";
  clinicalStatus?: CodeableConcept; // active | resolved
  code: CodeableConcept; // CIE-10
  subject: Reference;
  onsetDateTime?: string;
}

export interface MedicationRequest extends Resource {
  resourceType: "MedicationRequest";
  status: "active" | "stopped" | "draft" | "completed";
  medicationCodeableConcept: CodeableConcept;
  subject: Reference;
  authoredOn?: string; // clave para la regla "tratamiento de +2 años"
  dosageInstruction?: { text: string }[];
  requester?: Reference;
}

/** La derivación (volante estructurado). priority: en la práctica solo usa
 *  "routine"/"urgent"/"asap" (ordinaria/preferente/urgente — D-9, GAPS G-3);
 *  "stat" sigue en el tipo porque lo comparte Task (NEWS2, PanelPlanta.tsx),
 *  pero priorizarDerivacion() nunca lo devuelve — no aplica a derivación diferida. */
export interface ServiceRequest extends Resource {
  resourceType: "ServiceRequest";
  status: "draft" | "active" | "on-hold" | "completed" | "revoked";
  intent: "proposal" | "order"; // proposal = borrador IA; order = firmado por el médico
  priority?: "routine" | "urgent" | "asap" | "stat";
  category?: CodeableConcept[]; // 'derivacion' (por defecto) | 'peticion-prueba' — campo estándar FHIR
  code?: CodeableConcept; // especialidad destino
  subject: Reference;
  requester?: Reference;
  reasonCode?: CodeableConcept[];
  supportingInfo?: Reference[];
  authoredOn?: string;
  note?: Annotation[];
}

export interface Appointment extends Resource {
  resourceType: "Appointment";
  status: "proposed" | "booked" | "cancelled" | "fulfilled";
  description?: string;
  start?: string;
  end?: string;
  participant: { actor: Reference; status: "accepted" | "needs-action" }[];
  serviceType?: CodeableConcept[]; // enfermería, seguimiento, control...
}

/** Tarea trazable: enrutar peticiones a otros roles, y también la alerta RPM pendiente de validar. */
export interface Task extends Resource {
  resourceType: "Task";
  status: "requested" | "accepted" | "in-progress" | "completed" | "rejected";
  intent: "order" | "proposal";
  priority?: "routine" | "urgent" | "asap" | "stat";
  code?: CodeableConcept;
  /** Estado "de negocio" (campo estándar FHIR): fase de tramitación legible, p. ej. la fase de una derivación. */
  businessStatus?: CodeableConcept;
  /** Restricción temporal (estándar FHIR): usamos period.end como FECHA LÍMITE de la tarea. */
  restriction?: { period?: Period };
  description?: string;
  for?: Reference; // paciente afectado
  requester?: Reference;
  owner?: Reference; // a quién se enruta (rol o profesional)
  focus?: Reference; // recurso sobre el que trata (p. ej. la Observation que disparó la alerta)
  authoredOn?: string;
  note?: Annotation[];
}

/** Documento generado (nota de consulta, informe, justificante). */
export interface DocumentReference extends Resource {
  resourceType: "DocumentReference";
  status: "current" | "superseded";
  docStatus?: "preliminary" | "final" | "amended"; // preliminary = borrador IA sin firmar
  type?: CodeableConcept;
  subject?: Reference;
  date?: string;
  author?: Reference[];
  description?: string;
  content: { attachment: { contentType: string; data?: string; title?: string } }[];
}

/** Problema detectado por la IA: interacción, valor fuera de rango… Siempre sugerencia. */
export interface DetectedIssue extends Resource {
  resourceType: "DetectedIssue";
  status: "preliminary" | "final" | "mitigated";
  code?: CodeableConcept;
  severity?: "high" | "moderate" | "low";
  patient?: Reference;
  identifiedDateTime?: string;
  detail?: string;
  implicated?: Reference[]; // recursos implicados (medicaciones, observaciones)
  mitigation?: { action: CodeableConcept; date?: string; author?: Reference }[];
}

/** Comunicación al paciente (resultado normal por el canal consentido). */
export interface Communication extends Resource {
  resourceType: "Communication";
  status: "preparation" | "in-progress" | "completed" | "not-done";
  subject: Reference;
  sent?: string;
  recipient?: Reference[];
  sender?: Reference;
  payload?: { contentString: string }[];
  medium?: CodeableConcept[]; // canal
  note?: Annotation[];
}

/** Consentimiento: grabación de consulta, canal de comunicación de resultados… */
export interface Consent extends Resource {
  resourceType: "Consent";
  status: "active" | "inactive" | "rejected";
  scope: CodeableConcept;
  category: CodeableConcept[]; // 'grabacion-consulta' | 'comunicacion-resultados'
  patient: Reference;
  dateTime?: string;
  provision?: { type: "permit" | "deny" };
}

/** Aviso persistente en cabecera del paciente (alergias, accesibilidad — PARTE VI). */
export interface Flag extends Resource {
  resourceType: "Flag";
  status: "active" | "inactive";
  code: CodeableConcept;
  subject: Reference;
}

/** Auditoría: quién hizo qué, cuándo, sobre qué. Exigido por § NORMATIVA y AI Act art. 12. */
export interface AuditEvent extends Resource {
  resourceType: "AuditEvent";
  recorded: string;
  action?: "C" | "R" | "U" | "D" | "E"; // create/read/update/delete/execute
  outcome?: "0" | "4" | "8"; // éxito / fallo menor / fallo grave
  agent: { who?: Reference; requestor: boolean; name?: string }[];
  entity?: { what?: Reference; description?: string }[];
  purposeOfEvent?: CodeableConcept[];
}

// ---------- Unión de todos los recursos que el repositorio sabe guardar ----------

export type RecursoRSNA =
  | Patient
  | Practitioner
  | PractitionerRole
  | Encounter
  | Observation
  | Condition
  | MedicationRequest
  | ServiceRequest
  | Appointment
  | Task
  | DocumentReference
  | DetectedIssue
  | Communication
  | Consent
  | Flag
  | Location
  | AuditEvent;

export type TipoRecurso = RecursoRSNA["resourceType"];
