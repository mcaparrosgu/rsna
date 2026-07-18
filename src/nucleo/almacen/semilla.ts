/**
 * NÚCLEO · Datos de semilla — pacientes y profesionales FICTICIOS para la demo.
 * Ningún dato real. Los perfiles siguen los arquetipos del Mapa Maestro
 * (PV-2 crónico DM2+HTA, PV-3 pluripatológico ICC/EPOC, agudo simple).
 */
import type { Repositorio } from "./repositorio";
import type {
  Patient, Practitioner, PractitionerRole, Condition, MedicationRequest,
  Observation, Encounter, Consent, Flag, Appointment, Task, ServiceRequest,
} from "../fhir/tipos";
import { ahora, ponerExt } from "../fhir/utilidades";
import { CODIGOS_TAREA, EXT } from "../fhir/tipos";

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
    // Ext. 6 (H-6): cardióloga de demo. Su ESPECIALIDAD viaja en PractitionerRole.code
    // (campo estándar), igual que la del Dr. Etxeberria (traumatologia) — el rol de
    // login de ambos es "especialista" (auth.ts, PIN 6666/7777).
    { id: "prof-cardio", nombre: "Dra. Nuria Ferrer", rol: "cardiologia" },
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
    code: { text: CODIGOS_TAREA.SEGUIMIENTO_DERIVACION },
    businessStatus: { text: "enviada al hospital" },
    description: "Seguimiento de la derivación de Antoni Pujol Serra a Cardiología",
    for: { reference: "Patient/pac-2", display: "Antoni Pujol Serra" },
    requester: { reference: "Practitioner/prof-medica", display: "Dra. Laia Vendrell" },
    owner: { display: "administracion" },
    focus: { reference: "ServiceRequest/der-demo-1" },
    authoredOn: haceDias(10),
  } as any);

  // ---------- PLANTA HOSPITALARIA (Ext. 4 · H-3 / B-03) ----------
  repo.guardar<Practitioner>({ resourceType: "Practitioner", id: "prof-enfhosp", name: [{ text: "Enf. Aina Bosch" }] });
  repo.guardar<PractitionerRole>({
    resourceType: "PractitionerRole", id: "rol-enfhosp",
    practitioner: { reference: "Practitioner/prof-enfhosp", display: "Enf. Aina Bosch" },
    code: [{ text: "enfermeria-hospitalaria" }],
  });
  // Internista de la planta (Ext. 5 · H-5 / B-05).
  repo.guardar<Practitioner>({ resourceType: "Practitioner", id: "prof-internista", name: [{ text: "Dr. Andreu Molins" }] });
  repo.guardar<PractitionerRole>({
    resourceType: "PractitionerRole", id: "rol-internista",
    practitioner: { reference: "Practitioner/prof-internista", display: "Dr. Andreu Molins" },
    code: [{ text: "medicina-interna" }],
  });
  // Planta y camas (FHIR Location: 'wa' = ward, 'bd' = bed).
  repo.guardar({ resourceType: "Location", id: "planta-3", status: "active", name: "Planta 3 · Medicina Interna", physicalType: { text: "wa" } } as any);
  for (const cama of ["301-A", "301-B", "302-A", "303-A"]) {
    repo.guardar({
      resourceType: "Location", id: `cama-${cama}`, status: "active", name: `Cama ${cama}`,
      physicalType: { text: "bd" }, partOf: { reference: "Location/planta-3" },
    } as any);
  }
  // Tres pacientes ingresados (ficticios). Constantes de partida: Montserrat y
  // Josep en banda baja, Ramon en banda media (borde ámbar en el panel).
  function horasAtras(h: number): string { return new Date(Date.now() - h * 3600 * 1000).toISOString(); }
  const ingresados: {
    id: string; nombre: string; nacimiento: string; genero: "male" | "female"; cama: string;
    problema: { code: string; texto: string }; motivo: string;
    /** Ext. 5 (B-05): tipo de ingreso (componente A del LACE), comorbilidades
     *  añadidas, medicación activa del episodio y nº de visitas previas a
     *  urgencias en 6 meses (componente E del LACE). */
    tipoIngreso: "urgente" | "programado";
    otrosProblemas: { code: string; texto: string }[];
    medicacion: string[];
    urgenciasPrevias6m: number;
    constantes: { fr: number; spo2: number; temp: number; tas: number; tad: number; fc: number; acvpu: string };
  }[] = [
    {
      id: "pac-h1", nombre: "Josep Vila Roca", nacimiento: "1952-02-19", genero: "male", cama: "302-A",
      problema: { code: "J44.1", texto: "EPOC con exacerbación aguda" },
      motivo: "Ingreso por agudización de EPOC, en tratamiento broncodilatador y corticoide",
      tipoIngreso: "urgente",
      otrosProblemas: [{ code: "I50.9", texto: "Insuficiencia cardíaca crónica" }, { code: "E11.9", texto: "Diabetes mellitus tipo 2" }],
      medicacion: ["Salbutamol inhalado 100 µg a demanda", "Prednisona 30 mg/24 h (pauta descendente)", "Furosemida 40 mg/24 h", "Metformina 850 mg/12 h"],
      urgenciasPrevias6m: 2,
      constantes: { fr: 18, spo2: 95, temp: 36.8, tas: 128, tad: 78, fc: 88, acvpu: "A" },
    },
    {
      id: "pac-h2", nombre: "Montserrat Grau Pla", nacimiento: "1946-08-30", genero: "female", cama: "301-A",
      problema: { code: "S72.0", texto: "Fractura de cadera intervenida (postoperatorio)" },
      motivo: "Postoperatorio de prótesis de cadera, día +2, inicio de sedestación",
      tipoIngreso: "programado",
      otrosProblemas: [],
      medicacion: ["Enoxaparina 40 mg/24 h sc", "Paracetamol 1 g/8 h"],
      urgenciasPrevias6m: 0,
      constantes: { fr: 16, spo2: 97, temp: 36.6, tas: 125, tad: 75, fc: 78, acvpu: "A" },
    },
    {
      id: "pac-h3", nombre: "Ramon Costa Bru", nacimiento: "1958-11-05", genero: "male", cama: "303-A",
      problema: { code: "J18.9", texto: "Neumonía adquirida en la comunidad" },
      motivo: "Neumonía en tratamiento antibiótico iv, día +1",
      tipoIngreso: "urgente",
      otrosProblemas: [{ code: "N18.3", texto: "Enfermedad renal crónica estadio 3" }],
      medicacion: ["Ceftriaxona 2 g/24 h iv", "Paracetamol 1 g/8 h"],
      urgenciasPrevias6m: 1,
      constantes: { fr: 21, spo2: 94, temp: 38.3, tas: 108, tad: 66, fc: 96, acvpu: "A" },
    },
  ];
  for (const ing of ingresados) {
    repo.guardar<Patient>({
      resourceType: "Patient", id: ing.id,
      identifier: [{ system: "https://rsna.example/cip", value: ing.id.toUpperCase() }],
      name: [{ text: ing.nombre }], birthDate: ing.nacimiento, gender: ing.genero,
    });
    repo.guardar<Condition>({
      resourceType: "Condition", id: `cond-${ing.id}`, subject: { reference: `Patient/${ing.id}` },
      clinicalStatus: { text: "active" },
      code: { coding: [{ system: "http://hl7.org/fhir/sid/icd-10", code: ing.problema.code }], text: ing.problema.texto },
    });
    ing.otrosProblemas.forEach((pr, i) => {
      repo.guardar<Condition>({
        resourceType: "Condition", id: `cond-${ing.id}-x${i}`, subject: { reference: `Patient/${ing.id}` },
        clinicalStatus: { text: "active" },
        code: { coding: [{ system: "http://hl7.org/fhir/sid/icd-10", code: pr.code }], text: pr.texto },
      });
    });
    ing.medicacion.forEach((med, i) => {
      repo.guardar<MedicationRequest>({
        resourceType: "MedicationRequest", id: `med-${ing.id}-${i}`, status: "active",
        medicationCodeableConcept: { text: med },
        subject: { reference: `Patient/${ing.id}`, display: ing.nombre },
        authoredOn: haceDias(2),
        requester: { reference: "Practitioner/prof-internista", display: "Dr. Andreu Molins" },
      });
    });
    // Visitas previas a urgencias (class EMER, estándar FHIR) — componente E del LACE (B-05-3).
    for (let u = 0; u < ing.urgenciasPrevias6m; u++) {
      repo.guardar<Encounter>({
        resourceType: "Encounter", id: `urg-${ing.id}-${u}`, status: "finished",
        class: { code: "EMER", display: "Urgencias" },
        subject: { reference: `Patient/${ing.id}`, display: ing.nombre },
        period: { start: haceDias(30 + u * 45), end: haceDias(30 + u * 45) },
        reasonCode: [{ text: "Visita a urgencias (episodio previo)" }],
      });
    }
    const ingreso: Encounter = {
      resourceType: "Encounter", id: `ing-${ing.id}`, status: "in-progress",
      class: { code: "IMP", display: "Hospitalización" },
      subject: { reference: `Patient/${ing.id}`, display: ing.nombre },
      participant: [
        { individual: { reference: "Practitioner/prof-enfhosp", display: "Enf. Aina Bosch" } },
        { individual: { reference: "Practitioner/prof-internista", display: "Dr. Andreu Molins" } },
      ],
      period: { start: haceDias(2) },
      reasonCode: [{ text: ing.motivo }],
      location: [{ location: { reference: `Location/cama-${ing.cama}`, display: `Cama ${ing.cama}` } }],
    };
    ponerExt(ingreso, EXT.TIPO_INGRESO, ing.tipoIngreso);
    repo.guardar(ingreso);
    // Consentimiento de grabación (para el scribe de notas de enfermería).
    repo.guardar<Consent>({
      resourceType: "Consent", id: `cons-${ing.id}`, status: "active",
      scope: { text: "patient-privacy" }, category: [{ text: "grabacion-consulta" }],
      patient: { reference: `Patient/${ing.id}` }, dateTime: haceDias(2), provision: { type: "permit" },
    });
    // Constantes del último turno.
    const c = ing.constantes;
    const obsPlanta: [string, string, number, string][] = [
      ["9279-1", "Frecuencia respiratoria", c.fr, "rpm"],
      ["59408-5", "Saturación O₂", c.spo2, "%"],
      ["8310-5", "Temperatura", c.temp, "°C"],
      ["8867-4", "Frecuencia cardíaca", c.fc, "lpm"],
    ];
    obsPlanta.forEach(([loinc, texto, valor, unidad], i) => {
      const o: Observation = {
        resourceType: "Observation", id: `obs-${ing.id}-${i}`, status: "final",
        code: { coding: [{ system: "http://loinc.org", code: loinc }], text: texto },
        subject: { reference: `Patient/${ing.id}`, display: ing.nombre },
        effectiveDateTime: horasAtras(4),
        valueQuantity: { value: valor, unit: unidad },
      };
      ponerExt(o, EXT.CANAL, "manual");
      repo.guardar(o);
    });
    const ta: Observation = {
      resourceType: "Observation", id: `obs-${ing.id}-ta`, status: "final",
      code: { coding: [{ system: "http://loinc.org", code: "85354-9" }], text: "Tensión arterial" },
      subject: { reference: `Patient/${ing.id}`, display: ing.nombre },
      effectiveDateTime: horasAtras(4),
      component: [
        { code: { coding: [{ system: "http://loinc.org", code: "8480-6" }], text: "Sistólica" }, valueQuantity: { value: c.tas, unit: "mmHg" } },
        { code: { coding: [{ system: "http://loinc.org", code: "8462-4" }], text: "Diastólica" }, valueQuantity: { value: c.tad, unit: "mmHg" } },
      ],
    };
    ponerExt(ta, EXT.CANAL, "manual");
    repo.guardar(ta);
    const acvpu: Observation = {
      resourceType: "Observation", id: `obs-${ing.id}-acvpu`, status: "final",
      code: { text: "Nivel de consciencia (ACVPU)" },
      subject: { reference: `Patient/${ing.id}`, display: ing.nombre },
      effectiveDateTime: horasAtras(4),
      note: [{ text: c.acvpu, time: horasAtras(4) }],
    };
    ponerExt(acvpu, EXT.CANAL, "manual");
    repo.guardar(acvpu);
  }
  // Un relevo pendiente dejado por el turno anterior.
  repo.guardar<Task>({
    resourceType: "Task", id: "rel-demo-1", status: "requested", intent: "order",
    priority: "urgent",
    code: { text: CODIGOS_TAREA.RELEVO_TURNO },
    description: "Control de temperatura cada 4 h y avisar si >38,5 °C (antibiótico iv desde ayer)",
    for: { reference: "Patient/pac-h3", display: "Ramon Costa Bru" },
    requester: { display: "Turno de noche (Enf. saliente)" },
    owner: { display: "enfermeria-hospitalaria" },
    authoredOn: horasAtras(6),
  });

  // ---------- Interconsultas sembradas (Ext. 6 · H-6/B-06-5, GAPS G-21) ----------
  // ServiceRequest = la petición clínica; Task = seguimiento con businessStatus
  // (pendiente → respondida → cerrada), el mismo patrón de fases de AP-13/G-17.
  const interconsultas: {
    id: string; destino: string; prioridad: "routine" | "urgent";
    pacRef: string; pacNombre: string; solicitanteRef: string; solicitanteNombre: string;
    pregunta: string; dossier: string; horas: number;
  }[] = [
    {
      id: "ic-1", destino: "traumatologia", prioridad: "urgent",
      pacRef: "Patient/pac-h2", pacNombre: "Montserrat Grau Pla",
      solicitanteRef: "Practitioner/prof-internista", solicitanteNombre: "Dr. Andreu Molins",
      pregunta: "Paciente ingresada con caída en planta y dolor en cadera derecha con impotencia funcional. Rx pendiente de informar. ¿Valoración de fractura y manejo (conservador vs. quirúrgico)?",
      dossier: "DOSSIER DE INTERCONSULTA (compilado automáticamente)\nPaciente: Montserrat Grau Pla · 79 años\n· Problemas activos: ver HC de planta\n· Contexto: ingreso en curso, cama 301-A",
      horas: 5,
    },
    {
      id: "ic-2", destino: "cardiologia", prioridad: "routine",
      pacRef: "Patient/pac-2", pacNombre: "Antoni Pujol Serra",
      solicitanteRef: "Practitioner/prof-medica", solicitanteNombre: "Dra. Laia Vendrell",
      pregunta: "IC en seguimiento con RPM: episodios de ganancia de peso recurrentes pese a ajuste diurético. ¿Optimización de tratamiento o cita presencial?",
      dossier: "DOSSIER DE INTERCONSULTA (compilado automáticamente)\nPaciente: Antoni Pujol Serra\n· Problema activo: insuficiencia cardíaca (RPM activo, alertas de peso previas)",
      horas: 30,
    },
  ];
  for (const ic of interconsultas) {
    const creada = new Date(Date.now() - ic.horas * 3600 * 1000).toISOString();
    const limite = new Date(new Date(creada).getTime() + (ic.prioridad === "urgent" ? 24 : 48) * 3600 * 1000).toISOString();
    repo.guardar<ServiceRequest>({
      resourceType: "ServiceRequest", id: `sr-${ic.id}`, status: "active", intent: "order",
      priority: ic.prioridad,
      category: [{ text: "interconsulta" }],
      code: { text: ic.destino },
      subject: { reference: ic.pacRef, display: ic.pacNombre },
      requester: { reference: ic.solicitanteRef, display: ic.solicitanteNombre },
      reasonCode: [{ text: ic.pregunta }],
      note: [{ text: ic.dossier, time: creada }],
      authoredOn: creada,
    });
    repo.guardar<Task>({
      resourceType: "Task", id: `t-${ic.id}`, status: "requested", intent: "order",
      priority: ic.prioridad,
      code: { text: CODIGOS_TAREA.INTERCONSULTA },
      businessStatus: { text: "pendiente" },
      description: `Interconsulta a ${ic.destino} · ${ic.pacNombre}`,
      for: { reference: ic.pacRef, display: ic.pacNombre },
      focus: { reference: `ServiceRequest/sr-${ic.id}`, display: "Interconsulta" },
      requester: { reference: ic.solicitanteRef, display: ic.solicitanteNombre },
      owner: { display: ic.destino },
      restriction: { period: { end: limite } },
      authoredOn: creada,
    });
  }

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
      code: { text: CODIGOS_TAREA.TAREA_PERSONAL },
      description: t.texto,
      owner: { reference: `Practitioner/${t.quien}`, display: t.nombre },
      authoredOn: ahora(),
      restriction: { period: { end: limite.toISOString() } },
    });
  }
}
