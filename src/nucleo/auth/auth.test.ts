import { describe, it, expect, beforeEach } from "vitest";
import { Autenticacion, USUARIOS_DEMO } from "./auth";

describe("Autenticación por rol (nucleo/auth/auth.ts)", () => {
  let auth: Autenticacion;

  beforeEach(() => {
    auth = new Autenticacion();
  });

  it("no hay sesión antes de entrar()", () => {
    expect(auth.sesion).toBeNull();
  });

  it("entrada válida crea sesión con el rol correcto del usuario demo", () => {
    const medica = USUARIOS_DEMO.find((u) => u.rol === "medico-familia")!;
    const sesion = auth.entrar(medica.practitionerId, medica.pin);
    expect(sesion.rol).toBe("medico-familia");
    expect(sesion.practitionerId).toBe(medica.practitionerId);
    expect(auth.sesion).toEqual(sesion);
  });

  it("PIN incorrecto lanza y no crea sesión", () => {
    const medica = USUARIOS_DEMO.find((u) => u.rol === "medico-familia")!;
    expect(() => auth.entrar(medica.practitionerId, "0000")).toThrow("Credenciales no válidas");
    expect(auth.sesion).toBeNull();
  });

  it("practitionerId inexistente lanza y no crea sesión", () => {
    expect(() => auth.entrar("no-existe", "1111")).toThrow("Credenciales no válidas");
    expect(auth.sesion).toBeNull();
  });

  it("salir() limpia la sesión activa", () => {
    const medica = USUARIOS_DEMO.find((u) => u.rol === "medico-familia")!;
    auth.entrar(medica.practitionerId, medica.pin);
    expect(auth.sesion).not.toBeNull();
    auth.salir();
    expect(auth.sesion).toBeNull();
  });

  it("la sesión expone exactamente el rol del usuario autenticado, no otro", () => {
    const enfermero = USUARIOS_DEMO.find((u) => u.rol === "enfermeria")!;
    const sesion = auth.entrar(enfermero.practitionerId, enfermero.pin);
    expect(sesion.rol).toBe("enfermeria");
    expect(sesion.rol).not.toBe("medico-familia");
  });

  it("puede() se basa en los scopes del rol de la sesión activa", () => {
    const medica = USUARIOS_DEMO.find((u) => u.rol === "medico-familia")!;
    auth.entrar(medica.practitionerId, medica.pin);
    // medico-familia tiene user/ServiceRequest.cru
    expect(auth.puede("ServiceRequest", "c")).toBe(true);
    expect(auth.puede("ServiceRequest", "r")).toBe(true);
    expect(auth.puede("ServiceRequest", "u")).toBe(true);
    expect(auth.puede("ServiceRequest", "d")).toBe(false); // no tiene 'd' en el scope
  });

  it("puede() es false para cualquier acción sin sesión activa", () => {
    expect(auth.puede("Patient", "r")).toBe(false);
  });

  it("puede() distingue entre roles: enfermería no tiene los mismos scopes que medicina de familia", () => {
    const enfermero = USUARIOS_DEMO.find((u) => u.rol === "enfermeria")!;
    auth.entrar(enfermero.practitionerId, enfermero.pin);
    // enfermeria NO tiene MedicationRequest en su lista de scopes
    expect(auth.puede("MedicationRequest", "r")).toBe(false);
    // pero sí puede escribir Observation (RPM)
    expect(auth.puede("Observation", "c")).toBe(true);
  });

  it("cada usuario demo tiene un rol soportado por SCOPES_POR_ROL (sin scopes vacíos)", () => {
    for (const u of USUARIOS_DEMO) {
      const sesion = new Autenticacion().entrar(u.practitionerId, u.pin);
      expect(sesion.scopes.length).toBeGreaterThan(0);
    }
  });

  describe("D-39 · rol `calidad` (panel de indicadores, Ítem 5): el scope más estrecho del sistema", () => {
    let sesionCalidad: ReturnType<Autenticacion["entrar"]>;

    beforeEach(() => {
      const calidad = USUARIOS_DEMO.find((u) => u.rol === "calidad")!;
      sesionCalidad = auth.entrar(calidad.practitionerId, calidad.pin);
    });

    it("el scope es EXACTAMENTE user/AuditEvent.r, nada más", () => {
      expect(sesionCalidad.scopes).toEqual(["user/AuditEvent.r"]);
    });

    it("SÍ puede leer AuditEvent (control positivo: el scope funciona, no es que todo esté roto)", () => {
      expect(auth.puede("AuditEvent", "r")).toBe(true);
    });

    // "No tiene scope" no demuestra nada por sí solo: aquí se comprueba que
    // auth.puede() de verdad DENIEGA el intento sobre cada recurso clínico
    // que cualquier otro rol del sistema sí puede leer — es la garantía
    // estructural de "agregados sí, recurso clínico individual no" (D-39),
    // no una promesa de que el futuro panel se porte bien.
    it("NO puede leer ningún recurso clínico: el intento falla para Patient, ServiceRequest, Task, DocumentReference, Observation, Condition, Encounter", () => {
      expect(auth.puede("Patient", "r")).toBe(false);
      expect(auth.puede("ServiceRequest", "r")).toBe(false);
      expect(auth.puede("Task", "r")).toBe(false);
      expect(auth.puede("DocumentReference", "r")).toBe(false);
      expect(auth.puede("Observation", "r")).toBe(false);
      expect(auth.puede("Condition", "r")).toBe(false);
      expect(auth.puede("Encounter", "r")).toBe(false);
    });

    it("NO puede escribir ni siquiera su propio recurso de auditoría (solo 'r', sin 'c'/'u'/'d')", () => {
      expect(auth.puede("AuditEvent", "c")).toBe(false);
      expect(auth.puede("AuditEvent", "u")).toBe(false);
      expect(auth.puede("AuditEvent", "d")).toBe(false);
    });
  });
});
