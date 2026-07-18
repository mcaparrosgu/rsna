/**
 * NÚCLEO · Pasarela de IA — la ÚNICA puerta por la que las extensiones acceden
 * a capacidades de IA. Hoy los motores son deterministas (reglas y plantillas
 * basadas en estándares abiertos, ver GAPS.md); mañana esta pasarela puede
 * delegar en un LLM/ML on-premise SIN que las extensiones cambien.
 *
 * Formato de salida de sugerencias: "tarjetas" inspiradas en CDS Hooks
 * (estándar abierto de HL7 para sistemas de apoyo a la decisión): cada
 * sugerencia tiene resumen, detalle, gravedad ("indicator") y fuente.
 * La tarjeta NUNCA ejecuta nada: la ejecuta el profesional si la acepta.
 */
import type { MedicationRequest, Observation } from "../fhir/tipos";
import { cargarCIE10, sugerirDesdeTexto, type SugerenciaCIE } from "../terminologia/cie10";

// ---------- Tarjetas (CDS Hooks) ----------

export interface TarjetaCDSS {
  id: string;
  /**
   * Clave ESTABLE de la regla+recursos que generó la tarjeta (p. ej.
   * "interaccion:med-2b+med-x" o "larga-duracion:med-1a"). Permite recordar
   * la respuesta del profesional (mantener / retirar / crónico) entre
   * consultas sin depender del id efímero de la tarjeta.
   */
  claveRegla: string;
  /** Medicaciones implicadas (ids de MedicationRequest), para poder actuar sobre ellas. */
  medicacionesImplicadas: string[];
  resumen: string; // <140 caracteres, como pide CDS Hooks
  detalle: string;
  indicator: "info" | "warning" | "critical";
  fuente: string; // de dónde sale la regla (explicabilidad, AI Act art. 13)
}

// ---------- Nota clínica estructurada (scribe) ----------

export interface NotaEstructurada {
  subjetivo: string;
  objetivo: string;
  valoracion: string;
  plan: string;
  codigosCIESugeridos: SugerenciaCIE[];
  accionesDetectadas: DeteccionAccion[];
}

/** Acciones que el scribe detecta en la conversación y propone (nunca ejecuta). */
export interface DeteccionAccion {
  tipo: "derivacion" | "cita" | "documento" | "tarea";
  detalle: string;
  fragmento: string; // la frase de la transcripción que la disparó (trazabilidad)
}

// Léxico mínimo de detección: patrones en español de consulta.
// Estructura de nota: SOAP (Subjetivo/Objetivo/Valoración/Plan), el formato
// clásico abierto de nota clínica; el mapeo de encabezados sigue la idea de
// las plantillas/arquetipos de openEHR (ver GAPS.md G-1).

const PATRONES_ACCION: { re: RegExp; tipo: DeteccionAccion["tipo"]; detalle: (m: RegExpMatchArray) => string }[] = [
  { re: /deriv(?:o|ar|amos|aci[oó]n)\s+(?:a|al)\s+([a-záéíóúñ\s]{3,30})/i, tipo: "derivacion", detalle: (m) => `Derivación a ${m[1].trim()}` },
  { re: /(?:cita|visita|control|revisi[oó]n)\s+(?:con\s+enfermer[ií]a|de\s+enfermer[ií]a)/i, tipo: "cita", detalle: () => "Visita con enfermería" },
  { re: /(?:cita|control|revisi[oó]n|volver|vuelva)\s+en\s+(\d+)\s+(d[ií]as?|semanas?|mes(?:es)?)/i, tipo: "cita", detalle: (m) => `Visita de seguimiento en ${m[1]} ${m[2]}` },
  { re: /justificante|informe\s+(?:m[eé]dico|para)|ambulancia|transporte\s+sanitario/i, tipo: "documento", detalle: (m) => `Documento: ${m[0].trim()}` },
  { re: /(?:que\s+lo\s+vea|avisar\s+a|pedir\s+a)\s+(administraci[oó]n|enfermer[ií]a|trabajo\s+social)/i, tipo: "tarea", detalle: (m) => `Tarea para ${m[1].trim()}` },
];

function frasesQueContienen(texto: string, re: RegExp): string {
  const frases = texto.split(/(?<=[.!?])\s+|\n+/);
  return frases.filter((f) => re.test(f)).join(" ");
}

// ---------- Reglas de seguridad de la medicación ----------
// Pares de interacción de ejemplo, tomados de interacciones ampliamente
// documentadas en fuentes abiertas (fichas técnicas AEMPS / criterios
// STOPP-START v3). Lista DEMO, no exhaustiva — así se declara en la tarjeta.
const INTERACCIONES: { a: RegExp; b: RegExp; detalle: string; indicator: TarjetaCDSS["indicator"] }[] = [
  { a: /acenocumarol|warfarina|sintrom/i, b: /ibuprofeno|naproxeno|aine|diclofenaco|aspirina|[aá]cido acetilsalic[ií]lico/i, detalle: "Anticoagulante oral + AINE: riesgo aumentado de hemorragia digestiva (criterio STOPP, sección C).", indicator: "critical" },
  { a: /enalapril|lisinopril|ieca/i, b: /espironolactona|amilorida/i, detalle: "IECA + diurético ahorrador de potasio: riesgo de hiperpotasemia — vigilar potasio sérico.", indicator: "warning" },
  { a: /metformina/i, b: /contraste yodado/i, detalle: "Metformina + contraste yodado: suspender temporalmente por riesgo de acidosis láctica.", indicator: "warning" },
];

// ---------- Comorbilidades (índice LACE · componente C) ----------
// Pesos tipo Charlson (índice publicado en literatura de acceso abierto)
// sobre PREFIJOS de CIE-10. Subconjunto de demostración declarado como NO
// exhaustivo (misma disciplina de honestidad que INTERACCIONES/G-6).
const COMORBILIDADES_CHARLSON: { nombre: string; prefijos: string[]; peso: number }[] = [
  { nombre: "Insuficiencia cardíaca", prefijos: ["I50"], peso: 1 },
  { nombre: "EPOC / enfermedad pulmonar crónica", prefijos: ["J44", "J43", "J45"], peso: 1 },
  { nombre: "Diabetes mellitus", prefijos: ["E10", "E11"], peso: 1 },
  { nombre: "Enfermedad cerebrovascular", prefijos: ["I63", "I64", "G45"], peso: 1 },
  { nombre: "Demencia", prefijos: ["F00", "F01", "F03", "G30"], peso: 1 },
  { nombre: "Enfermedad renal crónica (moderada-grave)", prefijos: ["N18"], peso: 2 },
  { nombre: "Neoplasia activa", prefijos: ["C"], peso: 2 },
  { nombre: "Hepatopatía moderada-grave", prefijos: ["K70", "K74"], peso: 3 },
];

// ---------- Umbrales RPM ----------
// Constantes generales: bandas de NEWS2 (Royal College of Physicians, estándar
// abierto, citado en el propio mapa B-03-2). Métricas de enfermedad (peso en ICC,
// glucemia) siguen reglas clínicas abiertas documentadas en GAPS.md G-4.
export interface EvaluacionUmbral {
  nivel: "normal" | "aviso" | "alerta";
  motivo: string;
  fuente: string;
}

// ---------- La pasarela ----------

let contadorTarjeta = 0;
const idTarjeta = () => `cdss-${Date.now().toString(36)}-${++contadorTarjeta}`;

export const pasarelaIA = {
  /**
   * Estructura una transcripción de consulta en nota SOAP + acciones detectadas.
   * (Motor de plantillas/patrones; sustituible por LLM on-premise en la pasarela.)
   */
  /**
   * A-06-1 / B-03-1 · Estructura la transcripción en nota SOAP. Los códigos
   * diagnósticos salen del servicio de TERMINOLOGÍA del núcleo (N-6, catálogo
   * CIE-10 completo en español — G-11 cerrado), no de una tabla de demo:
   * sugerencias deterministas y explicables (cada código lleva las palabras
   * que lo dispararon), SIEMPRE a revisar por el profesional antes de firmar.
   */
  async estructurarNota(transcripcion: string): Promise<NotaEstructurada> {
    const t = transcripcion.trim();
    await cargarCIE10(); // perezoso: solo descarga el catálogo la primera vez
    const codigos = sugerirDesdeTexto(t, 4);

    const acciones: DeteccionAccion[] = [];
    for (const p of PATRONES_ACCION) {
      const m = t.match(p.re);
      if (m) acciones.push({ tipo: p.tipo, detalle: p.detalle(m), fragmento: frasesQueContienen(t, p.re) || m[0] });
    }

    // Separación heurística S/O: lo que dice el paciente (refiere, cuenta, dolor,
    // desde hace) vs. lo explorado/medido. Es una demo honesta: el borrador
    // SIEMPRE pasa por revisión del médico antes de firmarse.
    const frases = t.split(/(?<=[.!?])\s+|\n+/).filter(Boolean);
    const esObjetivo = /explorac|auscult|palp|tensi[oó]n\s+\d|ta\s+\d|satur|frecuencia|temperatura|\d+\s?(mmhg|lpm|mg\/dl|kg|ºc|°c)/i;
    const subjetivo = frases.filter((f) => !esObjetivo.test(f)).join(" ");
    const objetivo = frases.filter((f) => esObjetivo.test(f)).join(" ");

    return {
      subjetivo: subjetivo || "(revisar: no se identificó relato del paciente)",
      objetivo: objetivo || "(revisar: no se identificaron hallazgos exploratorios)",
      valoracion: codigos.length
        ? "Impresión diagnóstica sugerida: " + codigos.map((c) => `${c.display} (${c.code})`).join("; ") + ". REVISAR."
        : "(revisar: sin impresión diagnóstica sugerida)",
      plan: acciones.length
        ? "Acciones mencionadas en consulta: " + acciones.map((a) => a.detalle).join("; ") + "."
        : "(revisar: completar plan)",
      codigosCIESugeridos: codigos,
      accionesDetectadas: acciones,
    };
  },

  /** Evalúa la seguridad de la medicación: interacciones activas + tratamientos +2 años. */
  evaluarMedicacion(medicaciones: MedicationRequest[]): TarjetaCDSS[] {
    const tarjetas: TarjetaCDSS[] = [];
    const activas = medicaciones.filter((m) => m.status === "active");

    for (const regla of INTERACCIONES) {
      const medA = activas.find((m) => regla.a.test(m.medicationCodeableConcept.text ?? ""));
      const medB = activas.find((m) => regla.b.test(m.medicationCodeableConcept.text ?? ""));
      if (medA && medB) {
        tarjetas.push({
          id: idTarjeta(),
          claveRegla: `interaccion:${[medA.id, medB.id].sort().join("+")}`,
          medicacionesImplicadas: [medA.id, medB.id],
          resumen: `Interacción: ${medA.medicationCodeableConcept.text} + ${medB.medicationCodeableConcept.text}`,
          detalle: regla.detalle,
          indicator: regla.indicator,
          fuente: "Reglas demo basadas en criterios STOPP/START v3 y fichas técnicas AEMPS (lista no exhaustiva)",
        });
      }
    }

    const dosAnos = Date.now() - 2 * 365 * 24 * 3600 * 1000;
    for (const m of activas) {
      if (m.authoredOn && new Date(m.authoredOn).getTime() < dosAnos) {
        tarjetas.push({
          id: idTarjeta(),
          claveRegla: `larga-duracion:${m.id}`,
          medicacionesImplicadas: [m.id],
          resumen: `Tratamiento de larga duración (+2 años): ${m.medicationCodeableConcept.text}`,
          detalle: `Prescrito el ${m.authoredOn.slice(0, 10)}. Valorar en esta visita si sigue indicado (revisión de tratamientos de larga duración — transversal Ext. 1).`,
          indicator: "info",
          fuente: "Regla RSNA 'revisión +2 años' (doc. Extensiones IA CAP) alineada con criterios STOPP/START",
        });
      }
    }
    return tarjetas;
  },

  /** Evalúa una observación RPM contra umbrales abiertos. Devuelve nivel + motivo explicable. */
  evaluarObservacion(obs: Observation, historicas: Observation[]): EvaluacionUmbral {
    const codigo = obs.code.coding?.[0]?.code ?? obs.code.text ?? "";
    const v = obs.valueQuantity?.value;

    // Peso (ICC): +2 kg en 48-72 h → alerta (regla clínica abierta de guías de IC, ver GAPS G-4).
    if (codigo === "29463-7" && v !== undefined) {
      const previas = historicas
        .filter((o) => o.code.coding?.[0]?.code === "29463-7" && o.id !== obs.id && o.effectiveDateTime)
        .sort((a, b) => (b.effectiveDateTime ?? "").localeCompare(a.effectiveDateTime ?? ""));
      const hace72h = Date.now() - 72 * 3600 * 1000;
      const base = previas.filter((o) => new Date(o.effectiveDateTime!).getTime() >= hace72h).pop() ?? previas[0];
      if (base?.valueQuantity?.value !== undefined) {
        const delta = v - base.valueQuantity.value;
        if (delta >= 2) return { nivel: "alerta", motivo: `Ganancia de ${delta.toFixed(1)} kg en ≤72 h (umbral IC: ≥2 kg)`, fuente: "Regla abierta de autocontrol de peso en insuficiencia cardíaca (guías ESC/SEC)" };
        if (delta >= 1) return { nivel: "aviso", motivo: `Ganancia de ${delta.toFixed(1)} kg en ≤72 h`, fuente: "Regla abierta de autocontrol de peso en IC" };
      }
      return { nivel: "normal", motivo: "Peso estable", fuente: "Regla abierta de autocontrol de peso en IC" };
    }

    // SpO2: bandas NEWS2 (≤91 = 3 puntos → alerta; 92-93 = 2 → aviso; 94-95 = 1 → aviso).
    if (codigo === "59408-5" && v !== undefined) {
      if (v <= 91) return { nivel: "alerta", motivo: `SpO₂ ${v}% (banda NEWS2 de 3 puntos)`, fuente: "NEWS2 (Royal College of Physicians)" };
      if (v <= 95) return { nivel: "aviso", motivo: `SpO₂ ${v}% (banda NEWS2 de 1-2 puntos)`, fuente: "NEWS2 (Royal College of Physicians)" };
      return { nivel: "normal", motivo: `SpO₂ ${v}% en rango`, fuente: "NEWS2" };
    }

    // Frecuencia cardíaca: bandas NEWS2.
    if (codigo === "8867-4" && v !== undefined) {
      if (v <= 40 || v >= 131) return { nivel: "alerta", motivo: `FC ${v} lpm (banda NEWS2 de 3 puntos)`, fuente: "NEWS2" };
      if (v <= 50 || v >= 91) return { nivel: "aviso", motivo: `FC ${v} lpm fuera de banda basal NEWS2`, fuente: "NEWS2" };
      return { nivel: "normal", motivo: `FC ${v} lpm en rango`, fuente: "NEWS2" };
    }

    // Glucemia capilar: rangos orientativos abiertos (ADA Standards of Care).
    if (codigo === "2339-0" && v !== undefined) {
      if (v < 54 || v > 250) return { nivel: "alerta", motivo: `Glucemia ${v} mg/dL fuera de rango de seguridad`, fuente: "Rangos abiertos ADA Standards of Care" };
      if (v < 70 || v > 180) return { nivel: "aviso", motivo: `Glucemia ${v} mg/dL fuera de objetivo`, fuente: "Rangos abiertos ADA Standards of Care" };
      return { nivel: "normal", motivo: `Glucemia ${v} mg/dL en objetivo`, fuente: "ADA Standards of Care" };
    }

    // Tensión arterial (componentes sist/diast).
    const sist = obs.component?.find((c) => c.code.coding?.[0]?.code === "8480-6")?.valueQuantity?.value;
    const diast = obs.component?.find((c) => c.code.coding?.[0]?.code === "8462-4")?.valueQuantity?.value;
    if (sist !== undefined && diast !== undefined) {
      if (sist >= 180 || diast >= 110 || sist <= 90) return { nivel: "alerta", motivo: `TA ${sist}/${diast} mmHg fuera de rango de seguridad`, fuente: "Bandas NEWS2 + guías ESC/ESH abiertas" };
      if (sist >= 140 || diast >= 90) return { nivel: "aviso", motivo: `TA ${sist}/${diast} mmHg por encima de objetivo`, fuente: "Guías ESC/ESH abiertas" };
      return { nivel: "normal", motivo: `TA ${sist}/${diast} mmHg en objetivo`, fuente: "Guías ESC/ESH" };
    }

    return { nivel: "normal", motivo: "Sin regla específica para esta métrica (revisar manualmente)", fuente: "—" };
  },

  /**
   * B-03-2 · NEWS2 AGREGADO (National Early Warning Score 2, Royal College of
   * Physicians — el MISMO estándar abierto de G-4, ahora con la puntuación
   * total de la escala completa para la planta hospitalaria).
   * Escala 1 de SpO₂ y supuesto de aire ambiente (el O₂ suplementario se
   * declara como limitación en `faltan` si no hay dato). Bandas oficiales:
   * 0-4 baja · 5-6 (o un parámetro a 3) media · ≥7 alta.
   */
  calcularNEWS2(observaciones: Observation[]): {
    total: number;
    banda: "baja" | "media" | "alta";
    detalle: string[];
    faltan: string[];
  } {
    // La más reciente de cada métrica (las listas del repositorio ya vienen ordenadas).
    const ultima = (codigo: string) =>
      observaciones.find((o) => o.code.coding?.[0]?.code === codigo || o.code.text === codigo);

    const detalle: string[] = [];
    const faltan: string[] = [];
    let total = 0;
    let algunTres = false;

    const puntuar = (nombre: string, valor: number | undefined, bandas: [number, (v: number) => boolean][]) => {
      if (valor === undefined) { faltan.push(nombre); return; }
      for (const [puntos, cumple] of bandas) {
        if (cumple(valor)) {
          total += puntos;
          if (puntos === 3) algunTres = true;
          detalle.push(`${nombre} ${valor} → ${puntos} pt`);
          return;
        }
      }
    };

    puntuar("Frecuencia respiratoria", ultima("9279-1")?.valueQuantity?.value, [
      [3, (v) => v <= 8 || v >= 25], [2, (v) => v >= 21], [1, (v) => v <= 11], [0, () => true],
    ]);
    puntuar("SpO₂", ultima("59408-5")?.valueQuantity?.value, [
      [3, (v) => v <= 91], [2, (v) => v <= 93], [1, (v) => v <= 95], [0, () => true],
    ]);
    puntuar("Temperatura", ultima("8310-5")?.valueQuantity?.value, [
      [3, (v) => v <= 35], [2, (v) => v >= 39.1], [1, (v) => v <= 36 || v >= 38.1], [0, () => true],
    ]);
    const ta = ultima("85354-9") ?? observaciones.find((o) => o.component?.some((c) => c.code.coding?.[0]?.code === "8480-6"));
    puntuar("TA sistólica", ta?.component?.find((c) => c.code.coding?.[0]?.code === "8480-6")?.valueQuantity?.value, [
      [3, (v) => v <= 90 || v >= 220], [2, (v) => v <= 100], [1, (v) => v <= 110], [0, () => true],
    ]);
    puntuar("Frecuencia cardíaca", ultima("8867-4")?.valueQuantity?.value, [
      [3, (v) => v <= 40 || v >= 131], [2, (v) => v >= 111], [1, (v) => v <= 50 || v >= 91], [0, () => true],
    ]);
    // Nivel de consciencia (ACVPU): A = 0; C/V/P/U = 3.
    const acvpu = ultima("Nivel de consciencia (ACVPU)")?.note?.[0]?.text?.trim().toUpperCase();
    if (!acvpu) faltan.push("Nivel de consciencia (ACVPU)");
    else if (acvpu !== "A") { total += 3; algunTres = true; detalle.push(`ACVPU ${acvpu} → 3 pt`); }
    else detalle.push("ACVPU A → 0 pt");
    if (!observaciones.some((o) => /ox[ií]geno suplementario/i.test(o.code.text ?? ""))) {
      faltan.push("O₂ suplementario (se asume aire ambiente)");
    }

    const banda = total >= 7 ? "alta" : total >= 5 || algunTres ? "media" : "baja";
    return { total, banda, detalle, faltan };
  },

  /**
   * Sugiere prioridad de derivación: 3 estadios — ordinaria/preferente/urgente,
   * mapeados 1:1 a FHIR request-priority (routine/urgent/asap). D-9, GAPS G-3.
   * "stat" queda deliberadamente fuera: es riesgo vital inmediato (lo usa NEWS2
   * en PanelPlanta.tsx), no aplica a una derivación diferida — eso sería el
   * circuito de urgencias (PVII-8), fuera de alcance de esta escala.
   * Devuelve también el "porqué" (explicabilidad exigible, AI Act art. 13).
   */
  priorizarDerivacion(entrada: {
    motivo: string;
    sospechaMaligna: boolean;
    dolorIncapacitante: boolean;
    deterioroProgresivo: boolean;
    edad?: number;
  }): { priority: "asap" | "urgent" | "routine"; etiqueta: string; porque: string[] } {
    const porque: string[] = [];
    let puntos = 0;
    if (entrada.sospechaMaligna) { puntos += 3; porque.push("Sospecha de malignidad declarada (+3)"); }
    if (entrada.deterioroProgresivo) { puntos += 2; porque.push("Deterioro progresivo (+2)"); }
    if (entrada.dolorIncapacitante) { puntos += 1; porque.push("Dolor incapacitante (+1)"); }
    if ((entrada.edad ?? 0) >= 75) { puntos += 1; porque.push("Edad ≥75 años (+1)"); }
    if (/p[eé]rdida de peso|sangrado|s[ií]ncope|d[eé]ficit neurol[oó]gico/i.test(entrada.motivo)) {
      puntos += 2; porque.push("Señal de alarma en el motivo (+2)");
    }
    if (porque.length === 0) porque.push("Sin criterios de priorización elevada");
    if (puntos >= 3) return { priority: "asap", etiqueta: "Urgente", porque };
    if (puntos >= 1) return { priority: "urgent", etiqueta: "Preferente", porque };
    return { priority: "routine", etiqueta: "Ordinaria", porque };
  },

  /**
   * AP-13 (A-13-1) · Redacta el VOLANTE ENRIQUECIDO de una derivación a partir
   * de la HC: motivo + problemas activos + medicación + últimos datos + pruebas
   * ya pedidas. Ataca el nudo D-2 del mapa ("volante de 1-2 palabras": el
   * especialista recibe al paciente sin contexto → duplicidades). Es un motor
   * de plantilla determinista tras la pasarela; sustituible por LLM on-premise.
   */
  redactarVolante(datos: {
    paciente: string;
    edad?: number;
    especialidad: string;
    motivo: string;
    prioridadEtiqueta: string;
    problemasActivos: string[];
    medicacionActiva: string[];
    ultimosDatos: string[];
    pruebasPedidas: string[];
  }): string {
    return [
      `VOLANTE DE DERIVACIÓN → ${datos.especialidad.toUpperCase()}`,
      ``,
      `Paciente: ${datos.paciente}${datos.edad !== undefined ? ` · ${datos.edad} años` : ""}`,
      `Prioridad firmada: ${datos.prioridadEtiqueta}`,
      ``,
      `Motivo de la derivación: ${datos.motivo || "(sin motivo registrado — REVISAR)"}`,
      `Problemas activos: ${datos.problemasActivos.join("; ") || "ninguno registrado"}.`,
      `Medicación activa: ${datos.medicacionActiva.join("; ") || "sin medicación activa"}.`,
      `Últimos datos relevantes: ${datos.ultimosDatos.join("; ") || "sin datos recientes"}.`,
      `Pruebas ya solicitadas/realizadas: ${datos.pruebasPedidas.join("; ") || "ninguna registrada"} (evitar duplicidades).`,
    ].join("\n");
  },

  /**
   * B-05-3 · RIESGO DE INGRESO/REINGRESO en crónicos (activación del anclaje
   * declarado en el manifiesto de la Ext. 2 — la implementación vive AQUÍ, en
   * el núcleo, y la consumen las extensiones sin duplicarla).
   *
   * Modelo: índice LACE (van Walraven et al., CMAJ 2010 — publicado en
   * literatura de acceso abierto; GAPS G-20): L estancia + A ingreso urgente +
   * C comorbilidad (pesos tipo Charlson sobre los códigos CIE-10 activos) +
   * E visitas a urgencias en 6 meses. Determinista y EXPLICABLE: cada punto
   * lleva su porqué. Es una escala de cribado, no un modelo ML (eso es N-3):
   * la puntuación SEÑALA, el médico decide.
   */
  estimarRiesgoIngreso(entrada: {
    diasEstancia: number;
    ingresoUrgente: boolean;
    /** Códigos CIE-10 de los problemas ACTIVOS del paciente (p. ej. "I50.9"). */
    codigosCIEActivos: string[];
    visitasUrgencias6m: number;
  }): { puntos: number; banda: "bajo" | "moderado" | "alto"; porque: string[]; fuente: string } {
    const porque: string[] = [];
    let puntos = 0;

    // L · Length of stay (bandas oficiales del índice).
    const d = Math.max(0, Math.floor(entrada.diasEstancia));
    const l = d < 1 ? 0 : d === 1 ? 1 : d === 2 ? 2 : d === 3 ? 3 : d <= 6 ? 4 : d <= 13 ? 5 : 7;
    puntos += l;
    porque.push(`L · Estancia de ${d} día(s) (+${l})`);

    // A · Acuity (ingreso urgente por urgencias).
    if (entrada.ingresoUrgente) { puntos += 3; porque.push("A · Ingreso urgente vía urgencias (+3)"); }
    else porque.push("A · Ingreso programado (+0)");

    // C · Comorbidity: pesos tipo Charlson sobre prefijos CIE-10 (subconjunto
    // demo declarado, tabla abierta — no exhaustivo, igual que G-6).
    let charlson = 0;
    const vistas = new Set<string>();
    for (const codigo of entrada.codigosCIEActivos) {
      const c = codigo.toUpperCase();
      const regla = COMORBILIDADES_CHARLSON.find((r) => r.prefijos.some((p) => c.startsWith(p)));
      if (regla && !vistas.has(regla.nombre)) {
        vistas.add(regla.nombre);
        charlson += regla.peso;
        porque.push(`C · ${regla.nombre} (Charlson +${regla.peso})`);
      }
    }
    const cPuntos = charlson === 0 ? 0 : charlson === 1 ? 1 : charlson === 2 ? 2 : charlson === 3 ? 3 : 5;
    puntos += cPuntos;
    porque.push(`C · Índice de comorbilidad ${charlson} → +${cPuntos}`);

    // E · Emergency: visitas a urgencias en los últimos 6 meses (tope 4).
    const e = Math.min(4, Math.max(0, entrada.visitasUrgencias6m));
    puntos += e;
    porque.push(`E · ${entrada.visitasUrgencias6m} visita(s) a urgencias en 6 meses (+${e})`);

    const banda = puntos >= 10 ? "alto" : puntos >= 5 ? "moderado" : "bajo";
    return { puntos, banda, porque, fuente: "Índice LACE (van Walraven et al., CMAJ 2010) + pesos de comorbilidad tipo Charlson — escala de cribado, no diagnóstica" };
  },

  /**
   * B-05-1 · Redacta el borrador del INFORME DE ALTA a partir del episodio.
   * Estructura: contenido mínimo del informe clínico de alta del SNS
   * (RD 1093/2010, norma pública española — GAPS G-19). Motor de plantilla
   * determinista tras la pasarela (sustituible por LLM on-premise, D-5);
   * nace como DocumentReference `preliminary` y NO existe en la historia
   * hasta la firma del médico (patrón DOC, regla de oro).
   */
  redactarInformeAlta(datos: {
    paciente: string;
    edad?: number;
    cama?: string;
    fechaIngreso?: string;
    motivoIngreso: string;
    tipoIngreso: string; // 'urgente' | 'programado'
    problemasActivos: { texto: string; codigo?: string }[];
    ultimasConstantes: string[];
    evolucion: string[]; // notas firmadas del episodio (resumen)
    medicacionAlAlta: string[];
    riesgoReingreso: { puntos: number; banda: string; porque: string[] };
  }): string {
    const f = (iso?: string) => (iso ? new Date(iso).toLocaleDateString("es-ES") : "—");
    return [
      `INFORME CLÍNICO DE ALTA (borrador IA — REVISAR Y FIRMAR)`,
      `Estructura: contenido mínimo RD 1093/2010 (informe clínico de alta del SNS).`,
      ``,
      `1 · DATOS DEL PACIENTE Y DEL EPISODIO`,
      `Paciente: ${datos.paciente}${datos.edad !== undefined ? ` · ${datos.edad} años` : ""}${datos.cama ? ` · ${datos.cama}` : ""}`,
      `Fecha de ingreso: ${f(datos.fechaIngreso)} · Tipo de ingreso: ${datos.tipoIngreso} · Fecha de alta: ${new Date().toLocaleDateString("es-ES")}`,
      ``,
      `2 · MOTIVO DE INGRESO`,
      datos.motivoIngreso || "(REVISAR: sin motivo registrado)",
      ``,
      `3 · DIAGNÓSTICOS (CIE-10)`,
      ...(datos.problemasActivos.length
        ? datos.problemasActivos.map((p) => `- ${p.texto}${p.codigo ? ` (${p.codigo})` : ""}`)
        : ["(REVISAR: sin diagnósticos activos registrados)"]),
      ``,
      `4 · EVOLUCIÓN Y COMENTARIOS`,
      ...(datos.evolucion.length ? datos.evolucion.map((e) => `- ${e}`) : ["(REVISAR: redactar evolución del episodio)"]),
      `Últimas constantes: ${datos.ultimasConstantes.join("; ") || "sin constantes recientes"}.`,
      ``,
      `5 · TRATAMIENTO AL ALTA (conciliar con medicación previa)`,
      ...(datos.medicacionAlAlta.length ? datos.medicacionAlAlta.map((m) => `- ${m}`) : ["(REVISAR: sin medicación activa registrada)"]),
      ``,
      `6 · RECOMENDACIONES Y SEGUIMIENTO`,
      `Riesgo de reingreso a 30 días (índice LACE): ${datos.riesgoReingreso.puntos} puntos · banda ${datos.riesgoReingreso.banda.toUpperCase()}.`,
      ...datos.riesgoReingreso.porque.map((p) => `  · ${p}`),
      datos.riesgoReingreso.banda === "alto"
        ? `[REVISAR: riesgo ALTO — valorar contacto con AP en 48-72 h y plan de seguimiento reforzado antes de firmar.]`
        : `[REVISAR: completar recomendaciones, signos de alarma y citas de seguimiento.]`,
    ].join("\n");
  },

  /**
   * AP-13 (A-13-2/A-13-3 parcial) · Revisión de CALIDAD del volante antes de
   * tramitarlo: comprobaciones deterministas y explicables. Si falla alguna
   * obligatoria, la tramitación puede devolverlo al médico — la decisión es
   * humana, la IA solo señala.
   */
  revisarCalidadVolante(v: { motivo?: string; especialidad?: string; prioridad?: string; tieneVolanteEnriquecido: boolean }): {
    apta: boolean;
    comprobaciones: { texto: string; ok: boolean; obligatoria: boolean }[];
  } {
    const comprobaciones = [
      { texto: "Especialidad de destino indicada", ok: Boolean(v.especialidad?.trim()), obligatoria: true },
      { texto: "Motivo clínico presente y descriptivo (≥15 caracteres)", ok: (v.motivo?.trim().length ?? 0) >= 15, obligatoria: true },
      { texto: "Prioridad firmada por el médico", ok: Boolean(v.prioridad), obligatoria: true },
      { texto: "Volante enriquecido con contexto de la HC adjunto", ok: v.tieneVolanteEnriquecido, obligatoria: false },
    ];
    return { apta: comprobaciones.every((c) => c.ok || !c.obligatoria), comprobaciones };
  },

  /**
   * Ext. 6 (H-6) · B-06-5 / C-10 · Dossier automático de INTERCONSULTA.
   *
   * El Mapa Maestro describe la interconsulta virtual asistida así: "la IA
   * genera un dossier preelaborado (analíticas, medicación activa,
   * comorbilidades, informes previos) y determina la urgencia; se envía como
   * consulta asincrónica y el receptor la ve en cola priorizada" — es el
   * patrón Advice & Guidance del NHS e-RS (GAPS G-21). Esta función COMPILA
   * el dossier de forma determinista (agrega lo registrado, no inventa nada)
   * y SUGIERE una prioridad explicable; quien firma la prioridad final es el
   * profesional (D-16: la IA propone, el humano decide).
   */
  compilarDossierInterconsulta(datos: {
    paciente: string;
    edad?: number;
    problemasActivos: { texto: string; codigo?: string }[];
    medicacionActiva: string[];
    ultimasConstantes: string[];
    informesPrevios: string[]; // documentos firmados del paciente (título · fecha)
    /** Si el paciente está ingresado: riesgo LACE ya calculado por el núcleo (G-20). */
    riesgoReingreso?: { puntos: number; banda: string };
    /** Si hay constantes de planta: NEWS2 agregado (G-4). */
    news2?: { total: number; banda: string };
  }): { dossier: string; prioridadSugerida: "routine" | "urgent"; porque: string[] } {
    const porque: string[] = [];
    let urgente = false;
    if (datos.news2 && datos.news2.banda === "alta") { urgente = true; porque.push(`NEWS2 ${datos.news2.total} en banda ALTA`); }
    if (datos.riesgoReingreso?.banda === "alto") { urgente = true; porque.push(`Riesgo de reingreso ALTO (LACE ${datos.riesgoReingreso.puntos})`); }
    if (!urgente) porque.push("Sin señales de gravedad en lo registrado (NEWS2/LACE): prioridad ordinaria, plazo orientativo 48 h");
    else porque.push("Plazo orientativo de respuesta: 24 h");

    const dossier = [
      `DOSSIER DE INTERCONSULTA (compilado automáticamente — agrega lo registrado, no sustituye la HC)`,
      `Paciente: ${datos.paciente}${datos.edad !== undefined ? ` · ${datos.edad} años` : ""}`,
      ``,
      `· Problemas activos (CIE-10): ${datos.problemasActivos.length ? datos.problemasActivos.map((p) => `${p.texto}${p.codigo ? ` (${p.codigo})` : ""}`).join("; ") : "ninguno registrado"}`,
      `· Medicación activa: ${datos.medicacionActiva.length ? datos.medicacionActiva.join("; ") : "sin medicación activa"}`,
      `· Últimas constantes: ${datos.ultimasConstantes.length ? datos.ultimasConstantes.join(" · ") : "sin constantes registradas"}`,
      datos.news2 ? `· NEWS2 agregado: ${datos.news2.total} (banda ${datos.news2.banda})` : "",
      datos.riesgoReingreso ? `· Riesgo de reingreso (LACE, G-20): ${datos.riesgoReingreso.puntos} puntos · banda ${datos.riesgoReingreso.banda}` : "",
      `· Informes previos firmados: ${datos.informesPrevios.length ? datos.informesPrevios.join(" | ") : "ninguno"}`,
    ].filter(Boolean).join("\n");

    return { dossier, prioridadSugerida: urgente ? "urgent" : "routine", porque };
  },
};
