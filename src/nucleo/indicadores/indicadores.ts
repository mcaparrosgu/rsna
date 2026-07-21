/**
 * NÚCLEO · Cálculo de los indicadores del panel de supervisión (Ítem 5,
 * DISENO_ITEM5_PANEL_INDICADORES.md). Funciones puras sobre `AuditEvent[]`:
 * el rol `calidad` (D-39) no tiene scope sobre ningún recurso clínico, así
 * que TODO lo que este módulo necesita tiene que venir del propio AuditEvent
 * (§2 del diseño, "cero cálculo oculto").
 *
 * Campos usados: `action`, `outcome`, `purposeOfEvent`, `recorded`, la
 * extensión DECISION_HUMANA y `entity.what.reference` (referencia
 * ESTRUCTURADA, no el texto libre de `entity.description`/`entity.what.display`
 * que hoy lleva nombres de pacientes — G-28, sin resolver). Este módulo nunca
 * lee `description`.
 */
import type { AuditEvent } from "../fhir/tipos";
import { EXT } from "../fhir/tipos";
import { leerExt } from "../fhir/utilidades";

/** Umbral fijo de honestidad estadística (§1.1 del diseño): por debajo de este
 * número de casos no se muestra porcentaje, solo el conteo bruto. Constante
 * única para los tres indicadores — cualquier excepción exige su propia
 * entrada en DECISIONES.md, no un parámetro de configuración. */
export const UMBRAL_HONESTIDAD_ESTADISTICA = 5;

export interface Periodo {
  desde: string; // ISO-8601
  hasta: string; // ISO-8601, cerrado-abierto: [desde, hasta)
}

/** Una cifra del panel, con su descomposición completa (§2 del diseño). */
export interface CifraAuditable {
  etiqueta: string;
  regla: string;
  periodo: Periodo;
  numerador: { valor: number; auditEventIds: string[] };
  denominador: { valor: number; auditEventIds: string[] };
  /** Solo presente si denominador.valor >= UMBRAL_HONESTIDAD_ESTADISTICA. */
  porcentaje?: number;
  generadoEn: string;
}

/** Los dos ceros distintos de §1.3: sin actividad de IA (nada que supervisar)
 * frente a actividad sin ninguna decisión humana (supervisión rota). */
export type EstadoCifra = "sin-actividad" | "sin-decision" | "con-datos";

export function estadoCifra(c: CifraAuditable): EstadoCifra {
  if (c.denominador.valor === 0) return "sin-actividad";
  if (c.numerador.valor === 0) return "sin-decision";
  return "con-datos";
}

function enPeriodo(e: AuditEvent, periodo: Periodo): boolean {
  return e.recorded >= periodo.desde && e.recorded < periodo.hasta;
}

/**
 * Asume que `entity` tiene una única entrada relevante — cierto hoy porque
 * `Auditoria.registrar()` siempre construye un `entity` de un elemento. Si
 * algún día se admiten AuditEvent con múltiples entidades, revisar esta
 * función antes de confiar en el filtro de "tipo decisor" del indicador 1
 * (más arriba en este módulo): leería silenciosamente la entidad equivocada.
 */
function tipoDeRecurso(e: AuditEvent): string | undefined {
  return e.entity?.[0]?.what?.reference?.split("/")[0];
}

function idsOrdenados(eventos: AuditEvent[]): string[] {
  return [...eventos]
    .sort((a, b) => a.recorded.localeCompare(b.recorded) || a.id.localeCompare(b.id))
    .map((e) => e.id);
}

function construirCifra(params: {
  etiqueta: string;
  regla: string;
  periodo: Periodo;
  numeradorEventos: AuditEvent[];
  denominadorEventos: AuditEvent[];
}): CifraAuditable {
  const numerador = { valor: params.numeradorEventos.length, auditEventIds: idsOrdenados(params.numeradorEventos) };
  const denominador = { valor: params.denominadorEventos.length, auditEventIds: idsOrdenados(params.denominadorEventos) };
  const cifra: CifraAuditable = {
    etiqueta: params.etiqueta,
    regla: params.regla,
    periodo: params.periodo,
    numerador,
    denominador,
    generadoEn: new Date().toISOString(),
  };
  if (denominador.valor >= UMBRAL_HONESTIDAD_ESTADISTICA) {
    cifra.porcentaje = numerador.valor / denominador.valor;
  }
  return cifra;
}

// ---------- Indicador 1 · Tasa de decisión humana sobre IA, por función (§4.1) ----------

export const PROPOSITOS_INDICADOR_1: { proposito: string; etiqueta: string }[] = [
  { proposito: "priorizacion-derivacion", etiqueta: "Prioridad de derivación sugerida" },
  { proposito: "repriorizacion-lista-espera", etiqueta: "Cambio de prioridad en lista de espera" },
  { proposito: "documentacion-asistida", etiqueta: "Borradores del scribe / documentos" },
  { proposito: "peticion-prueba", etiqueta: "Petición de prueba propuesta en consulta" },
  { proposito: "justificante-asistencia", etiqueta: "Justificante de asistencia generado" },
  { proposito: "seguridad-medicacion", etiqueta: "Avisos de seguridad de medicación (CDSS)" },
  { proposito: "accion-detectada-en-consulta", etiqueta: "Acciones detectadas por el scribe" },
  { proposito: "alta-hospitalaria", etiqueta: "Borrador de informe de alta + riesgo LACE" },
  { proposito: "relevo-turno", etiqueta: "Borrador de relevo de enfermería" },
  { proposito: "interconsulta", etiqueta: "Dossier + prioridad sugerida de interconsulta" },
  { proposito: "monitorizacion-remota", etiqueta: "Alertas RPM (validar/descartar)" },
  { proposito: "deteccion-deterioro", etiqueta: "Alertas NEWS2 (validar/descartar)" },
];

/** §4.4 del diseño: propósitos que existen en el sistema pero NO alimentan
 * ningún indicador, con su porqué — para que la exclusión también sea auditable. */
export const PROPOSITOS_EXCLUIDOS_INDICADOR_1: { proposito: string; porque: string }[] = [
  { proposito: "carga-extension", porque: "Evento técnico del sistema (qué extensión se montó); no hay propuesta de IA ni comunicación." },
  { proposito: "gestion-administrativa", porque: "Tareas administrativas creadas por humanos; sin propuesta de IA que supervisar." },
  { proposito: "tramitacion-derivacion", porque: "Avance de fases por administración (humano); la parte con IA de ese circuito ya cuenta vía priorizacion-derivacion." },
  { proposito: "retorno-informe", porque: "Registro del retorno del informe (humano)." },
  { proposito: "constantes-planta", porque: "Entrada manual de constantes (humano); la parte IA de planta cuenta vía deteccion-deterioro." },
];

export interface ResultadoIndicador1 {
  proposito: string;
  etiqueta: string;
  cifra: CifraAuditable;
  desglose: {
    aceptada: { valor: number; auditEventIds: string[] };
    editada: { valor: number; auditEventIds: string[] };
    rechazada: { valor: number; auditEventIds: string[] };
  };
}

/**
 * Regla (documentada aquí porque no es un simple recuento de acción="C"):
 * varios propósitos comparten AuditEvent de recursos "acompañantes" creados
 * en el mismo acto que la propuesta real pero que NUNCA llevan la decisión
 * (p. ej. la Task de seguimiento de una interconsulta, o el aviso de alta a
 * medicina de familia — D-38/AUD-4: "decisionHumana es por-recurso"). Contarlos
 * en el denominador infla artificialmente el "sin decidir" con recursos que
 * nunca iban a decidirse. Por eso el denominador se restringe al tipo de
 * recurso que, EN LOS DATOS de este mismo propósito y periodo, es el que
 * realmente lleva la decisión (derivado, no hardcodeado): se toma el
 * resourceType de `entity.what` de los eventos con decisión, y el denominador
 * cuenta solo creaciones ("C") sin `entity.what` o cuyo tipo esté en ese
 * conjunto. Si todavía no hay ninguna decisión en el periodo para ese
 * propósito, no hay forma de distinguir un acompañante de una propuesta real
 * desde el AuditEvent solo — se cuentan todas las creaciones (limitación
 * conocida, documentada en INFORME_TAREA3_PANEL.md).
 */
export function calcularIndicador1(eventos: AuditEvent[], periodo: Periodo): ResultadoIndicador1[] {
  const enVentana = eventos.filter((e) => enPeriodo(e, periodo));

  return PROPOSITOS_INDICADOR_1.map(({ proposito, etiqueta }) => {
    const delProposito = enVentana.filter((e) => e.purposeOfEvent?.[0]?.text === proposito);
    const decididos = delProposito.filter((e) => Boolean(leerExt(e, EXT.DECISION_HUMANA)));

    const tiposDecisor = new Set(
      decididos.map(tipoDeRecurso).filter((t): t is string => Boolean(t))
    );
    const creaciones = delProposito.filter((e) => e.action === "C");
    const propuestas = tiposDecisor.size === 0
      ? creaciones
      : creaciones.filter((e) => {
          const t = tipoDeRecurso(e);
          return t === undefined || tiposDecisor.has(t);
        });

    const cifra = construirCifra({
      etiqueta,
      regla:
        `AuditEvent con purposeOfEvent="${proposito}" y action="C" (creación de la propuesta), ` +
        `excluyendo recursos acompañantes de otro tipo creados en el mismo acto cuando ya se sabe, ` +
        `por los datos de este periodo, qué tipo de recurso porta la decisión. Numerador: AuditEvent ` +
        `de ese mismo propósito con la extensión DECISION_HUMANA presente (cualquier acción).`,
      periodo,
      numeradorEventos: decididos,
      denominadorEventos: propuestas,
    });

    const desglosar = (valor: "aceptada" | "editada" | "rechazada") => {
      const evs = decididos.filter((e) => leerExt(e, EXT.DECISION_HUMANA) === valor);
      return { valor: evs.length, auditEventIds: idsOrdenados(evs) };
    };

    return {
      proposito,
      etiqueta,
      cifra,
      desglose: { aceptada: desglosar("aceptada"), editada: desglosar("editada"), rechazada: desglosar("rechazada") },
    };
  });
}

// ---------- Indicador 2 · Tasa de bloqueo por consentimiento (§4.2) ----------

export const PROPOSITO_INDICADOR_2 = "comunicacion-resultados-normales";

/** G-27: enviadas (outcome="0") vs. bloqueadas (outcome="4"), mismo propósito. */
export function calcularIndicador2(eventos: AuditEvent[], periodo: Periodo): CifraAuditable {
  const delProposito = eventos.filter(
    (e) => enPeriodo(e, periodo) && e.purposeOfEvent?.[0]?.text === PROPOSITO_INDICADOR_2
  );
  const bloqueadas = delProposito.filter((e) => e.outcome === "4");
  const candidatas = delProposito.filter((e) => e.outcome === "0" || e.outcome === "4");

  return construirCifra({
    etiqueta: "Tasa de bloqueo por consentimiento (comunicación de resultados normales)",
    regla:
      `AuditEvent con purposeOfEvent="${PROPOSITO_INDICADOR_2}" y outcome "0" (enviada) u "outcome" "4" ` +
      `(bloqueada, G-27) = candidatas totales. Numerador: subconjunto con outcome="4".`,
    periodo,
    numeradorEventos: bloqueadas,
    denominadorEventos: candidatas,
  });
}

// ---------- Indicador 3 · Tasa de descarte de alertas, por tipo (§4.3) ----------

const ETIQUETAS_INDICADOR_3: Record<string, string> = {
  "monitorizacion-remota": "Alertas RPM",
  "deteccion-deterioro": "Alertas NEWS2",
};

export interface ResultadoIndicador3 {
  proposito: string;
  etiqueta: string;
  cifra: CifraAuditable;
}

/** Vista especializada del indicador 1 sobre monitorizacion-remota y
 * deteccion-deterioro: descartadas / total de alertas YA decididas (no sobre
 * el total de propuestas, a diferencia del indicador 1 — §4.3). */
export function calcularIndicador3(eventos: AuditEvent[], periodo: Periodo): ResultadoIndicador3[] {
  return Object.keys(ETIQUETAS_INDICADOR_3).map((proposito) => {
    const decididas = eventos.filter(
      (e) => enPeriodo(e, periodo) && e.purposeOfEvent?.[0]?.text === proposito && Boolean(leerExt(e, EXT.DECISION_HUMANA))
    );
    const descartadas = decididas.filter((e) => leerExt(e, EXT.DECISION_HUMANA) === "rechazada");
    const etiqueta = ETIQUETAS_INDICADOR_3[proposito];
    const cifra = construirCifra({
      etiqueta,
      regla:
        `AuditEvent con purposeOfEvent="${proposito}" y DECISION_HUMANA presente = alertas decididas. ` +
        `Numerador: subconjunto con DECISION_HUMANA="rechazada" (descartadas).`,
      periodo,
      numeradorEventos: descartadas,
      denominadorEventos: decididas,
    });
    return { proposito, etiqueta, cifra };
  });
}
