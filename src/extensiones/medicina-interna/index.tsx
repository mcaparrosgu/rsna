/**
 * EXTENSIÓN 5 · Medicina interna hospitalaria (H-5 / B-05) — punto de registro.
 * El núcleo llama a registrar(ctx) SOLO si la sesión tiene rol
 * "medicina-interna". Reutiliza sin duplicar: el patrón DOC borrador→firma
 * (B-05-1), el briefing/IPS ampliado a dashboard (B-05-2), el NEWS2 de la
 * pasarela (G-4) y el riesgo de reingreso del núcleo (B-05-3, G-20).
 */
import type { ContextoExtension, ExtensionMontada } from "../../nucleo/extensiones/tipos";
import { crearPanelPacientes } from "../../nucleo/ui/hospital/PanelPacientes";
import { crearPanelAlta } from "../../nucleo/ui/hospital/PanelAlta";
import { crearPanelAuditoria } from "../../nucleo/ui/PanelAuditoria";

export function registrar(ctx: ContextoExtension): ExtensionMontada {
  return {
    paneles: [
      { id: "pacientes", titulo: "Mis pacientes", icono: "🩺", Componente: crearPanelPacientes(ctx) },
      { id: "altas", titulo: "Altas", icono: "📄", Componente: crearPanelAlta(ctx) },
      { id: "auditoria", titulo: "Auditoría", icono: "𝍌", Componente: crearPanelAuditoria(ctx) },
    ],
  };
}
