/**
 * EXTENSIÓN 3 · Proceso de derivación en AP — punto de registro.
 * El núcleo llama a registrar(ctx) SOLO si la sesión tiene rol "administracion".
 * Coopera con la extensión del médico SIN importarla: a través de
 * ServiceRequest, del Task de seguimiento y del bus de eventos (ARQUITECTURA §2).
 */
import type { ContextoExtension, ExtensionMontada } from "../../nucleo/extensiones/tipos";
import { crearPanelTramitacion } from "./PanelTramitacion";
import { crearPanelRetorno } from "./PanelRetorno";
import { crearPanelAuditoria } from "../../nucleo/ui/PanelAuditoria";

export function registrar(ctx: ContextoExtension): ExtensionMontada {
  return {
    paneles: [
      { id: "tramitacion", titulo: "Tramitación", icono: "⇄", Componente: crearPanelTramitacion(ctx) },
      { id: "retorno", titulo: "Retorno de informes", icono: "⇦", Componente: crearPanelRetorno(ctx) },
      { id: "auditoria", titulo: "Auditoría", icono: "𝍌", Componente: crearPanelAuditoria(ctx) },
    ],
  };
}
