/**
 * EXTENSIÓN · Calidad/Dirección — punto de registro.
 * El núcleo llama a registrar(ctx) SOLO si la sesión tiene rol "calidad"
 * (registro.ts filtra por manifiesto.roles). Un único panel: los indicadores.
 */
import type { ContextoExtension, ExtensionMontada } from "../../nucleo/extensiones/tipos";
import { crearPanelIndicadores } from "./PanelIndicadores";

export function registrar(ctx: ContextoExtension): ExtensionMontada {
  return {
    paneles: [
      { id: "indicadores", titulo: "Indicadores de supervisión", icono: "📊", Componente: crearPanelIndicadores(ctx) },
    ],
  };
}
