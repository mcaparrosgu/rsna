/**
 * NÚCLEO · Terminología clínica (capacidad N-6) — cierra el hueco G-11.
 *
 * Sustituye la tabla PATRONES_CIE de demostración (8 patrones) por un servicio
 * de terminología con la clasificación COMPLETA: 39.877 códigos CIE-10 con
 * descripción oficial en español y capítulo.
 *
 * FUENTE Y LICENCIA (regla del proyecto: solo fuentes abiertas, nunca bases
 * de datos comerciales):
 * - Catálogo oficial CIE-10 MINSAL/DEIS v2018 (la CIE-10 de la OMS en español,
 *   publicada como dato abierto por el Estado de Chile), redistribuido bajo
 *   licencia MIT por el paquete `ciecl` (Data Science for Public Health Group,
 *   Universidad de Chile). Ver GAPS G-11 y DECISIONES D-28.
 * - NOTA HONESTA sobre CIE-10-ES: la CIE-10-ES del Ministerio de Sanidad (la
 *   adaptación española de ICD-10-CM que usa la codificación hospitalaria del
 *   SNS) se descarga de eCIEmaps, que NO es accesible desde el entorno de
 *   construcción de este prototipo. Este servicio es AGNÓSTICO del catálogo:
 *   cuando se disponga de los ficheros oficiales de eCIEmaps, basta convertirlos
 *   al mismo JSON (ver `FormatoCatalogo`) y depositarlo en `datos/` — la
 *   búsqueda, el índice y las extensiones no cambian.
 *
 * Diseño:
 * - Carga PEREZOSA: el catálogo (~4,7 MB, chunk propio de Vite) solo se
 *   descarga al usarse por primera vez y queda cacheado por la PWA. Se cumple
 *   D-11: es un recurso propio empaquetado, nada de terceros en ejecución.
 * - Búsqueda EXPLICABLE (AI Act art. 13, misma disciplina que el resto de la
 *   pasarela): cada sugerencia lleva las palabras del texto que la dispararon.
 *   Motor determinista: índice invertido por prefijos normalizados (sin
 *   acentos, raíz de 5 letras para tolerar flexiones: "lumbar"/"lumbago").
 */

export interface EntradaCIE {
  code: string;
  display: string;
  capitulo: string;
}

export interface SugerenciaCIE extends EntradaCIE {
  /** Palabras del texto libre que dispararon esta sugerencia (explicabilidad). */
  porque: string[];
}

/** Forma del JSON de catálogo. El de CIE-10-ES (eCIEmaps) debe convertirse a esta misma forma. */
interface FormatoCatalogo {
  fuente: string;
  sistema: string; // p. ej. http://hl7.org/fhir/sid/icd-10
  capitulos: string[];
  codigos: [string, string, number][]; // [codigo, descripcion, índice de capítulo]
}

// ---------- Normalización ----------

const STOPWORDS = new Set([
  "de", "del", "la", "las", "el", "los", "un", "una", "unos", "unas", "y", "o", "u", "en", "con", "sin",
  "por", "para", "que", "no", "a", "al", "se", "su", "sus", "como", "mas", "más", "otras", "otros", "otro", "otra",
  "tipo", "debido", "debida", "parte", "sitio", "lugar", "especificado", "especificada", "clasificado", "clasificada",
  "hace", "desde", "refiere", "paciente", "consulta", "control", "semanas", "dias", "días",
  // Nombres de ESPECIALIDAD: aparecen en las notas ("derivo a traumatología") pero
  // no son diagnósticos — sin esto, "traumatología" sugiere "Traumatismo".
  "traumatologia", "cardiologia", "dermatologia", "neurologia", "ginecologia", "oftalmologia",
  "urologia", "psiquiatria", "reumatologia", "hematologia", "oncologia", "neumologia",
  "endocrinologia", "digestivo", "pediatria", "otorrinolaringologia", "enfermeria",
]);

/** Sinónimos/abreviaturas clínicas frecuentes → término del catálogo. Lista corta y DECLARADA (transparencia). */
const SINONIMOS: Record<string, string[]> = {
  hta: ["hipertension", "esencial", "primaria"],
  dm: ["diabetes", "mellitus"],
  dm2: ["diabetes", "mellitus", "insulinodependiente"], // OMS: E11 "no insulinodependiente"
  epoc: ["pulmonar", "obstructiva", "cronica"],
  ic: ["insuficiencia", "cardiaca"],
  itu: ["infeccion", "urinarias", "vias"],
  iam: ["infarto", "agudo", "miocardio"],
  acv: ["accidente", "cerebrovascular"],
  ivrs: ["infeccion", "respiratorias", "superiores", "vias"],
  // Pares léxicos reales del español clínico que la raíz de 6 letras no une:
  lumbar: ["lumbago"],
  lumbalgia: ["lumbago"],
  cadera: ["femur"], // el catálogo dice "cuello del fémur"
};

function normalizar(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

/**
 * Raíz de indexación: primeras 6 letras de la palabra normalizada (≥4 letras).
 * Calibrado con casos reales: con 5 letras colisionan pares como
 * "paracetamol"/"paracoccidioidomicosis" o "cardiaca"/"cardiomiopatía";
 * con 6 se separan, y los pares legítimos que la raíz ya no une
 * (lumbar/lumbago) se resuelven en SINONIMOS de forma declarada.
 */
function raiz(palabra: string): string | null {
  const p = normalizar(palabra).replace(/[^a-zñ]/g, "");
  if (p.length < 4 || STOPWORDS.has(p)) return null;
  return p.slice(0, 6);
}

/**
 * Compatibilidad léxica entre la palabra del texto y una palabra de la entrada
 * (segunda barrera tras la raíz de 6): prefijo común ADAPTATIVO a la longitud,
 * n = min(longitudes) − 2, acotado entre 5 y 9. Calibrado con pares reales:
 * separa hipertension/hipertelorismo (7 comunes, exige 9) y
 * paracetamol/paracoccidiosis, y mantiene diabetes/diabético (7 ≥ 6) y
 * edema/edemas (5 ≥ 5).
 */
function compatibles(a: string, b: string): boolean {
  const n = Math.max(5, Math.min(Math.min(a.length, b.length) - 2, 9));
  return a.slice(0, n) === b.slice(0, n);
}

function tokensDe(texto: string): string[] {
  const brutos = normalizar(texto).split(/[^a-zñ0-9]+/).filter(Boolean);
  const expandidos: string[] = [];
  for (const b of brutos) {
    if (SINONIMOS[b]) expandidos.push(...SINONIMOS[b]);
    else expandidos.push(b);
  }
  return expandidos;
}

// ---------- Estado del catálogo (carga perezosa, una sola vez) ----------

let catalogo: {
  entradas: EntradaCIE[];
  indice: Map<string, number[]>;
  raicesPorEntrada: string[][];
  palabrasPorEntrada: string[][]; // palabras significativas normalizadas (para validar compatibilidad léxica)
  fuente: string;
  sistema: string;
} | null = null;
let cargando: Promise<void> | null = null;

function indexar(datos: FormatoCatalogo): void {
  const entradas: EntradaCIE[] = datos.codigos.map(([code, display, cap]) => ({
    code,
    display,
    capitulo: datos.capitulos[cap] ?? "",
  }));
  const indice = new Map<string, number[]>();
  const raicesPorEntrada: string[][] = [];
  const palabrasPorEntrada: string[][] = [];
  entradas.forEach((e, i) => {
    const palabras = e.display.split(/[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+/).map(normalizar).filter((w) => w.length >= 4 && !STOPWORDS.has(w));
    palabrasPorEntrada.push(palabras);
    const raices = [...new Set(palabras.map(raiz).filter((r): r is string => Boolean(r)))];
    raicesPorEntrada.push(raices);
    for (const r of raices) {
      const lista = indice.get(r);
      if (lista) lista.push(i);
      else indice.set(r, [i]);
    }
  });
  catalogo = { entradas, indice, raicesPorEntrada, palabrasPorEntrada, fuente: datos.fuente, sistema: datos.sistema };
}

/** Carga el catálogo empaquetado (chunk perezoso). Idempotente. */
export function cargarCIE10(): Promise<void> {
  if (catalogo) return Promise.resolve();
  if (!cargando) {
    cargando = import("./datos/cie10-oms-es.json").then((m) => indexar((m.default ?? m) as FormatoCatalogo));
  }
  return cargando;
}

export function terminologiaPreparada(): boolean {
  return catalogo !== null;
}

export function fuenteTerminologia(): string {
  return catalogo?.fuente ?? "catálogo aún no cargado";
}

export function sistemaTerminologia(): string {
  return catalogo?.sistema ?? "http://hl7.org/fhir/sid/icd-10";
}

// ---------- Consultas ----------

/** Búsqueda exacta por código (admite con/sin punto, mayúsculas/minúsculas). */
export function codigoCIE10(codigo: string): EntradaCIE | undefined {
  if (!catalogo) return undefined;
  const buscado = codigo.trim().toUpperCase().replace(/\s+/g, "");
  return catalogo.entradas.find((e) => e.code === buscado || e.code.replace(".", "") === buscado.replace(".", ""));
}

/**
 * Búsqueda por texto para el selector manual (picker): todas las palabras
 * significativas deben aparecer en la descripción. Ordena por cobertura
 * (cuánta parte de la descripción queda explicada) y prefiere códigos
 * específicos (con subcategoría) sobre categorías de 3 caracteres.
 */
export function buscarCIE10(texto: string, limite = 8): EntradaCIE[] {
  if (!catalogo) return [];
  const raicesBusqueda = [...new Set(tokensDe(texto).map(raiz).filter((r): r is string => Boolean(r)))];
  if (!raicesBusqueda.length) return [];

  // Candidatos: entradas que contienen la raíz MENOS frecuente (poda barata).
  const listas = raicesBusqueda.map((r) => catalogo!.indice.get(r) ?? []);
  if (listas.some((l) => l.length === 0)) {
    // Alguna palabra no existe en el catálogo: relajamos a las que sí existen.
    const existentes = listas.filter((l) => l.length > 0);
    if (!existentes.length) return [];
    listas.length = 0;
    listas.push(...existentes);
  }
  const candidatos = listas.reduce((a, b) => (a.length <= b.length ? a : b));

  const palabrasBusqueda = tokensDe(texto).map(normalizar);
  const puntuados: { e: EntradaCIE; puntos: number }[] = [];
  for (const i of candidatos) {
    const raicesEntrada = catalogo.raicesPorEntrada[i];
    const coincidentes = raicesBusqueda.filter(
      (r) =>
        raicesEntrada.includes(r) &&
        catalogo!.palabrasPorEntrada[i].some((pe) => raiz(pe) === r && palabrasBusqueda.some((pt) => raiz(pt) === r && compatibles(pt, pe)))
    ).length;
    if (coincidentes < Math.min(raicesBusqueda.length, raicesEntrada.length)) continue; // exige todas las buscables presentes (o todas las de la entrada)
    const cobertura = coincidentes / raicesEntrada.length;
    const especifico = catalogo.entradas[i].code.includes(".") ? 0.05 : 0;
    puntuados.push({ e: catalogo.entradas[i], puntos: cobertura + especifico });
  }
  return puntuados.sort((a, b) => b.puntos - a.puntos || a.e.code.localeCompare(b.e.code)).slice(0, limite).map((p) => p.e);
}

/**
 * Sugerencia de códigos desde TEXTO LIBRE (la transcripción de la consulta).
 * Determinista y explicable: una entrada solo se sugiere si TODAS sus palabras
 * significativas aparecen en el texto (así "dolor" solo no sugiere media
 * clasificación), y devuelve qué palabras la dispararon. Los borradores pasan
 * SIEMPRE por revisión del profesional antes de firmarse (G-11, supervisión).
 */
export function sugerirDesdeTexto(textoLibre: string, limite = 4): SugerenciaCIE[] {
  if (!catalogo) return [];
  const tokens = tokensDe(textoLibre);
  const raicesTexto = new Map<string, string>(); // raíz → palabra original (para el "porqué")
  for (const t of tokens) {
    const r = raiz(t);
    if (r && !raicesTexto.has(r)) raicesTexto.set(r, t);
  }
  if (!raicesTexto.size) return [];

  const votos = new Map<number, Set<string>>(); // entrada → raíces coincidentes (validadas léxicamente)
  for (const [r, palabraTexto] of raicesTexto) {
    const pt = normalizar(palabraTexto);
    for (const i of catalogo.indice.get(r) ?? []) {
      // Validación léxica: alguna palabra real de la entrada debe ser compatible
      // con la palabra real del texto (no basta la raíz truncada).
      if (!catalogo.palabrasPorEntrada[i].some((pe) => raiz(pe) === r && compatibles(pt, pe))) continue;
      let s = votos.get(i);
      if (!s) votos.set(i, (s = new Set()));
      s.add(r);
    }
  }

  const sugerencias: { s: SugerenciaCIE; puntos: number }[] = [];
  for (const [i, coincidentes] of votos) {
    const raicesEntrada = catalogo.raicesPorEntrada[i];
    // Regla estricta: la descripción completa debe estar en el texto.
    if (coincidentes.size < raicesEntrada.length) continue;
    // Entradas cuya descripción se reduce a UNA sola palabra significativa
    // ("Dolor, no especificado", "Edema…"): solo se sugieren si esa palabra
    // tiene ≥6 letras — evita que "dolor" arrastre R52.9 a cada nota. El
    // profesional siempre puede añadirlas a mano desde el buscador.
    if (raicesEntrada.length === 1) {
      const palabras = catalogo.entradas[i].display.split(/[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+/).map(normalizar).filter((w) => w && !STOPWORDS.has(w));
      if (!palabras.some((w) => w.length >= 6)) continue;
    }
    const especifico = catalogo.entradas[i].code.includes(".") ? 0.5 : 0;
    sugerencias.push({
      s: {
        ...catalogo.entradas[i],
        porque: [...coincidentes].map((r) => raicesTexto.get(r) ?? r),
      },
      puntos: raicesEntrada.length + especifico, // más palabras coincidentes = sugerencia más informada
    });
  }

  // Nos quedamos con la mejor sugerencia por "familia" (3 primeros caracteres del
  // código) para no llenar la nota con diez variantes de lo mismo.
  const porFamilia = new Map<string, { s: SugerenciaCIE; puntos: number }>();
  for (const x of sugerencias.sort((a, b) => b.puntos - a.puntos)) {
    const fam = x.s.code.slice(0, 3);
    if (!porFamilia.has(fam)) porFamilia.set(fam, x);
  }
  return [...porFamilia.values()].sort((a, b) => b.puntos - a.puntos).slice(0, limite).map((x) => x.s);
}
