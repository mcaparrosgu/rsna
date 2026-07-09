/**
 * EXTENSIÓN 2 · Enfermería — punto de registro.
 * El núcleo llama a registrar(ctx) SOLO si la sesión tiene rol "enfermeria".
 */
import type { ContextoExtension, ExtensionMontada } from "../../nucleo/extensiones/tipos";
import { crearPanelRPM } from "./PanelRPM";
import { crearPanelTareasEnfermeria } from "./PanelTareas";
import { crearPanelAuditoria } from "../../nucleo/ui/PanelAuditoria";

export function registrar(ctx: ContextoExtension): ExtensionMontada {
  return {
    paneles: [
      { id: "rpm", titulo: "Monitorización", icono: "📈", Componente: crearPanelRPM(ctx) },
      { id: "tareas", titulo: "Bandeja de tareas", icono: "☑", Componente: crearPanelTareasEnfermeria(ctx) },
      { id: "auditoria", titulo: "Auditoría", icono: "𝍌", Componente: crearPanelAuditoria(ctx) },
    ],
  };
}
