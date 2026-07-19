/**
 * NÚCLEO · ui/hospital (nacido en la Ext. 5, PROMOCIONADO en la Ext. 6 — D-33:
 * medicina interna y especialistas comparten estas pantallas y las extensiones
 * no se importan entre sí, mismo criterio que D-30/planta y el Scribe).
 * EXTENSIÓN 5 · Panel "Altas" — informe de alta asistido (B-05-1 · nudo 1 del
 * mapa: el informe manual de 15-30 min bloquea la cama hasta mediodía).
 *
 * REUTILIZA EL PATRÓN DOC del núcleo (el mismo circuito borrador→firma de la
 * nota A-06-1 y del briefing de turno B-03-4): la IA compila el borrador con
 * la estructura del RD 1093/2010 (GAPS G-19) → DocumentReference en
 * `preliminary` → el internista lo revisa/edita → FIRMA → `final` + AuditEvent.
 * La firma además CIERRA el circuito del alta:
 *   1. Encounter → finished (la cama queda libre en el panel de enfermería —
 *      misma planta, mismo dato, cero duplicación).
 *   2. Task "informe-alta" para medicina de familia (G-9): ataca el nudo
 *      "el informe tarda 24-72 h en llegar a AP".
 * Regla de oro intacta: el informe no existe en la historia hasta la firma.
 */
import { useState } from "react";
import type { ContextoExtension } from "../../extensiones/tipos";
import { Insignia, Seccion, Tarjeta, useCambiosRepositorio } from "../componentes";
import type { Condition, DocumentReference, Encounter, MedicationRequest, Patient, Task } from "../../fhir/tipos";
import { CODIGOS_TAREA, EXT } from "../../fhir/tipos";
import { ahora, edad, fechaHora, idDeReferencia, leerExt, nombreDe, nuevoId, ponerExt, refDe } from "../../fhir/utilidades";
import { ingresosDePlanta, observacionesDe } from "../../fhir/planta";
import { riesgoDeIngreso } from "./riesgo";

const TIPO_DOC = "Informe de alta";

/**
 * GAP-E (D-37): mismo filtro opcional de relación paciente–profesional que
 * PanelPacientes.tsx — sin él (medicina-interna), toda la planta; con él
 * (especialista), solo los pacientes con los que hay relación declarada.
 */
export function crearPanelAlta(ctx: ContextoExtension, filtroRelacion?: (paciente: Patient) => boolean) {
  return function PanelAlta() {
    useCambiosRepositorio(ctx.repo);
    const ingresos = ingresosDePlanta(ctx.repo)
      .filter((i) => i.paciente)
      .filter((i) => !filtroRelacion || filtroRelacion(i.paciente));
    const [pacienteId, setPacienteId] = useState(ingresos[0]?.paciente.id ?? "");
    const ingreso = ingresos.find((i) => i.paciente.id === pacienteId) ?? ingresos[0];

    // El filtro también se aplica aquí, no solo al selector de arriba: sin
    // esto, un profesional sin relación con el paciente podía saltarse el
    // selector y firmar igualmente desde la lista de borradores pendientes.
    function relacionado(d: DocumentReference): boolean {
      if (!filtroRelacion) return true;
      const pacienteId = idDeReferencia(d.subject);
      const paciente = pacienteId ? ctx.repo.leer<Patient>("Patient", pacienteId) : undefined;
      return Boolean(paciente && filtroRelacion(paciente));
    }
    const borradores = ctx.repo.buscar<DocumentReference>(
      "DocumentReference",
      (d) => d.type?.text === TIPO_DOC && d.docStatus === "preliminary" && d.status === "current"
    ).filter(relacionado);
    const firmados = ctx.repo.buscar<DocumentReference>(
      "DocumentReference",
      (d) => d.type?.text === TIPO_DOC && d.docStatus === "final"
    ).filter(relacionado).slice(0, 5);
    const [editado, setEditado] = useState<Record<string, boolean>>({});

    function generarBorrador() {
      if (!ingreso) return;
      const { paciente, encounter, cama } = ingreso;
      const pid = `Patient/${paciente.id}`;
      const problemas = ctx.repo.buscar<Condition>("Condition", (c) => c.subject.reference === pid && c.clinicalStatus?.text === "active");
      const medicaciones = ctx.repo.buscar<MedicationRequest>("MedicationRequest", (m) => m.subject.reference === pid && m.status === "active");
      const obs = observacionesDe(ctx.repo, paciente.id).slice(0, 5);
      const notas = ctx.repo.buscar<DocumentReference>(
        "DocumentReference",
        (d) => d.subject?.reference === pid && d.docStatus === "final" && d.status === "current" && d.type?.text !== TIPO_DOC
      ).slice(0, 5);
      const riesgo = riesgoDeIngreso(ctx, paciente.id, encounter);

      const texto = ctx.ia.redactarInformeAlta({
        paciente: nombreDe(paciente),
        edad: edad(paciente.birthDate),
        cama: cama.name,
        fechaIngreso: encounter.period?.start,
        motivoIngreso: encounter.reasonCode?.[0]?.text ?? "",
        tipoIngreso: leerExt(encounter, EXT.TIPO_INGRESO) ?? "no registrado",
        problemasActivos: problemas.map((c) => ({ texto: c.code.text ?? "", codigo: c.code.coding?.[0]?.code })),
        ultimasConstantes: obs.map((o) =>
          `${o.code.text}: ${o.valueQuantity ? `${o.valueQuantity.value} ${o.valueQuantity.unit ?? ""}`.trim() : o.component ? o.component.map((c) => c.valueQuantity?.value).join("/") : o.note?.[0]?.text ?? "—"}`
        ),
        evolucion: notas.map((n) => `${n.type?.text ?? "Documento"} firmado el ${fechaHora(n.date)}${n.description ? ` — ${n.description}` : ""}`),
        medicacionAlAlta: medicaciones.map((m) => m.medicationCodeableConcept.text ?? ""),
        riesgoReingreso: riesgo,
      });

      const doc: DocumentReference = {
        resourceType: "DocumentReference", id: nuevoId("alta"), status: "current",
        docStatus: "preliminary",
        type: { text: TIPO_DOC },
        subject: refDe("Patient", paciente.id, nombreDe(paciente)),
        date: ahora(),
        description: `${cama.name} · ${nombreDe(paciente)} · Encounter/${encounter.id}`,
        content: [{ attachment: { contentType: "text/plain", data: btoa(unescape(encodeURIComponent(texto))), title: "informe-alta.txt" } }],
      };
      ponerExt(doc, EXT.ORIGEN, "ia");
      ctx.repo.guardar(doc);
      ctx.auditoria.registrar("C", `Borrador de informe de alta generado por IA (${nombreDe(paciente)}, pendiente de revisión)`, doc, "alta-hospitalaria");
    }

    function firmar(d: DocumentReference) {
      d.docStatus = "final";
      d.author = [refDe("Practitioner", ctx.sesion.practitionerId, ctx.sesion.nombre)];
      ponerExt(d, EXT.DECISION_HUMANA, editado[d.id] ? "editada" : "aceptada"); // D-16
      ctx.repo.guardar(d);
      ctx.auditoria.registrar("U", `Informe de alta firmado (borrador IA ${editado[d.id] ? "EDITADO" : "aceptado tal cual"})`, d, "alta-hospitalaria", editado[d.id] ? "editada" : "aceptada");

      // 1 · Cerrar el ingreso: la cama queda libre en toda la planta (mismo Encounter).
      const encId = d.description?.match(/Encounter\/([\w-]+)/)?.[1];
      const enc = encId ? ctx.repo.leer<Encounter>("Encounter", encId) : undefined;
      const pacienteId = idDeReferencia(d.subject);
      if (enc && enc.status === "in-progress") {
        enc.status = "finished";
        enc.period = { ...enc.period, end: ahora() };
        ctx.repo.guardar(enc);
        ctx.auditoria.registrar("U", `Alta hospitalaria efectiva: ingreso cerrado y cama liberada (${d.subject?.display ?? ""})`, enc, "alta-hospitalaria");
      }

      // 2 · Aviso trazable a primaria (Task, G-9): el informe no tarda 24-72 h en llegar.
      const riesgoAlto = /banda ALTO/.test(decodificar(d));
      const aviso: Task = {
        resourceType: "Task", id: nuevoId("alta-ap"), status: "requested", intent: "order",
        priority: riesgoAlto ? "urgent" : "routine",
        code: { text: CODIGOS_TAREA.INFORME_ALTA },
        description: `Informe de alta disponible de ${d.subject?.display ?? "paciente"}${riesgoAlto ? " — riesgo de reingreso ALTO: valorar contacto en 48-72 h" : ""}`,
        for: pacienteId ? refDe("Patient", pacienteId, d.subject?.display) : undefined,
        focus: refDe("DocumentReference", d.id, TIPO_DOC),
        requester: refDe("Practitioner", ctx.sesion.practitionerId, ctx.sesion.nombre),
        owner: { display: "medico-familia" },
        authoredOn: ahora(),
      };
      ctx.repo.guardar(aviso);
      ctx.auditoria.registrar("C", `Aviso de informe de alta enrutado a medicina de familia (${d.subject?.display ?? ""})`, aviso, "alta-hospitalaria");
    }

    return (
      <>
        <Seccion
          titulo="Informe de alta (documento borrador → firma)"
          extra={
            ingresos.length > 0 ? (
              <select style={{ width: "auto" }} value={ingreso?.paciente.id ?? ""} onChange={(e) => setPacienteId(e.target.value)}>
                {ingresos.map((i) => <option key={i.paciente.id} value={i.paciente.id}>{i.cama.name} · {nombreDe(i.paciente)}</option>)}
              </select>
            ) : undefined
          }
        >
          <Tarjeta>
            <div className="fila separada">
              <p style={{ margin: 0 }}>
                La IA compila el episodio (motivo, diagnósticos CIE-10, evolución, medicación, riesgo de reingreso) con
                la estructura del RD 1093/2010 — objetivo del mapa: del informe de 15-30 min al borrador en 2 min, y la
                cama se libera al firmar, no a mediodía.
              </p>
              <button className="primario" disabled={!ingreso} onClick={generarBorrador}>Generar borrador de informe de alta</button>
            </div>
          </Tarjeta>

          {borradores.map((d) => (
            <Tarjeta key={d.id} borradorIA>
              <div className="fila separada">
                <h3>Borrador de alta · {d.subject?.display} · {fechaHora(d.date)}</h3>
                <Insignia tipo="ia">Propuesta de IA · sin firmar</Insignia>
              </div>
              {d.content[0]?.attachment.data && (
                <textarea
                  style={{ minHeight: 220 }}
                  defaultValue={decodificar(d)}
                  onChange={(e) => {
                    d.content[0].attachment.data = btoa(unescape(encodeURIComponent(e.target.value)));
                    setEditado({ ...editado, [d.id]: true });
                  }}
                />
              )}
              <div className="fila" style={{ marginTop: "0.5rem" }}>
                <button className="primario" onClick={() => firmar(d)}>✓ Firmar alta (cierra el ingreso y avisa a primaria)</button>
                <button onClick={() => { d.status = "superseded"; ctx.repo.guardar(d); ctx.auditoria.registrar("U", "Borrador de informe de alta descartado", d, "alta-hospitalaria"); }}>Descartar</button>
              </div>
              <p className="nota-pie">
                El informe no entra en la historia hasta tu firma; la firma registra si lo editaste (AuditEvent, D-16),
                cierra el Encounter (la cama queda libre) y enruta el aviso a medicina de familia (Task, G-9).
              </p>
            </Tarjeta>
          ))}

          {firmados.length > 0 && (
            <Tarjeta>
              <h3>Altas firmadas</h3>
              {firmados.map((d) => (
                <p key={d.id}>
                  <Insignia tipo="firmado">Firmado</Insignia> {fechaHora(d.date)} · {d.subject?.display} · {d.author?.[0]?.display}{" "}
                  <small>· decisión sobre el borrador IA: {d.extension?.find((e) => e.url === EXT.DECISION_HUMANA)?.valueString}</small>
                </p>
              ))}
            </Tarjeta>
          )}
        </Seccion>
      </>
    );
  };
}

function decodificar(d: DocumentReference): string {
  const data = d.content[0]?.attachment.data;
  return data ? decodeURIComponent(escape(atob(data))) : "";
}
