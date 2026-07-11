/**
 * NÚCLEO · Datos de semilla — pacientes y profesionales FICTICIOS para la demo.
 * Ningún dato real. Los perfiles siguen los arquetipos del Mapa Maestro
 * (PV-2 crónico DM2+HTA, PV-3 pluripatológico ICC/EPOC, agudo simple).
 */
import type { Repositorio } from "./repositorio";
import type {
  Patient, Practitioner, PractitionerRole, Condition, MedicationRequest,
  Observation, Encounter, Consent, Flag, Appointment, Task,
} from "../fhir/tipos";
import { ahora, ponerExt } from "../fhir/utilidades";
import { EXT } from "../fhir/tipos";

function haceDias(d: number): string {
  return new Date(Date.now() - d * 24 * 3600 * 1000).toISOString();
}

export function sembrar(repo: Repositorio): void {
  // ---------- Profesionales y roles ----------
  const medica: Practitioner = {
    resourceType: "Practitioner", id: "prof-medica",
    name: [{ text: "Dra. Laia Vendrell", family: "Vendrell", given: ["Laia"] }],
  };
  const enfermero: Practitioner = {
    resourceType: "Practitioner", id: "prof-enfermero",
    name: [{ text: "Enf. Marc Soler", family: "Soler", given: ["Marc"] }],
  };
  repo.guardar(medica);
  repo.guardar(enfermero);
  repo.guardar<PractitionerRole>({
    resourceType: "PractitionerRole", id: "rol-medica",
    practitioner: { reference: "Practitioner/prof-medica", display: "Dra. Laia Vendrell" },
    code: [{ text: "medico-familia" }],
  });
  repo.guardar<PractitionerRole>({
    resourceType: "PractitionerRole", id: "rol-enfermero",
    practitioner: { reference: "Practitioner/prof-enfermero", display: "Enf. Marc Soler" },
    code: [{ text: "enfermeria" }],
  });

  // ---------- Paciente 1: crónica en seguimiento (arquetipo PV-2: DM2 + HTA) ----------
  const p1: Patient = {
    resourceType: "Patient", id: "pac-1",
    identifier: [{ system: "https://rsna.example/cip", value: "COGA061158" }],
    name: [{ text: "Carme Oliveras Gassó", family: "Oliveras Gassó", given: ["Carme"] }],
    birthDate: "1958-06-11", gender: "female",
    telecom: [{ system: "phone", value: "600 000 001" }],
  };
  repo.guardar(p1);
  repo.guardar<Condition>({
    resourceType: "Condition", id: "cond-1a", subject: { reference: "Patient/pac-1" },
    clinicalStatus: { text: "active" },
    code: { coding: [{ system: "http://hl7.org/fhir/sid/icd-10", code: "E11.9" }], text: "Diabetes mellitus tipo 2" },
    onsetDateTime: "2016-03-01",
  });
  repo.guardar<Condition>({
    resourceType: "Condition", id: "cond-1b", subject: { reference: "Patient/pac-1" },
    clinicalStatus: { text: "active" },
    code: { coding: [{ system: "http://hl7.org/fhir/sid/icd-10", code: "I10" }], text: "Hipertensión esencial" },
    onsetDateTime: "2014-01-01",
  });
  repo.guardar<MedicationRequest>({
    resourceType: "MedicationRequest", id: "med-1a", status: "active",
    subject: { reference: "Patient/pac-1" },
    medicationCodeableConcept: { text: "Metformina 850 mg" },
    dosageInstruction: [{ text: "1 comprimido cada 12 h" }],
    authoredOn: "2016-03-01", // +2 años → dispara la regla de revisión de larga duración
  });
  repo.guardar<MedicationRequest>({
    resourceType: "MedicationRequest", id: "med-1b", status: "active",
    subject: { reference: "Patient/pac-1" },
    medicationCodeableConcept: { text: "Enalapril 20 mg" },
    dosageInstruction: [{ text: "1 comprimido al día" }],
    authoredOn: "2019-05-10",
  });
  repo.guardar<Flag>({
    resourceType: "Flag", id: "flag-1", status: "active",
    subject: { reference: "Patient/pac-1" },
    code: { text: "Alergia a penicilina" },
  });
  // Consentimientos ya recogidos (grabación de consulta y comunicación de resultados).
  repo.guardar<Consent>({
    resourceType: "Consent", id: "cons-1a", status: "active",
    scope: { text: "patient-privacy" }, category: [{ text: "grabacion-consulta" }],
    patient: { reference: "Patient/pac-1" }, dateTime: haceDias(90), provision: { type: "permit" },
  });
  repo.guardar<Consent>({
    resourceType: "Consent", id: "cons-1b", status: "active",
    scope: { text: "patient-privacy" }, category: [{ text: "comunicacion-resultados" }],
    patient: { reference: "Patient/pac-1" }, dateTime: haceDias(90), provision: { type: "permit" },
  });
  // Observaciones RPM recientes (canal wearable/manual) — glucemia con tendencia alta.
  const glucemias = [138, 145, 152, 161, 178];
  glucemias.forEach((v, i) => {
    const o: Observation = {
      resourceType: "Observation", id: `obs-1-glu-${i}`, status: "final",
      code: { coding: [{ system: "http://loinc.org", code: "2339-0" }], text: "Glucemia capilar" },
      subject: { reference: "Patient/pac-1" },
      effectiveDateTime: haceDias(8 - i * 2),
      valueQuantity: { value: v, unit: "mg/dL" },
    };
    ponerExt(o, EXT.CANAL, i % 2 === 0 ? "wearable" : "manual");
    repo.guardar(o);
  });
  repo.guardar<Encounter>({
    resourceType: "Encounter", id: "enc-1", status: "finished",
    class: { code: "AMB", display: "Presencial" },
    subject: { reference: "Patient/pac-1" },
    participant: [{ individual: { reference: "Practitioner/prof-medica" } }],
    period: { start: haceDias(45), end: haceDias(45) },
    reasonCode: [{ text: "Control DM2: HbA1c 7,9%. Se refuerza dieta. Próximo control con analítica." }],
  });

  // ---------- Paciente 2: pluripatológico complejo (arquetipo PV-3: ICC + EPOC) ----------
  const p2: Patient = {
    resourceType: "Patient", id: "pac-2",
    identifier: [{ system: "https://rsna.example/cip", value: "PUJO040347" }],
    name: [{ text: "Antoni Pujol Serra", family: "Pujol Serra", given: ["Antoni"] }],
    birthDate: "1947-04-03", gender: "male",
    telecom: [{ system: "phone", value: "600 000 002" }],
  };
  repo.guardar(p2);
  repo.guardar<Condition>({
    resourceType: "Condition", id: "cond-2a", subject: { reference: "Patient/pac-2" },
    clinicalStatus: { text: "active" },
    code: { coding: [{ system: "http://hl7.org/fhir/sid/icd-10", code: "I50.9" }], text: "Insuficiencia cardíaca congestiva" },
  });
  repo.guardar<Condition>({
    resourceType: "Condition", id: "cond-2b", subject: { reference: "Patient/pac-2" },
    clinicalStatus: { text: "active" },
    code: { coding: [{ system: "http://hl7.org/fhir/sid/icd-10", code: "J44.9" }], text: "EPOC" },
  });
  repo.guardar<MedicationRequest>({
    resourceType: "MedicationRequest", id: "med-2a", status: "active",
    subject: { reference: "Patient/pac-2" },
    medicationCodeableConcept: { text: "Furosemida 40 mg" },
    dosageInstruction: [{ text: "1 comprimido por la mañana" }],
    authoredOn: "2022-11-02",
  });
  repo.guardar<MedicationRequest>({
    resourceType: "MedicationRequest", id: "med-2b", status: "active",
    subject: { reference: "Patient/pac-2" },
    medicationCodeableConcept: { text: "Acenocumarol 4 mg" }, // anticoagulante → regla de interacción con AINE
    dosageInstruction: [{ text: "Según pauta de hematología" }],
    authoredOn: "2021-06-15",
  });
  repo.guardar<Consent>({
    resourceType: "Consent", id: "cons-2a", status: "active",
    scope: { text: "patient-privacy" }, category: [{ text: "grabacion-consulta" }],
    patient: { reference: "Patient/pac-2" }, dateTime: haceDias(120), provision: { type: "permit" },
  });
  // OJO: el paciente 2 NO tiene consentimiento de comunicación de resultados →
  // la demo enseña que el circuito se bloquea sin consentimiento.
  // Peso diario (RPM ICC): subida de 2,3 kg en 72 h → debe disparar alerta.
  const pesos = [78.1, 78.2, 78.4, 79.3, 80.4];
  pesos.forEach((v, i) => {
    const o: Observation = {
      resourceType: "Observation", id: `obs-2-peso-${i}`, status: "final",
      code: { coding: [{ system: "http://loinc.org", code: "29463-7" }], text: "Peso corporal" },
      subject: { reference: "Patient/pac-2" },
      effectiveDateTime: haceDias(4 - i),
      valueQuantity: { value: v, unit: "kg" },
    };
    ponerExt(o, EXT.CANAL, "wearable");
    repo.guardar(o);
  });
  const spo2: Observation = {
    resourceType: "Observation", id: "obs-2-spo2", status: "final",
    code: { coding: [{ system: "http://loinc.org", code: "59408-5" }], text: "Saturación O₂" },
    subject: { reference: "Patient/pac-2" },
    effectiveDateTime: haceDias(0),
    valueQuantity: { value: 93, unit: "%" },
  };
  ponerExt(spo2, EXT.CANAL, "llamada-ia");
  repo.guardar(spo2);

  // ---------- Paciente 3: aguda simple (arquetipo PV-1) ----------
  const p3: Patient = {
    resourceType: "Patient", id: "pac-3",
    identifier: [{ system: "https://rsna.example/cip", value: "FEMA150991" }],
    name: [{ text: "Núria Ferrer Mas", family: "Ferrer Mas", given: ["Núria"] }],
    birthDate: "1991-09-15", gender: "female",
    telecom: [{ system: "phone", value: "600 000 003" }, { system: "email", value: "nuria.demo@example.org" }],
  };
  repo.guardar(p3);
  repo.guardar<Condition>({
    resourceType: "Condition", id: "cond-3a", subject: { reference: "Patient/pac-3" },
    clinicalStatus: { text: "active" },
    code: { coding: [{ system: "http://hl7.org/fhir/sid/icd-10", code: "M54.5" }], text: "Lumbalgia" },
    onsetDateTime: haceDias(20),
  });
  repo.guardar<Consent>({
    resourceType: "Consent", id: "cons-3a", status: "active",
    scope: { text: "patient-privacy" }, category: [{ text: "grabacion-consulta" }],
    patient: { reference: "Patient/pac-3" }, dateTime: haceDias(20), provision: { type: "permit" },
  });
  repo.guardar<Consent>({
    resourceType: "Consent", id: "cons-3b", status: "active",
    scope: { text: "patient-privacy" }, category: [{ text: "comunicacion-resultados" }],
    patient: { reference: "Patient/pac-3" }, dateTime: haceDias(20), provision: { type: "permit" },
  });
  // Analítica reciente NORMAL → candidata a comunicación automática de resultado normal.
  repo.guardar<Observation>({
    resourceType: "Observation", id: "obs-3-analitica", status: "final",
    code: { text: "Analítica básica (hemograma + bioquímica)" },
    subject: { reference: "Patient/pac-3" },
    effectiveDateTime: haceDias(1),
    note: [{ text: "Todos los parámetros dentro de rango de referencia.", time: haceDias(1) }],
  });

  // ---------- Administración (Ext. 3 · tramitación de derivaciones) ----------
  repo.guardar<Practitioner>({ resourceType: "Practitioner", id: "prof-admin", name: [{ text: "Adm. Sofía Peña" }] });
  repo.guardar<PractitionerRole>({
    resourceType: "PractitionerRole", id: "rol-admin",
    practitioner: { reference: "Practitioner/prof-admin", display: "Adm. Sofía Peña" },
    code: [{ text: "administracion" }],
  });

  // ---------- Profesionales de otros roles (mejora 2g: colores del historial) ----------
  const otros: { id: string; nombre: string; rol: string }[] = [
    { id: "prof-tsocial", nombre: "TS Rosa Camps", rol: "trabajo-social" },
    { id: "prof-trauma", nombre: "Dr. Julen Etxeberria", rol: "traumatologia" },
    { id: "prof-gine", nombre: "Dra. Marta Ríos", rol: "ginecologia" },
  ];
  for (const o of otros) {
    repo.guardar<Practitioner>({ resourceType: "Practitioner", id: o.id, name: [{ text: o.nombre }] });
    repo.guardar<PractitionerRole>({
      resourceType: "PractitionerRole", id: `rol-${o.id}`,
      practitioner: { reference: `Practitioner/${o.id}`, display: o.nombre },
      code: [{ text: o.rol }],
    });
  }
  // Entradas históricas de distintos roles en la HC de Carme (pac-1).
  repo.guardar<Encounter>({
    resourceType: "Encounter", id: "enc-1-enf", status: "finished",
    class: { code: "AMB", display: "Presencial" },
    subject: { reference: "Patient/pac-1" },
    participant: [{ individual: { reference: "Practitioner/prof-enfermero", display: "Enf. Marc Soler" } }],
    period: { start: haceDias(30), end: haceDias(30) },
    reasonCode: [{ text: "Consulta de enfermería: educación diabetológica, revisión de pies sin lesiones, refuerzo de dieta y autocontroles." }],
  });
  repo.guardar<Encounter>({
    resourceType: "Encounter", id: "enc-1-ts", status: "finished",
    class: { code: "AMB", display: "Presencial" },
    subject: { reference: "Patient/pac-1" },
    participant: [{ individual: { reference: "Practitioner/prof-tsocial", display: "TS Rosa Camps" } }],
    period: { start: haceDias(60), end: haceDias(60) },
    reasonCode: [{ text: "Valoración social: vive sola, red de apoyo limitada. Se tramita servicio de ayuda a domicilio 2 días/semana." }],
  });
  repo.guardar<Encounter>({
    resourceType: "Encounter", id: "enc-1-gine", status: "finished",
    class: { code: "AMB", display: "Presencial" },
    subject: { reference: "Patient/pac-1" },
    participant: [{ individual: { reference: "Practitioner/prof-gine", display: "Dra. Marta Ríos" } }],
    period: { start: haceDias(200), end: haceDias(200) },
    reasonCode: [{ text: "Revisión ginecológica programada: citología dentro de la normalidad. Próximo control según protocolo." }],
  });
  repo.guardar<Encounter>({
    resourceType: "Encounter", id: "enc-1-trauma", status: "finished",
    class: { code: "AMB", display: "Presencial" },
    subject: { reference: "Patient/pac-3" },
    participant: [{ individual: { reference: "Practitioner/prof-trauma", display: "Dr. Julen Etxeberria" } }],
    period: { start: haceDias(6), end: haceDias(6) },
    reasonCode: [{ text: "Consulta de traumatología: lumbalgia mecánica sin signos de alarma. Pauta de ejercicio y control en AP." }],
  });

  // ---------- Agenda de HOY (mejora 2h: vista Inicio) ----------
  function hoyALas(h: number, m = 0): string {
    const d = new Date();
    d.setHours(h, m, 0, 0);
    return d.toISOString();
  }
  const agenda: { id: string; pac: string; nombre: string; hora: [number, number]; tipo: string; quien: string }[] = [
    { id: "cita-hoy-1", pac: "pac-1", nombre: "Carme Oliveras Gassó", hora: [9, 0], tipo: "presencial", quien: "prof-medica" },
    { id: "cita-hoy-2", pac: "pac-2", nombre: "Antoni Pujol Serra", hora: [9, 20], tipo: "llamada", quien: "prof-medica" },
    { id: "cita-hoy-3", pac: "pac-3", nombre: "Núria Ferrer Mas", hora: [10, 0], tipo: "trámite — informe", quien: "prof-medica" },
    { id: "cita-hoy-4", pac: "pac-1", nombre: "Carme Oliveras Gassó", hora: [11, 30], tipo: "consulta de HC de enfermería", quien: "prof-medica" },
    { id: "cita-hoy-5", pac: "pac-2", nombre: "Antoni Pujol Serra", hora: [12, 0], tipo: "interconsulta", quien: "prof-medica" },
    { id: "cita-hoy-6", pac: "pac-1", nombre: "Carme Oliveras Gassó", hora: [8, 30], tipo: "presencial", quien: "prof-enfermero" },
    { id: "cita-hoy-7", pac: "pac-2", nombre: "Antoni Pujol Serra", hora: [10, 30], tipo: "llamada", quien: "prof-enfermero" },
  ];
  for (const c of agenda) {
    repo.guardar<Appointment>({
      resourceType: "Appointment", id: c.id, status: "booked",
      description: c.tipo,
      start: hoyALas(c.hora[0], c.hora[1]),
      serviceType: [{ text: c.tipo }],
      participant: [
        { actor: { reference: `Patient/${c.pac}`, display: c.nombre }, status: "accepted" },
        { actor: { reference: `Practitioner/${c.quien}` }, status: "accepted" },
      ],
    });
  }

  // ---------- Una derivación ya firmada, en tramitación (Ext. 3 · demo del ciclo AP-13) ----------
  repo.guardar({
    resourceType: "ServiceRequest", id: "der-demo-1", status: "active", intent: "order",
    priority: "asap",
    category: [{ text: "derivacion" }],
    code: { text: "Cardiología" },
    subject: { reference: "Patient/pac-2", display: "Antoni Pujol Serra" },
    requester: { reference: "Practitioner/prof-medica", display: "Dra. Laia Vendrell" },
    reasonCode: [{ text: "ICC con ganancia ponderal reciente pese a tratamiento; valorar optimización" }],
    authoredOn: haceDias(10),
    note: [{ text: "Firmada como P2 · Preferente.", time: haceDias(10) }],
  } as any);
  repo.guardar({
    resourceType: "Task", id: "seg-demo-1", status: "in-progress", intent: "order",
    priority: "asap",
    code: { text: "seguimiento-derivacion" },
    businessStatus: { text: "enviada al hospital" },
    description: "Seguimiento de la derivación de Antoni Pujol Serra a Cardiología",
    for: { reference: "Patient/pac-2", display: "Antoni Pujol Serra" },
    requester: { reference: "Practitioner/prof-medica", display: "Dra. Laia Vendrell" },
    owner: { display: "administracion" },
    focus: { reference: "ServiceRequest/der-demo-1" },
    authoredOn: haceDias(10),
  } as any);

  // ---------- Tareas personales del día (mejora 2h: bloques Importantes / A tener en cuenta) ----------
  const tareas: { id: string; quien: string; nombre: string; texto: string; importante: boolean; dias: number }[] = [
    { id: "tp-1", quien: "prof-medica", nombre: "Dra. Laia Vendrell", texto: "Revisar analítica de control de Carme antes de la visita", importante: true, dias: 0 },
    { id: "tp-2", quien: "prof-medica", nombre: "Dra. Laia Vendrell", texto: "Firmar partes de confirmación de IT pendientes", importante: true, dias: 1 },
    { id: "tp-3", quien: "prof-medica", nombre: "Dra. Laia Vendrell", texto: "Preparar sesión clínica del jueves (casos de IC)", importante: false, dias: 4 },
    { id: "tp-4", quien: "prof-medica", nombre: "Dra. Laia Vendrell", texto: "Responder interconsulta no urgente de dermatología", importante: false, dias: 7 },
    { id: "tp-5", quien: "prof-enfermero", nombre: "Enf. Marc Soler", texto: "Llamar a Antoni por la subida de peso (alerta RPM)", importante: true, dias: 0 },
    { id: "tp-6", quien: "prof-enfermero", nombre: "Enf. Marc Soler", texto: "Reponer material de curas de la sala 2", importante: false, dias: 2 },
  ];
  for (const t of tareas) {
    const limite = new Date();
    limite.setDate(limite.getDate() + t.dias);
    limite.setHours(23, 59, 59, 0);
    repo.guardar<Task>({
      resourceType: "Task", id: t.id, status: "requested", intent: "order",
      priority: t.importante ? "urgent" : "routine",
      code: { text: "tarea-personal" },
      description: t.texto,
      owner: { reference: `Practitioner/${t.quien}`, display: t.nombre },
      authoredOn: ahora(),
      restriction: { period: { end: limite.toISOString() } },
    });
  }
}
