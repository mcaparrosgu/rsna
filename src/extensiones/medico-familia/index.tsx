/**
 * EXTENSIÓN 1 · Médico de familia — punto de registro.
 * El núcleo llama a registrar(ctx) SOLO si la sesión tiene rol "medico-familia".
 * Menú (etapa adicional 2g/2h): Inicio · Consulta · Historial clínico ·
 * Medicación · Derivaciones · Documentos y trámites · Gestión · Auditoría.
 */
import type { ContextoExtension, ExtensionMontada } from "../../nucleo/extensiones/tipos";
import { crearPanelInicio } from "../../nucleo/ui/PanelInicio";
import { crearPanelConsulta } from "./PanelConsulta";
import { crearPanelHistorial } from "./PanelHistorial";
import { crearPanelMedicacion } from "./PanelMedicacion";
import { crearPanelDerivaciones } from "./PanelDerivaciones";
import { crearPanelDocumentos } from "./PanelDocumentos";
import { crearPanelGestion } from "./PanelGestion";
import { crearPanelAuditoria } from "../../nucleo/ui/PanelAuditoria";

export function registrar(ctx: ContextoExtension): ExtensionMontada {
  return {
    paneles: [
      { id: "inicio", titulo: "Inicio", icono: "⌂", Componente: crearPanelInicio(ctx) },
      { id: "consulta", titulo: "Consulta", icono: "🩺", Componente: crearPanelConsulta(ctx) },
      { id: "historial", titulo: "Historial clínico", icono: "🗒", Componente: crearPanelHistorial(ctx) },
      { id: "medicacion", titulo: "Medicación", icono: "💊", Componente: crearPanelMedicacion(ctx) },
      { id: "derivaciones", titulo: "Derivaciones", icono: "⇄", Componente: crearPanelDerivaciones(ctx) },
      { id: "documentos", titulo: "Documentos y trámites", icono: "🗎", Componente: crearPanelDocumentos(ctx) },
      { id: "gestion", titulo: "Gestión", icono: "🗂", Componente: crearPanelGestion(ctx) },
      { id: "auditoria", titulo: "Auditoría", icono: "𝍌", Componente: crearPanelAuditoria(ctx) },
    ],
  };
}
