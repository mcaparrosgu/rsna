/**
 * NÚCLEO · Temas de color por usuario.
 *
 * Por qué existe (encargo de mejoras, punto 1): sesiones clínicas largas frente a
 * pantalla → paleta base NEUTRA de bajo estímulo, y personalización por perfil.
 *
 * Fuentes de inspiración (patrones, no código — ver GAPS G-12):
 * - Manual de diseño digital del NHS: fondo gris muy claro en lugar de blanco puro
 *   (recomendación de la British Dyslexia Association: texto oscuro sobre fondo
 *   claro PERO no blanco), texto gris-pizarra oscuro en lugar de negro puro, y
 *   contraste WCAG AA como mínimo en el texto.
 * - Sistema de diseño de Better (plataforma openEHR): paleta apta para daltonismo
 *   (el rojo/ámbar clínico se reserva para severidad, nunca para decoración) y
 *   tema oscuro pensado para turnos de noche / entornos con poca luz.
 *
 * La semántica clínica NO cambia con el tema: ámbar = propuesta de IA sin firmar,
 * rojo = crítico, verde = firmado/normal. Solo cambia el "ambiente" neutro.
 *
 * La preferencia es de INTERFAZ, no un dato clínico: se guarda en localStorage
 * con clave por profesional (no contamina el repositorio FHIR) — DECISIONES D-18.
 */

export interface TemaRSNA {
  id: string;
  nombre: string;
  descripcion: string;
}

export const TEMAS: TemaRSNA[] = [
  { id: "neutro", nombre: "Neutro clínico", descripcion: "Gris frío de bajo contraste (por defecto)" },
  { id: "salvia", nombre: "Salvia", descripcion: "Verde grisáceo muy suave" },
  { id: "arena", nombre: "Arena", descripcion: "Neutro cálido" },
  { id: "noche", nombre: "Noche", descripcion: "Oscuro, para turnos de noche" },
  { id: "pino", nombre: "Pino (clásico)", descripcion: "La identidad verde original" },
];

const CLAVE = (practitionerId: string) => `rsna-tema-${practitionerId}`;

export function temaGuardado(practitionerId: string): string {
  try {
    return localStorage.getItem(CLAVE(practitionerId)) ?? "neutro";
  } catch {
    return "neutro";
  }
}

/** Aplica el tema al documento y lo persiste para ese perfil profesional. */
export function aplicarTema(practitionerId: string, temaId: string): void {
  document.documentElement.setAttribute("data-tema", temaId);
  try {
    localStorage.setItem(CLAVE(practitionerId), temaId);
  } catch {
    /* sin almacenamiento → el tema vive solo esta sesión */
  }
}

/** Al entrar: restaura el tema del perfil (o el neutro por defecto). */
export function restaurarTema(practitionerId: string): string {
  const t = temaGuardado(practitionerId);
  document.documentElement.setAttribute("data-tema", t);
  return t;
}

/** Al salir: vuelve al tema neutro de la pantalla de entrada. */
export function temaPorDefecto(): void {
  document.documentElement.setAttribute("data-tema", "neutro");
}
