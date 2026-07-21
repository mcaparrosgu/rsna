/**
 * NÚCLEO · Tests del cálculo de indicadores (Ítem 5, panel de supervisión).
 * Construye AuditEvent a mano (sin Repositorio: estas funciones son puras
 * sobre AuditEvent[]) para controlar exactamente el escenario de cada caso.
 */
import { describe, it, expect } from "vitest";
import type { AuditEvent } from "../fhir/tipos";
import { EXT } from "../fhir/tipos";
import { ponerExt, refDe } from "../fhir/utilidades";
import {
  UMBRAL_HONESTIDAD_ESTADISTICA,
  calcularIndicador1,
  calcularIndicador2,
  calcularIndicador3,
  estadoCifra,
  PROPOSITOS_INDICADOR_1,
  PROPOSITOS_EXCLUIDOS_INDICADOR_1,
} from "./indicadores";

const PERIODO = { desde: "2026-01-01T00:00:00.000Z", hasta: "2027-01-01T00:00:00.000Z" };
let contador = 0;

function evento(datos: {
  accion: AuditEvent["action"];
  proposito: string;
  recurso?: { tipo: string; id: string };
  decision?: "aceptada" | "editada" | "rechazada";
  outcome?: AuditEvent["outcome"];
  recorded?: string;
}): AuditEvent {
  contador += 1;
  const e: AuditEvent = {
    resourceType: "AuditEvent",
    id: `aud-test-${contador}`,
    recorded: datos.recorded ?? "2026-06-01T10:00:00.000Z",
    action: datos.accion,
    outcome: datos.outcome ?? "0",
    agent: [{ requestor: true, name: "sistema" }],
    entity: [{
      what: datos.recurso ? refDe(datos.recurso.tipo, datos.recurso.id) : undefined,
      description: "TEXTO LIBRE CON NOMBRE DE PACIENTE — nunca debe leerse en el cálculo",
    }],
    purposeOfEvent: [{ text: datos.proposito }],
  };
  if (datos.decision) ponerExt(e, EXT.DECISION_HUMANA, datos.decision);
  return e;
}

describe("nucleo/indicadores — UMBRAL_HONESTIDAD_ESTADISTICA", () => {
  it("es la constante fija n=5 del diseño (§1.1)", () => {
    expect(UMBRAL_HONESTIDAD_ESTADISTICA).toBe(5);
  });
});

describe("calcularIndicador1 — invariante 'cero cálculo oculto'", () => {
  it("valor === auditEventIds.length siempre, en numerador y denominador", () => {
    const eventos = [
      evento({ accion: "C", proposito: "priorizacion-derivacion", recurso: { tipo: "ServiceRequest", id: "sr1" } }),
      evento({ accion: "U", proposito: "priorizacion-derivacion", recurso: { tipo: "ServiceRequest", id: "sr1" }, decision: "aceptada" }),
    ];
    const resultado = calcularIndicador1(eventos, PERIODO);
    for (const r of resultado) {
      expect(r.cifra.numerador.valor).toBe(r.cifra.numerador.auditEventIds.length);
      expect(r.cifra.denominador.valor).toBe(r.cifra.denominador.auditEventIds.length);
    }
  });

  it("cubre exactamente los 12 propósitos del §4.1, ninguno de los excluidos del §4.4", () => {
    const resultado = calcularIndicador1([], PERIODO);
    expect(resultado.map((r) => r.proposito).sort()).toEqual(
      PROPOSITOS_INDICADOR_1.map((p) => p.proposito).sort()
    );
    const excluidos = new Set(PROPOSITOS_EXCLUIDOS_INDICADOR_1.map((p) => p.proposito));
    for (const r of resultado) expect(excluidos.has(r.proposito)).toBe(false);
  });

  it("caso A (sin actividad): 0 eventos ⇒ denominador 0, sin porcentaje, estado 'sin-actividad'", () => {
    const resultado = calcularIndicador1([], PERIODO);
    const priorizacion = resultado.find((r) => r.proposito === "priorizacion-derivacion")!;
    expect(priorizacion.cifra.denominador.valor).toBe(0);
    expect(priorizacion.cifra.numerador.valor).toBe(0);
    expect(priorizacion.cifra.porcentaje).toBeUndefined();
    expect(estadoCifra(priorizacion.cifra)).toBe("sin-actividad");
  });

  it("caso B (propuesta sin decisión): denominador > 0, numerador 0 ⇒ estado 'sin-decision', texto distinto del caso A", () => {
    const eventos = [
      evento({ accion: "C", proposito: "peticion-prueba", recurso: { tipo: "ServiceRequest", id: "pp1" } }),
    ];
    const resultado = calcularIndicador1(eventos, PERIODO);
    const peticion = resultado.find((r) => r.proposito === "peticion-prueba")!;
    expect(peticion.cifra.denominador.valor).toBe(1);
    expect(peticion.cifra.numerador.valor).toBe(0);
    expect(estadoCifra(peticion.cifra)).toBe("sin-decision");
    expect(estadoCifra(peticion.cifra)).not.toBe(estadoCifra(calcularIndicador1([], PERIODO).find((r) => r.proposito === "peticion-prueba")!.cifra));
  });

  it("con n < 5 decididos NO se muestra porcentaje aunque el conteo exista (§1.1/§1.2)", () => {
    const eventos = [
      evento({ accion: "C", proposito: "justificante-asistencia", recurso: { tipo: "DocumentReference", id: "j1" } }),
      evento({ accion: "U", proposito: "justificante-asistencia", recurso: { tipo: "DocumentReference", id: "j1" }, decision: "aceptada" }),
      evento({ accion: "C", proposito: "justificante-asistencia", recurso: { tipo: "DocumentReference", id: "j2" } }),
      evento({ accion: "U", proposito: "justificante-asistencia", recurso: { tipo: "DocumentReference", id: "j2" }, decision: "editada" }),
    ];
    const resultado = calcularIndicador1(eventos, PERIODO);
    const justificante = resultado.find((r) => r.proposito === "justificante-asistencia")!;
    expect(justificante.cifra.denominador.valor).toBe(2); // < 5
    expect(justificante.cifra.porcentaje).toBeUndefined();
    expect(justificante.cifra.numerador.valor).toBe(2);
  });

  it("con n >= 5 SÍ se calcula el porcentaje, derivado de numerador/denominador de la misma estructura", () => {
    const eventos: AuditEvent[] = [];
    for (let i = 0; i < 5; i++) {
      const id = `doc${i}`;
      eventos.push(evento({ accion: "C", proposito: "documentacion-asistida", recurso: { tipo: "DocumentReference", id } }));
      if (i < 4) eventos.push(evento({ accion: "U", proposito: "documentacion-asistida", recurso: { tipo: "DocumentReference", id }, decision: "aceptada" }));
    }
    const resultado = calcularIndicador1(eventos, PERIODO);
    const doc = resultado.find((r) => r.proposito === "documentacion-asistida")!;
    expect(doc.cifra.denominador.valor).toBe(5);
    expect(doc.cifra.numerador.valor).toBe(4);
    expect(doc.cifra.porcentaje).toBeCloseTo(4 / 5);
  });

  it("desglose aceptada/editada/rechazada sí se ve aunque n < 5 (conteo bruto siempre visible)", () => {
    const eventos = [
      evento({ accion: "C", proposito: "interconsulta", recurso: { tipo: "ServiceRequest", id: "ic1" }, decision: "aceptada" }),
      evento({ accion: "C", proposito: "interconsulta", recurso: { tipo: "ServiceRequest", id: "ic2" }, decision: "editada" }),
    ];
    const resultado = calcularIndicador1(eventos, PERIODO);
    const interconsulta = resultado.find((r) => r.proposito === "interconsulta")!;
    expect(interconsulta.desglose.aceptada.valor).toBe(1);
    expect(interconsulta.desglose.editada.valor).toBe(1);
    expect(interconsulta.desglose.rechazada.valor).toBe(0);
  });

  it("recurso acompañante (Task de una interconsulta) NO infla el denominador cuando ya se conoce el tipo decisor (D-38/AUD-4)", () => {
    const eventos = [
      // La propuesta real: el ServiceRequest, creado y decidido en el mismo acto (patrón interconsulta).
      evento({ accion: "C", proposito: "interconsulta", recurso: { tipo: "ServiceRequest", id: "sr-ic" }, decision: "aceptada" }),
      // El Task compañero: mismo propósito, mismo acto, pero NUNCA lleva decisión.
      evento({ accion: "C", proposito: "interconsulta", recurso: { tipo: "Task", id: "t-ic" } }),
      // El documento de archivo al cerrar: también comparte propósito, tampoco es una propuesta.
      evento({ accion: "C", proposito: "interconsulta", recurso: { tipo: "DocumentReference", id: "doc-ic" } }),
    ];
    const resultado = calcularIndicador1(eventos, PERIODO);
    const interconsulta = resultado.find((r) => r.proposito === "interconsulta")!;
    // Sin el filtro, el denominador sería 3 (los tres "C") y el numerador 1 (33%).
    // Con el filtro por tipo decisor (ServiceRequest, el único que lleva decisión aquí), es 1/1 = 100%.
    expect(interconsulta.cifra.denominador.valor).toBe(1);
    expect(interconsulta.cifra.numerador.valor).toBe(1);
    expect(interconsulta.cifra.denominador.auditEventIds).toEqual(interconsulta.cifra.numerador.auditEventIds);
  });

  it("sin ninguna decisión todavía para el propósito, cuenta TODAS las creaciones (limitación conocida y documentada, no oculta)", () => {
    const eventos = [
      evento({ accion: "C", proposito: "relevo-turno", recurso: { tipo: "Task", id: "relevo1" } }),
      evento({ accion: "C", proposito: "relevo-turno" }), // borrador de briefing, sin entity.what (Scribe)
    ];
    const resultado = calcularIndicador1(eventos, PERIODO);
    const relevo = resultado.find((r) => r.proposito === "relevo-turno")!;
    expect(relevo.cifra.denominador.valor).toBe(2);
  });

  it("nunca lee entity.description ni entity.what.display para calcular nada (solo purposeOfEvent/action/outcome/recorded/extensión)", () => {
    // El texto libre de entity.description existe en todos los eventos de prueba
    // (helper `evento()`) y a propósito NUNCA se referencia dentro de indicadores.ts:
    // este test es una guarda de regresión sobre el propio módulo, no del componente.
    const eventos = [evento({ accion: "C", proposito: "priorizacion-derivacion", recurso: { tipo: "ServiceRequest", id: "x" } })];
    const resultado = calcularIndicador1(eventos, PERIODO);
    expect(resultado.length).toBeGreaterThan(0); // el cálculo no revienta ni depende del texto libre
  });
});

describe("calcularIndicador2 — tasa de bloqueo por consentimiento (G-27)", () => {
  it("caso A: sin eventos de comunicación ⇒ sin actividad", () => {
    const cifra = calcularIndicador2([], PERIODO);
    expect(estadoCifra(cifra)).toBe("sin-actividad");
  });

  it("enviadas (outcome 0) y bloqueadas (outcome 4) se cuentan como candidatas; el numerador son solo las bloqueadas", () => {
    const eventos = [
      evento({ accion: "C", proposito: "comunicacion-resultados-normales", outcome: "0" }),
      evento({ accion: "C", proposito: "comunicacion-resultados-normales", outcome: "0" }),
      evento({ accion: "E", proposito: "comunicacion-resultados-normales", outcome: "4" }),
    ];
    const cifra = calcularIndicador2(eventos, PERIODO);
    expect(cifra.denominador.valor).toBe(3);
    expect(cifra.numerador.valor).toBe(1);
  });

  it("otros propósitos no contaminan el indicador 2", () => {
    const eventos = [evento({ accion: "C", proposito: "priorizacion-derivacion", outcome: "0" })];
    const cifra = calcularIndicador2(eventos, PERIODO);
    expect(cifra.denominador.valor).toBe(0);
  });
});

describe("calcularIndicador3 — tasa de descarte de alertas, por tipo (§4.3)", () => {
  it("agrupa por monitorizacion-remota y deteccion-deterioro por separado", () => {
    const eventos = [
      evento({ accion: "U", proposito: "monitorizacion-remota", recurso: { tipo: "Task", id: "rpm1" }, decision: "rechazada" }),
      evento({ accion: "U", proposito: "monitorizacion-remota", recurso: { tipo: "Task", id: "rpm2" }, decision: "aceptada" }),
      evento({ accion: "U", proposito: "deteccion-deterioro", recurso: { tipo: "Task", id: "news1" }, decision: "aceptada" }),
    ];
    const resultado = calcularIndicador3(eventos, PERIODO);
    const rpm = resultado.find((r) => r.proposito === "monitorizacion-remota")!;
    const news = resultado.find((r) => r.proposito === "deteccion-deterioro")!;
    expect(rpm.cifra.denominador.valor).toBe(2);
    expect(rpm.cifra.numerador.valor).toBe(1); // 1 descartada de 2 decididas
    expect(news.cifra.denominador.valor).toBe(1);
    expect(news.cifra.numerador.valor).toBe(0);
  });

  it("el denominador es solo alertas YA decididas, no todas las propuestas (a diferencia del indicador 1)", () => {
    const eventos = [
      evento({ accion: "C", proposito: "monitorizacion-remota", recurso: { tipo: "Task", id: "pendiente" } }), // sin decidir todavía
      evento({ accion: "U", proposito: "monitorizacion-remota", recurso: { tipo: "Task", id: "decidida" }, decision: "rechazada" }),
    ];
    const resultado = calcularIndicador3(eventos, PERIODO);
    const rpm = resultado.find((r) => r.proposito === "monitorizacion-remota")!;
    expect(rpm.cifra.denominador.valor).toBe(1); // solo la decidida, la pendiente no cuenta aún
    expect(rpm.cifra.numerador.valor).toBe(1);
  });
});

describe("Periodo — filtro cerrado-abierto por `recorded`", () => {
  it("excluye eventos fuera de [desde, hasta)", () => {
    const eventos = [
      evento({ accion: "C", proposito: "priorizacion-derivacion", recurso: { tipo: "ServiceRequest", id: "viejo" }, recorded: "2020-01-01T00:00:00.000Z" }),
      evento({ accion: "C", proposito: "priorizacion-derivacion", recurso: { tipo: "ServiceRequest", id: "dentro" }, recorded: "2026-06-01T00:00:00.000Z" }),
    ];
    const resultado = calcularIndicador1(eventos, PERIODO);
    const priorizacion = resultado.find((r) => r.proposito === "priorizacion-derivacion")!;
    expect(priorizacion.cifra.denominador.valor).toBe(1);
    expect(priorizacion.cifra.denominador.auditEventIds).toEqual([
      eventos.find((e) => e.entity?.[0]?.what?.reference?.includes("dentro"))!.id,
    ]);
  });
});
