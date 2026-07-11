/**
 * EXTENSIÓN 2 · Enfermería — punto de registro.
 * El núcleo llama a registrar(ctx) SOLO si la sesión tiene rol "enfermeria".
 * Etapa adicional (punto 3): se evaluó el patrón "Inicio" del médico y SÍ tiene
 * sentido para enfermería (agenda propia de visitas/respuestas a alertas y
 * tareas del día), así que se monta la MISMA pieza compartida del núcleo
 * (crearPanelInicio) para mantener la consistencia entre extensiones.
 */
import type { ContextoExtension, ExtensionMontada } from "../../nucleo/extensiones/tipos";
import { crearPanelInicio } from "../../nucleo/ui/PanelInicio";
import { crearPanelRPM } from "./PanelRPM";
import { crearPanelTareasEnfermeria } from "./PanelTareas";
import { crearPanelAuditoria } from "../../nucleo/ui/PanelAuditoria";

export function registrar(ctx: ContextoExtension): ExtensionMontada {
  return {
    paneles: [
      { id: "inicio", titulo: "Inicio", icono: "⌂", Componente: crearPanelInicio(ctx) },
      { id: "rpm", titulo: "Monitorización", icono: "📈", Componente: crearPanelRPM(ctx) },
      { id: "tareas", titulo: "Bandeja de tareas", icono: "☑", Componente: crearPanelTareasEnfermeria(ctx) },
      { id: "auditoria", titulo: "Auditoría", icono: "𝍌", Componente: crearPanelAuditoria(ctx) },
    ],
  };
}
