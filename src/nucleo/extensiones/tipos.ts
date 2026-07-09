/**
 * NÚCLEO · Contrato de extensiones — lo que toda extensión debe declarar (manifest)
 * y lo que el núcleo le entrega para funcionar (ContextoExtension).
 */
import type { ComponentType } from "react";
import type { Repositorio } from "../almacen/repositorio";
import type { Autenticacion, Sesion } from "../auth/auth";
import type { Auditoria } from "../auditoria/auditoria";
import type { BusDeEventos } from "../eventos/bus";
import type { RolRSNA } from "../fhir/tipos";
import type { pasarelaIA } from "../ia/pasarela";

/** Capacidades del núcleo que una extensión puede declarar que necesita. */
export type CapacidadNucleo =
  | "repo" | "auth" | "auditoria" | "eventos" | "ia"
  | "audio.captura"; // micrófono (scribe)

export interface ManifiestoExtension {
  id: string;
  nombre: string;
  version: string;
  /** Qué roles cargan esta extensión. */
  roles: RolRSNA[];
  /** Trazabilidad con el Mapa Maestro: códigos que implementa. */
  codigosMapa: string[];
  /** Códigos "preparados": integración documentada de fase posterior, sin código (DECISIONES D-14). */
  preparadas: string[];
  /** Qué necesita del núcleo (el núcleo valida antes de montar). */
  capacidadesNucleo: CapacidadNucleo[];
  /** Carga diferida del módulo de la extensión (solo si el rol coincide). */
  cargar: () => Promise<{ registrar: (ctx: ContextoExtension) => ExtensionMontada }>;
}

/** Lo que el núcleo entrega a la extensión al montarla. */
export interface ContextoExtension {
  repo: Repositorio;
  auth: Autenticacion;
  sesion: Sesion;
  auditoria: Auditoria;
  eventos: BusDeEventos;
  ia: typeof pasarelaIA;
}

/** Un panel = una pestaña/sección en el shell. */
export interface PanelExtension {
  id: string;
  titulo: string;
  icono: string; // emoji simple: sin dependencias de iconos (D-11)
  Componente: ComponentType;
}

export interface ExtensionMontada {
  paneles: PanelExtension[];
}
