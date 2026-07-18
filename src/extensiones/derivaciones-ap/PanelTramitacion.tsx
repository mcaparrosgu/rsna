/**
 * EXTENSIÓN 3 · Panel "Tramitación" (A-13-2 + A-13-3 parcial).
 *
 * La cola de volantes FIRMADOS por el médico, vista desde administración:
 * - Ordenada por la prioridad P1–P4 que ya firmó el médico (REUTILIZA la escala
 *   G-3 de la pasarela SR+PRIO — no se duplica lógica de priorización).
 * - Revisión de CALIDAD del volante (pasarela, determinista y explicable): si
 *   falla algo obligatorio, administración puede DEVOLVERLO AL MÉDICO con una
 *   Task trazable — la decisión es humana, la IA solo señala (nudo D-2 del mapa).
 * - FASES del ciclo (nudo D-1, "lanzar y olvidar"): enviada al hospital →
 *   confirmada por el hospital → paciente citado → atendida. Cada avance se
 *   registra en el Task de seguimiento (businessStatus, campo estándar FHIR) y
 *   queda auditado. El "no presentado" (no-show, 15-30% según el mapa) devuelve
 *   aviso al médico y re-cita.
 */
import type { ContextoExtension } from "../../nucleo/extensiones/tipos";
import { Insignia, Seccion, Tarjeta, useCambiosRepositorio } from "../../nucleo/ui/componentes";
import type { DocumentReference, ServiceRequest, Task } from "../../nucleo/fhir/tipos";
import { CODIGOS_TAREA, EXT } from "../../nucleo/fhir/tipos";
import { ahora, fechaCorta, idDeReferencia, nuevoId, ponerExt, refDe } from "../../nucleo/fhir/utilidades";

const ETIQUETA_PRIORIDAD: Record<string, string> = {
  stat: "P1 · Vía rápida",
  asap: "P2 · Preferente",
  urgent: "P3 · Prioritaria",
  routine: "P4 · Ordinaria",
};
const ORDEN_PRIORIDAD: Record<string, number> = { stat: 0, asap: 1, urgent: 2, routine: 3 };

/** Fases del ciclo de la derivación (patrón Task.businessStatus — GAPS G-17). */
export const FASES = ["enviada al hospital", "confirmada por el hospital", "paciente citado", "atendida"] as const;

export function seguimientoDe(ctx: ContextoExtension, sr: ServiceRequest): Task | undefined {
  return ctx.repo.buscar<Task>(
    "Task",
    (t) => t.code?.text === CODIGOS_TAREA.SEGUIMIENTO_DERIVACION && t.focus?.reference === `ServiceRequest/${sr.id}`
  )[0];
}

export function crearPanelTramitacion(ctx: ContextoExtension) {
  return function PanelTramitacion() {
    useCambiosRepositorio(ctx.repo);

    const esDerivacion = (s: ServiceRequest) => !s.category?.some((c) => c.text === "peticion-prueba");
    const enCurso = ctx.repo
      .buscar<ServiceRequest>("ServiceRequest", (s) => esDerivacion(s) && s.status === "active")
      .sort((a, b) => (ORDEN_PRIORIDAD[a.priority ?? "routine"] - ORDEN_PRIORIDAD[b.priority ?? "routine"]));
    const devueltas = ctx.repo.buscar<ServiceRequest>("ServiceRequest", (s) => esDerivacion(s) && s.status === "on-hold");

    return (
      <>
        <Seccion titulo={`Cola de tramitación (${enCurso.length}) · ordenada por prioridad firmada`}>
          {enCurso.length === 0 && <Tarjeta><p>Sin derivaciones en tramitación. Las que el médico firme aparecerán aquí.</p></Tarjeta>}
          {enCurso.map((sr) => <TarjetaTramitacion key={sr.id} ctx={ctx} sr={sr} />)}
        </Seccion>
        <Seccion titulo={`Devueltas al médico por calidad insuficiente (${devueltas.length})`}>
          {devueltas.length === 0 && <Tarjeta><p>Ninguna devuelta.</p></Tarjeta>}
          {devueltas.map((sr) => (
            <Tarjeta key={sr.id}>
              <Insignia tipo="aviso">Devuelta</Insignia> <strong>{sr.subject.display} → {sr.code?.text}</strong>{" "}
              <small>{sr.note?.[sr.note.length - 1]?.text}</small>
            </Tarjeta>
          ))}
        </Seccion>
      </>
    );
  };
}

function TarjetaTramitacion({ ctx, sr }: { ctx: ContextoExtension; sr: ServiceRequest }) {
  const seguimiento = seguimientoDe(ctx, sr);
  const fase = seguimiento?.businessStatus?.text ?? "enviada al hospital";
  const indiceFase = FASES.indexOf(fase as (typeof FASES)[number]);

  const volanteRef = sr.supportingInfo?.find((r) => r.reference?.startsWith("DocumentReference/"));
  const volante = volanteRef ? ctx.repo.leer<DocumentReference>("DocumentReference", idDeReferencia(volanteRef)!) : undefined;

  // Revisión de calidad: REUTILIZA la pasarela (determinista y explicable).
  const calidad = ctx.ia.revisarCalidadVolante({
    motivo: sr.reasonCode?.[0]?.text,
    especialidad: sr.code?.text,
    prioridad: sr.priority,
    tieneVolanteEnriquecido: Boolean(volante),
  });

  function avanzarFase() {
    if (!seguimiento || indiceFase >= FASES.length - 1) return;
    const nueva = FASES[indiceFase + 1];
    seguimiento.businessStatus = { text: nueva };
    if (nueva === "atendida") seguimiento.status = "in-progress"; // queda a la espera del informe (panel Retorno)
    seguimiento.note = [...(seguimiento.note ?? []), { text: `Fase: ${nueva}`, time: ahora() }];
    ctx.repo.guardar(seguimiento);
    ctx.auditoria.registrar("U", `Derivación de ${sr.subject.display} a ${sr.code?.text}: fase «${nueva}»`, seguimiento, "tramitacion-derivacion");
    ctx.eventos.publicar("derivacion.fase", { sr: sr.id, fase: nueva });
  }

  function noPresentado() {
    if (!seguimiento) return;
    seguimiento.businessStatus = { text: "no presentado — re-citación" };
    seguimiento.note = [...(seguimiento.note ?? []), { text: "El paciente no acudió a la cita del especialista. Se inicia re-citación.", time: ahora() }];
    ctx.repo.guardar(seguimiento);
    const aviso: Task = {
      resourceType: "Task",
      id: nuevoId("tarea"),
      status: "requested",
      intent: "order",
      priority: "routine",
      description: `No presentado: ${sr.subject.display} no acudió a ${sr.code?.text}. AP informada (nudo D-1: no-show sin avisar infla la lista).`,
      for: sr.subject,
      owner: { display: "medico-familia" },
      focus: refDe("ServiceRequest", sr.id),
      authoredOn: ahora(),
    };
    ctx.repo.guardar(aviso);
    ctx.auditoria.registrar("U", `No presentado registrado y médico avisado: ${sr.subject.display} → ${sr.code?.text}`, seguimiento, "tramitacion-derivacion");
  }

  function devolverAlMedico() {
    const pendientes = calidad.comprobaciones.filter((c) => !c.ok).map((c) => c.texto).join("; ");
    sr.status = "on-hold";
    sr.note = [...(sr.note ?? []), { text: `Devuelta al médico por calidad insuficiente: ${pendientes}`, time: ahora() }];
    ctx.repo.guardar(sr);
    if (seguimiento) {
      seguimiento.businessStatus = { text: "devuelta al médico" };
      ctx.repo.guardar(seguimiento);
    }
    const tarea: Task = {
      resourceType: "Task",
      id: nuevoId("tarea"),
      status: "requested",
      intent: "order",
      description: `Completar volante devuelto (${sr.code?.text}, ${sr.subject.display}): ${pendientes}`,
      for: sr.subject,
      owner: { display: "medico-familia" },
      focus: refDe("ServiceRequest", sr.id),
      authoredOn: ahora(),
    };
    ponerExt(tarea, EXT.ORIGEN, "ia"); // la señal la dio la revisión automática; la decisión fue humana
    ctx.repo.guardar(tarea);
    ctx.auditoria.registrar("U", `Derivación devuelta al médico por calidad: ${pendientes}`, sr, "tramitacion-derivacion");
  }

  return (
    <Tarjeta>
      <div className="fila separada">
        <h3>{sr.subject.display} → {sr.code?.text}</h3>
        <span>
          <Insignia tipo="neutra">{ETIQUETA_PRIORIDAD[sr.priority ?? "routine"]}</Insignia>{" "}
          <Insignia tipo={indiceFase === FASES.length - 1 ? "firmado" : "aviso"}>Fase: {fase}</Insignia>
        </span>
      </div>
      <p><strong>Motivo:</strong> {sr.reasonCode?.[0]?.text ?? "—"} · firmada el {fechaCorta(sr.authoredOn)} por {sr.requester?.display}</p>

      {volante?.content[0]?.attachment.data && (
        <details>
          <summary style={{ cursor: "pointer", fontSize: "0.85rem" }}>Ver volante enriquecido adjunto</summary>
          <pre className="dato-clinico" style={{ whiteSpace: "pre-wrap" }}>{decodeURIComponent(escape(atob(volante.content[0].attachment.data)))}</pre>
        </details>
      )}

      <label style={{ marginTop: "0.4rem" }}>Revisión de calidad del volante (automática y explicable)</label>
      {calidad.comprobaciones.map((c, i) => (
        <p key={i} style={{ margin: "0.1rem 0" }}>
          {c.ok ? "✓" : "✗"} {c.texto} {!c.obligatoria && <small>(recomendada)</small>}
        </p>
      ))}

      <div className="fila" style={{ marginTop: "0.5rem" }}>
        {indiceFase < FASES.length - 1 && (
          <button className="primario" onClick={avanzarFase}>Avanzar a «{FASES[indiceFase + 1]}»</button>
        )}
        {fase === "paciente citado" && <button onClick={noPresentado}>Registrar no presentado</button>}
        {!calidad.apta && <button className="peligro" onClick={devolverAlMedico}>Devolver al médico (calidad insuficiente)</button>}
      </div>
      <p className="nota-pie">
        Cada fase queda en el Task de seguimiento (businessStatus) y en la auditoría, visible también para el médico —
        fin del «lanzar y olvidar» (nudo D-1 del mapa). La revisión de calidad solo señala: devolver o tramitar lo decides tú.
      </p>
    </Tarjeta>
  );
}
