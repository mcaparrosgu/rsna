/**
 * NÚCLEO · Autenticación por rol (simulada, estilo SMART on FHIR).
 *
 * SMART on FHIR es el estándar abierto de autorización sanitaria: define
 * "scopes" con la forma  user/Recurso.permisos  (p. ej. user/ServiceRequest.cud).
 * Aquí no hay servidor de identidad real (DECISIONES D-4): la sesión se simula,
 * pero la FORMA de los permisos es la del estándar, para que migrar a un IdP
 * real sea configuración y no rediseño.
 */
import type { RolRSNA } from "../fhir/tipos";

export interface Sesion {
  practitionerId: string;
  nombre: string;
  rol: RolRSNA;
  scopes: string[];
  inicio: string;
}

/** Permisos por rol: qué recursos puede crear/leer/actualizar cada rol. */
const SCOPES_POR_ROL: Record<RolRSNA, string[]> = {
  "medico-familia": [
    "user/Patient.r", "user/Condition.r", "user/Observation.r", "user/Flag.r",
    "user/Encounter.cru", "user/DocumentReference.cru", "user/ServiceRequest.cru",
    "user/Appointment.cru", "user/MedicationRequest.cru", "user/Task.cru",
    "user/Communication.cru", "user/DetectedIssue.cru", "user/Consent.r",
  ],
  enfermeria: [
    "user/Patient.r", "user/Condition.r", "user/Flag.r",
    "user/Observation.cru", "user/Task.cru", "user/Encounter.cru",
    "user/Appointment.cru", "user/Communication.cru", "user/DetectedIssue.cru",
    "user/Consent.r",
  ],
  "enfermeria-hospitalaria": [
    "user/Patient.r", "user/Condition.r", "user/Flag.r", "user/Location.r",
    "user/Observation.cru", "user/Task.cru", "user/Encounter.cru",
    "user/DocumentReference.cru", "user/DetectedIssue.cru", "user/Consent.r",
  ],
  "medicina-interna": [
    "user/Patient.r", "user/Condition.r", "user/Flag.r", "user/Location.r",
    "user/Observation.r", "user/Encounter.cru", "user/DocumentReference.cru",
    "user/MedicationRequest.cru", "user/Task.cru", "user/DetectedIssue.r",
    "user/Consent.r",
  ],
  // Ext. 6 (H-6/B-06): como medicina-interna + crear/gestionar ServiceRequest (interconsultas).
  especialista: [
    "user/Patient.r", "user/Condition.r", "user/Flag.r", "user/Location.r",
    "user/Observation.r", "user/Encounter.cru", "user/DocumentReference.cru",
    "user/MedicationRequest.cru", "user/ServiceRequest.cru", "user/Task.cru",
    "user/DetectedIssue.r", "user/Consent.r",
  ],
  administracion: [
    "user/Patient.r", "user/Appointment.cru", "user/Task.cru",
    "user/ServiceRequest.ru", "user/DocumentReference.cru", "user/Condition.r",
  ],
  paciente: ["patient/Observation.c", "patient/Appointment.ru", "patient/Communication.r"],
  // D-39 (Ítem 5, panel de indicadores de supervisión): el scope más
  // estrecho del sistema, a propósito. Solo lectura de AuditEvent — SIN
  // Patient ni ningún recurso clínico. "Agregados sí, recurso clínico
  // individual no" se impone aquí por permiso estructural (auth.puede lo
  // niega), no por cortesía de interfaz del futuro panel.
  calidad: ["user/AuditEvent.r"],
};

/** Usuarios de demostración. En producción: IdP corporativo del servicio de salud. */
export const USUARIOS_DEMO: { practitionerId: string; nombre: string; rol: RolRSNA; pin: string }[] = [
  { practitionerId: "prof-medica", nombre: "Dra. Laia Vendrell", rol: "medico-familia", pin: "1111" },
  { practitionerId: "prof-enfermero", nombre: "Enf. Marc Soler", rol: "enfermeria", pin: "2222" },
  { practitionerId: "prof-admin", nombre: "Adm. Sofía Peña", rol: "administracion", pin: "3333" },
  { practitionerId: "prof-enfhosp", nombre: "Enf. Aina Bosch", rol: "enfermeria-hospitalaria", pin: "4444" },
  { practitionerId: "prof-internista", nombre: "Dr. Andreu Molins", rol: "medicina-interna", pin: "5555" },
  { practitionerId: "prof-trauma", nombre: "Dr. Julen Etxeberria", rol: "especialista", pin: "6666" },
  { practitionerId: "prof-cardio", nombre: "Dra. Nuria Ferrer", rol: "especialista", pin: "7777" },
  { practitionerId: "prof-calidad", nombre: "Ainara Muro", rol: "calidad", pin: "8888" },
];

/** Etiqueta legible de cada rol para la interfaz. */
export const ETIQUETA_ROL: Record<RolRSNA, string> = {
  "medico-familia": "Medicina de familia",
  enfermeria: "Enfermería (Atención Primaria)",
  "enfermeria-hospitalaria": "Enfermería hospitalaria (planta)",
  "medicina-interna": "Medicina interna (hospital)",
  especialista: "Especialista (hospital)",
  administracion: "Administración · tramitación",
  paciente: "Paciente",
  calidad: "Calidad / Dirección",
};

export class Autenticacion {
  private sesionActual: Sesion | null = null;

  entrar(practitionerId: string, pin: string): Sesion {
    const u = USUARIOS_DEMO.find((x) => x.practitionerId === practitionerId);
    if (!u || u.pin !== pin) throw new Error("Credenciales no válidas");
    this.sesionActual = {
      practitionerId: u.practitionerId,
      nombre: u.nombre,
      rol: u.rol,
      scopes: SCOPES_POR_ROL[u.rol],
      inicio: new Date().toISOString(),
    };
    return this.sesionActual;
  }

  salir(): void {
    this.sesionActual = null;
  }

  get sesion(): Sesion | null {
    return this.sesionActual;
  }

  /** ¿La sesión actual puede hacer esta acción (c/r/u/d) sobre este recurso? */
  puede(recurso: string, accion: "c" | "r" | "u" | "d"): boolean {
    const s = this.sesionActual;
    if (!s) return false;
    return s.scopes.some((sc) => {
      const [, resto] = sc.split("/");
      const [tipo, permisos] = resto.split(".");
      return tipo === recurso && permisos.includes(accion);
    });
  }
}
