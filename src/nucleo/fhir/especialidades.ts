/**
 * NÚCLEO · Catálogo de especialidades hospitalarias (Ext. 6, H-6/B-06).
 *
 * LISTA ABIERTA, no cerrada (regla de la Ext. 6): el catálogo cubre las
 * especialidades MIR más habituales para que el selector no arranque vacío,
 * pero cualquier pantalla que lo use debe aceptar también texto libre
 * ("otra…"), y la especialidad efectiva de cada profesional viaja en su
 * PractitionerRole.code — un campo estándar FHIR — no en este array.
 * Añadir una especialidad = añadir una línea (o ni eso: basta escribirla).
 *
 * En producción, este catálogo se sustituye por el nomenclátor oficial de
 * especialidades en Ciencias de la Salud (RD 589/2022) vía N-6/N-8; aquí es
 * un subconjunto declarado, misma disciplina de honestidad que G-6/G-11.
 */
export const ESPECIALIDADES: string[] = [
  "traumatologia",
  "cardiologia",
  "neurologia",
  "neumologia",
  "digestivo",
  "endocrinologia",
  "nefrologia",
  "reumatologia",
  "dermatologia",
  "oftalmologia",
  "otorrinolaringologia",
  "urologia",
  "ginecologia",
  "oncologia",
  "hematologia",
  "geriatria",
  "psiquiatria",
  "cirugia-general",
  "anestesiologia",
  "rehabilitacion",
  "medicina-interna",
];

/** Normaliza texto libre para comparar/enrutar ("Traumatología " → "traumatologia"). */
export function normalizarEspecialidad(texto: string): string {
  return texto
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, "-");
}

/** Etiqueta legible para la interfaz ("traumatologia" → "Traumatología" no — sin tildes inversas; capitaliza y separa). */
export function etiquetaEspecialidad(clave: string): string {
  const texto = clave.replace(/-/g, " ");
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}
