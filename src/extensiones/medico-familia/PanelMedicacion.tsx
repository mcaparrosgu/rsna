/**
 * EXTENSIÓN 1 · Panel "Medicación" (mejora 2g de la etapa adicional).
 *
 * Vista por paciente de toda la medicación (activa y retirada), con pauta,
 * fecha de prescripción, y las decisiones tomadas sobre avisos CDSS
 * (incluidos los silenciados como "tratamiento crónico", que aquí SIGUEN
 * visibles — el silencio del aviso no oculta la información).
 */
import { useState } from "react";
import type { ContextoExtension } from "../../nucleo/extensiones/tipos";
import { Insignia, Seccion, Tarjeta, useCambiosRepositorio } from "../../nucleo/ui/componentes";
import type { DetectedIssue, MedicationRequest, Patient } from "../../nucleo/fhir/tipos";
import { EXT } from "../../nucleo/fhir/tipos";
import { fechaCorta, leerExt, nombreDe } from "../../nucleo/fhir/utilidades";

export function crearPanelMedicacion(ctx: ContextoExtension) {
  return function PanelMedicacion() {
    useCambiosRepositorio(ctx.repo);
    const pacientes = ctx.repo.buscar<Patient>("Patient");
    const [pacienteId, setPacienteId] = useState(pacientes[0]?.id ?? "");
    const paciente = ctx.repo.leer<Patient>("Patient", pacienteId);
    if (!paciente) return <p>No hay pacientes.</p>;

    const pid = `Patient/${paciente.id}`;
    const meds = ctx.repo.buscar<MedicationRequest>("MedicationRequest", (m) => m.subject.reference === pid);
    const activas = meds.filter((m) => m.status === "active");
    const retiradas = meds.filter((m) => m.status === "stopped");
    const avisos = ctx.repo.buscar<DetectedIssue>("DetectedIssue", (i) => i.patient?.reference === pid && i.code?.text === "aviso-cdss");
    const dosAnos = Date.now() - 2 * 365 * 24 * 3600 * 1000;

    const ETIQUETA_RESPUESTA: Record<string, string> = {
      mantener: "mantener pauta (reaparece)",
      retirada: "retirada de la prescripción",
      cronico: "crónico — sin avisos",
    };

    return (
      <>
        <Seccion
          titulo="Medicación"
          extra={
            <select style={{ width: "auto" }} value={pacienteId} onChange={(e) => setPacienteId(e.target.value)}>
              {pacientes.map((p) => <option key={p.id} value={p.id}>{nombreDe(p)}</option>)}
            </select>
          }
        >
          <Tarjeta>
            <h3>Activa ({activas.length})</h3>
            {activas.length === 0 && <p className="suave">Sin medicación activa.</p>}
            <table className="lista">
              <thead><tr><th>Medicamento</th><th>Pauta</th><th>Prescrita</th><th>Estado</th></tr></thead>
              <tbody>
                {activas.map((m) => (
                  <tr key={m.id}>
                    <td><strong>{m.medicationCodeableConcept.text}</strong></td>
                    <td>{m.dosageInstruction?.[0]?.text ?? "—"}</td>
                    <td>{fechaCorta(m.authoredOn)}</td>
                    <td>
                      <Insignia tipo="firmado">Activa</Insignia>{" "}
                      {m.authoredOn && new Date(m.authoredOn).getTime() < dosAnos && <Insignia tipo="aviso">+2 años · revisar</Insignia>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Tarjeta>

          {retiradas.length > 0 && (
            <Tarjeta>
              <h3>Retirada ({retiradas.length})</h3>
              <table className="lista">
                <thead><tr><th>Medicamento</th><th>Pauta</th><th>Prescrita</th><th>Retirada</th></tr></thead>
                <tbody>
                  {retiradas.map((m) => (
                    <tr key={m.id}>
                      <td>{m.medicationCodeableConcept.text}</td>
                      <td>{m.dosageInstruction?.[0]?.text ?? "—"}</td>
                      <td>{fechaCorta(m.authoredOn)}</td>
                      <td>{fechaCorta(m.meta?.lastUpdated)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Tarjeta>
          )}

          {avisos.length > 0 && (
            <Tarjeta>
              <h3>Decisiones sobre avisos de seguridad (CDSS)</h3>
              {avisos.map((i) => {
                const respuesta = leerExt(i, EXT.RESPUESTA_CDSS);
                const ultima = i.mitigation?.[i.mitigation.length - 1];
                return (
                  <p key={i.id}>
                    <Insignia tipo={respuesta === "cronico" ? "neutra" : respuesta === "retirada" ? "firmado" : "aviso"}>
                      {ETIQUETA_RESPUESTA[respuesta ?? ""] ?? respuesta}
                    </Insignia>{" "}
                    {i.detail} <small>· {fechaCorta(ultima?.date)} · {ultima?.action.text}</small>
                  </p>
                );
              })}
              <p className="nota-pie">
                Los avisos silenciados como «tratamiento crónico» dejan de interrumpir la consulta, pero la información
                sigue visible aquí y puede reactivarse desde la propia consulta.
              </p>
            </Tarjeta>
          )}
        </Seccion>
      </>
    );
  };
}
