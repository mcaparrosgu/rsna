/**
 * EXTENSIÓN 6 · Especialista hospitalario (H-6 / B-06) — punto de registro.
 * El núcleo llama a registrar(ctx) SOLO si la sesión tiene rol "especialista".
 * Reutiliza SIN duplicar (D-33): el dashboard de paciente y el informe de
 * alta borrador→firma viven en el núcleo (ui/hospital, nacidos en H-5) y
 * aquí solo se montan; lo único nuevo es el panel de interconsultas
 * (B-06-5/C-10) con el selector de especialidad abierto.
 */
import type { ContextoExtension, ExtensionMontada } from "../../nucleo/extensiones/tipos";
import { crearPanelPacientes } from "../../nucleo/ui/hospital/PanelPacientes";
import { crearPanelAlta } from "../../nucleo/ui/hospital/PanelAlta";
import { crearPanelEspecialista } from "./PanelEspecialista";
import { crearPanelAuditoria } from "../../nucleo/ui/PanelAuditoria";

export function registrar(ctx: ContextoExtension): ExtensionMontada {
  return {
    paneles: [
      { id: "interconsultas", titulo: "Interconsultas", icono: "🔁", Componente: crearPanelEspecialista(ctx) },
      { id: "pacientes", titulo: "Mis pacientes", icono: "🩺", Componente: crearPanelPacientes(ctx) },
      { id: "altas", titulo: "Altas", icono: "📄", Componente: crearPanelAlta(ctx) },
      { id: "auditoria", titulo: "Auditoría", icono: "𝍌", Componente: crearPanelAuditoria(ctx) },
    ],
  };
}
