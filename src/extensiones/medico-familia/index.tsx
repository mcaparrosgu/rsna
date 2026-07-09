/**
 * EXTENSIÓN 1 · Médico de familia — punto de registro.
 * El núcleo llama a registrar(ctx) SOLO si la sesión tiene rol "medico-familia".
 */
import type { ContextoExtension, ExtensionMontada } from "../../nucleo/extensiones/tipos";
import { crearPanelConsulta } from "./PanelConsulta";
import { crearPanelDerivaciones } from "./PanelDerivaciones";
import { crearPanelGestion } from "./PanelGestion";
import { crearPanelAuditoria } from "../../nucleo/ui/PanelAuditoria";

export function registrar(ctx: ContextoExtension): ExtensionMontada {
  return {
    paneles: [
      { id: "consulta", titulo: "Consulta", icono: "🩺", Componente: crearPanelConsulta(ctx) },
      { id: "derivaciones", titulo: "Derivaciones", icono: "⇄", Componente: crearPanelDerivaciones(ctx) },
      { id: "gestion", titulo: "Gestión", icono: "🗂", Componente: crearPanelGestion(ctx) },
      { id: "auditoria", titulo: "Auditoría", icono: "𝍌", Componente: crearPanelAuditoria(ctx) },
    ],
  };
}
