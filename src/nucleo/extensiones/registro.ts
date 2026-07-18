/**
 * NÚCLEO · Registro de extensiones — descubre los manifiestos y carga
 * SOLO las extensiones cuyo rol coincide con la sesión activa.
 *
 * import.meta.glob (Vite) convierte cada extensión en un trozo de código
 * separado que el navegador NO descarga hasta que se pide (carga diferida).
 */
import type { ContextoExtension, ExtensionMontada, ManifiestoExtension, PanelExtension } from "./tipos";
import type { RolRSNA } from "../fhir/tipos";

// Cada extensión exporta "manifiesto" desde src/extensiones/<nombre>/manifest.ts
const modulosManifiesto = import.meta.glob<{ manifiesto: ManifiestoExtension }>(
  "../../extensiones/*/manifest.ts",
  { eager: true } // los manifiestos son diminutos: se conocen todos desde el arranque
);

export function manifiestosDisponibles(): ManifiestoExtension[] {
  return Object.values(modulosManifiesto).map((m) => m.manifiesto);
}

export interface ResultadoCarga {
  paneles: PanelExtension[];
  cargadas: ManifiestoExtension[];
  errores: { id: string; motivo: string }[];
}

const CAPACIDADES_DEL_NUCLEO = new Set(["repo", "auth", "auditoria", "eventos", "ia", "audio.captura"]);

/** Carga las extensiones del rol dado y las monta con el contexto del núcleo. */
export async function cargarExtensionesDeRol(rol: RolRSNA, ctx: ContextoExtension): Promise<ResultadoCarga> {
  const resultado: ResultadoCarga = { paneles: [], cargadas: [], errores: [] };

  for (const manifiesto of manifiestosDisponibles()) {
    if (!manifiesto.roles.includes(rol)) continue; // ← el filtro por rol

    const faltan = manifiesto.capacidadesNucleo.filter((c) => !CAPACIDADES_DEL_NUCLEO.has(c));
    if (faltan.length) {
      // Fallo explícito, no silencioso (ARQUITECTURA §4).
      resultado.errores.push({ id: manifiesto.id, motivo: `Capacidades no disponibles: ${faltan.join(", ")}` });
      continue;
    }

    try {
      const modulo = await manifiesto.cargar(); // ← aquí ocurre la carga diferida real
      const montada: ExtensionMontada = modulo.registrar(ctx);
      resultado.paneles.push(...montada.paneles);
      resultado.cargadas.push(manifiesto);
      ctx.auditoria.registrar("E", `Extensión cargada: ${manifiesto.id} v${manifiesto.version} (rol ${rol})`, undefined, "carga-extension");
    } catch (e) {
      resultado.errores.push({ id: manifiesto.id, motivo: e instanceof Error ? e.message : "error de carga" });
    }
  }
  return resultado;
}
