/**
 * EXTENSIÓN 4 · Enfermería hospitalaria de planta — punto de registro.
 * El núcleo llama a registrar(ctx) SOLO si la sesión tiene rol
 * "enfermeria-hospitalaria". Reutiliza sin duplicar: el Scribe compartido del
 * núcleo (G-2, misma pieza que la Ext. 1) para las notas de enfermería y las
 * reglas NEWS2 de la pasarela (G-4 + NEWS2 agregado).
 */
import { useState } from "react";
import type { ContextoExtension, ExtensionMontada } from "../../nucleo/extensiones/tipos";
import { Seccion, useCambiosRepositorio } from "../../nucleo/ui/componentes";
import { Scribe } from "../../nucleo/ui/Scribe";
import type { Patient } from "../../nucleo/fhir/tipos";
import { nombreDe } from "../../nucleo/fhir/utilidades";
import { crearPanelPlanta, ingresosDePlanta } from "./PanelPlanta";
import { crearPanelRelevo } from "./PanelRelevo";
import { crearPanelAuditoria } from "../../nucleo/ui/PanelAuditoria";

/** Notas de enfermería con el scribe compartido (B-03-1 = G-2, cero duplicación). */
function crearPanelNotas(ctx: ContextoExtension) {
  return function PanelNotas() {
    useCambiosRepositorio(ctx.repo);
    const ingresos = ingresosDePlanta(ctx).filter((i) => i.paciente);
    const [pacienteId, setPacienteId] = useState(ingresos[0]?.paciente.id ?? "");
    const paciente = ctx.repo.leer<Patient>("Patient", pacienteId) ?? ingresos[0]?.paciente;
    if (!paciente) return <p>No hay pacientes ingresados.</p>;

    return (
      <Seccion
        titulo="Notas de enfermería (scribe)"
        extra={
          <select style={{ width: "auto" }} value={pacienteId} onChange={(e) => setPacienteId(e.target.value)}>
            {ingresos.map((i) => <option key={i.paciente.id} value={i.paciente.id}>{i.cama.name} · {nombreDe(i.paciente)}</option>)}
          </select>
        }
      >
        <Scribe
          ctx={ctx}
          paciente={paciente}
          opciones={{
            tipoNota: "Nota de enfermería",
            // En planta NO hay inicio automático: no es una visita agendada en
            // despacho sino atención continua en sala compartida — arrancar el
            // micrófono solo captaría ambiente de otros pacientes. El circuito
            // de consentimiento y firma es el mismo (G-2).
            autoInicio: false,
            ejemplo:
              "Ejemplo para probar: El paciente refiere más fatiga que esta mañana al levantarse al baño. " +
              "Exploración: saturación 92, frecuencia 96, edemas en tobillos. Avisar a que lo vea enfermería del turno de tarde.",
          }}
        />
      </Seccion>
    );
  };
}

export function registrar(ctx: ContextoExtension): ExtensionMontada {
  return {
    paneles: [
      { id: "planta", titulo: "Planta", icono: "🛏", Componente: crearPanelPlanta(ctx) },
      { id: "relevo", titulo: "Relevo de turno", icono: "⇆", Componente: crearPanelRelevo(ctx) },
      { id: "notas", titulo: "Notas (scribe)", icono: "🎙", Componente: crearPanelNotas(ctx) },
      { id: "auditoria", titulo: "Auditoría", icono: "𝍌", Componente: crearPanelAuditoria(ctx) },
    ],
  };
}
