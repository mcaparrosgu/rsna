/**
 * NÚCLEO · Utilidades FHIR: pequeñas funciones que evitan repetir código
 * al crear y leer recursos.
 */
import type { Extension, Reference, RecursoRSNA } from "./tipos";
import { EXT } from "./tipos";

let contador = 0;

/** Id único legible: tipo + tiempo + contador. Suficiente para el prototipo local. */
export function nuevoId(prefijo: string): string {
  contador += 1;
  return `${prefijo}-${Date.now().toString(36)}-${contador}`;
}

export function ref(recurso: RecursoRSNA | { resourceType: string; id: string }, display?: string): Reference {
  return { reference: `${recurso.resourceType}/${recurso.id}`, display };
}

export function refDe(tipo: string, id: string, display?: string): Reference {
  return { reference: `${tipo}/${id}`, display };
}

export function idDeReferencia(r?: Reference): string | undefined {
  return r?.reference?.split("/")[1];
}

export function ahora(): string {
  return new Date().toISOString();
}

/** Lee el valor de una extensión RSNA por url. */
export function leerExt(recurso: { extension?: Extension[] }, url: string): string | undefined {
  return recurso.extension?.find((e) => e.url === url)?.valueString;
}

/** Añade/reemplaza una extensión RSNA. Devuelve el mismo recurso (mutado) para encadenar. */
export function ponerExt<T extends { extension?: Extension[] }>(recurso: T, url: string, valor: string): T {
  recurso.extension = (recurso.extension ?? []).filter((e) => e.url !== url);
  recurso.extension.push({ url, valueString: valor });
  return recurso;
}

/** ¿Este recurso lo generó la IA y sigue sin firmar? */
export function esBorradorDeIA(recurso: { extension?: Extension[] }): boolean {
  return leerExt(recurso, EXT.ORIGEN) === "ia" && !leerExt(recurso, EXT.DECISION_HUMANA);
}

export function fechaCorta(iso?: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return d.toLocaleDateString("es-ES", { day: "2-digit", month: "short", year: "numeric" });
}

export function fechaHora(iso?: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return d.toLocaleString("es-ES", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function edad(birthDate?: string): number | undefined {
  if (!birthDate) return undefined;
  const n = new Date(birthDate);
  const hoy = new Date();
  let e = hoy.getFullYear() - n.getFullYear();
  if (hoy.getMonth() < n.getMonth() || (hoy.getMonth() === n.getMonth() && hoy.getDate() < n.getDate())) e -= 1;
  return e;
}

export function nombreDe(p?: { name?: { text?: string; given?: string[]; family?: string }[] }): string {
  const n = p?.name?.[0];
  if (!n) return "(sin nombre)";
  return n.text ?? [n.given?.join(" "), n.family].filter(Boolean).join(" ");
}
