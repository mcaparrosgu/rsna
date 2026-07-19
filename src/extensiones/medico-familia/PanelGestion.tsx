/**
 * EXTENSIÓN 1 · Panel "Gestión" — funciones 2, 4, 5 y 6 del doc. de diseño:
 *   f.2 Programación de visitas (citas propuestas por el scribe → confirmar; editables por el paciente después)
 *   f.4 Reenvío de peticiones a otros roles (Task trazable)
 *   f.5 Comunicación de resultados normales con verificación de identidad + consentimiento
 *   f.6 Detección de visitas evitables (sugerencia, nunca acción)
 * (f.3 Informes y trámites vive ahora en su propia pestaña "Documentos y trámites" — mejora 2d.)
 */
import type { ContextoExtension } from "../../nucleo/extensiones/tipos";
import { Insignia, Seccion, Tarjeta, useCambiosRepositorio } from "../../nucleo/ui/componentes";
import { ComunicacionesPaciente, type CandidatoComunicacion } from "../../nucleo/ui/ComunicacionPaciente";
import type { Appointment, Communication, Encounter, Observation, Patient, Task } from "../../nucleo/fhir/tipos";
import { CODIGOS_TAREA, EXT } from "../../nucleo/fhir/tipos";
import { ahora, fechaCorta, fechaHora, idDeReferencia, leerExt, ponerExt } from "../../nucleo/fhir/utilidades";

export function crearPanelGestion(ctx: ContextoExtension) {
  return function PanelGestion() {
    useCambiosRepositorio(ctx.repo);
    return (
      <>
        <Seccion titulo="Citas propuestas (detectadas en consulta)"><Citas ctx={ctx} /></Seccion>
        <Seccion titulo="Tareas enrutadas a otros roles"><Tareas ctx={ctx} /></Seccion>
        <Seccion titulo="Comunicación de resultados normales"><Comunicaciones ctx={ctx} /></Seccion>
        <Seccion titulo="Visitas potencialmente evitables"><VisitasEvitables ctx={ctx} /></Seccion>
      </>
    );
  };
}

// ---------- f.2 · Citas ----------

function Citas({ ctx }: { ctx: ContextoExtension }) {
  const propuestas = ctx.repo.buscar<Appointment>("Appointment", (a) => a.status === "proposed");
  const confirmadas = ctx.repo.buscar<Appointment>("Appointment", (a) => a.status === "booked");

  function confirmar(a: Appointment) {
    // Asignación de hueco de demo: primer día laborable siguiente a las 9:00.
    const fecha = new Date();
    fecha.setDate(fecha.getDate() + ((8 - fecha.getDay()) % 7 || 7));
    fecha.setHours(9, 0, 0, 0);
    a.start = fecha.toISOString();
    a.status = "booked";
    ponerExt(a, EXT.DECISION_HUMANA, "aceptada");
    ctx.repo.guardar(a);
    ctx.auditoria.registrar("U", `Cita confirmada en agenda: ${a.description}`, a, "gestion-administrativa", "aceptada");
  }

  return (
    <>
      {propuestas.length === 0 && confirmadas.length === 0 && (
        <Tarjeta><p>Sin citas. Las que el scribe detecte en consulta aparecerán aquí como propuestas.</p></Tarjeta>
      )}
      {propuestas.map((a) => (
        <Tarjeta key={a.id} borradorIA>
          <div className="fila separada">
            <span><strong>{a.description}</strong> · {a.participant[0]?.actor.display}</span>
            <span className="fila">
              <Insignia tipo="ia">Propuesta · sin confirmar</Insignia>
              <button className="primario" onClick={() => confirmar(a)}>Confirmar en agenda</button>
            </span>
          </div>
        </Tarjeta>
      ))}
      {confirmadas.map((a) => (
        <Tarjeta key={a.id}>
          <div className="fila separada">
            <span><strong>{a.description}</strong> · {a.participant[0]?.actor.display} · {fechaHora(a.start)}</span>
            <Insignia tipo="firmado">Confirmada · editable por el paciente en su app</Insignia>
          </div>
        </Tarjeta>
      ))}
    </>
  );
}

// ---------- f.4 · Tareas enrutadas ----------
// Pertenencia DECLARADA (no exclusión, INFORME_CALIDAD.md §1.2.a): esta bandeja
// muestra (a) las peticiones genéricas que ESTE médico envió a otro rol desde el
// scribe (CODIGOS_TAREA.PETICION_ROL, filtradas por requester = sesión) y
// (b) los avisos de informe de alta dirigidos a medicina de familia
// (owner.display === "medico-familia"). Antes filtraba por exclusión de tres
// códigos, así que cualquier código nuevo (alerta-news2, relevo-turno,
// interconsulta…) se colaba aquí sin pertenecer a este rol.

function Tareas({ ctx }: { ctx: ContextoExtension }) {
  const tareas = ctx.repo.buscar<Task>(
    "Task",
    (t) =>
      (t.code?.text === CODIGOS_TAREA.PETICION_ROL && t.requester?.reference === `Practitioner/${ctx.sesion.practitionerId}`) ||
      (t.code?.text === CODIGOS_TAREA.INFORME_ALTA && t.owner?.display === "medico-familia")
  );
  if (!tareas.length) return <Tarjeta><p>Sin tareas enrutadas.</p></Tarjeta>;
  return (
    <Tarjeta>
      <table className="lista">
        <thead><tr><th>Tarea</th><th>Paciente</th><th>Destino</th><th>Estado</th><th>Creada</th></tr></thead>
        <tbody>
          {tareas.map((t) => (
            <tr key={t.id}>
              <td>{t.description}</td>
              <td>{t.for?.display ?? "—"}</td>
              <td>{t.owner?.display}</td>
              <td><Insignia tipo={t.status === "completed" ? "firmado" : "neutra"}>{t.status}</Insignia></td>
              <td>{fechaCorta(t.authoredOn)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="nota-pie">Trazable de extremo a extremo: el hilo del caso no se pierde (función 4 del diseño).</p>
    </Tarjeta>
  );
}

// ---------- f.5 · Comunicación de resultados normales ----------
// Circuito COMPARTIDO con enfermeria/PanelRPM.tsx (f.3), promocionado al
// núcleo como nucleo/ui/ComunicacionPaciente.tsx (GAP-A, D-36). Lo propio de
// esta extensión es solo el CRITERIO de candidato: Observation firmada con
// nota "dentro de rango", y marcarla "amended" tras comunicar.

function Comunicaciones({ ctx }: { ctx: ContextoExtension }) {
  const candidatas = ctx.repo.buscar<Observation>(
    "Observation",
    (o) => o.status === "final" && Boolean(o.note?.some((n) => /dentro de rango/i.test(n.text)))
  );
  const enviadas = ctx.repo.buscar<Communication>("Communication");

  const candidatos: CandidatoComunicacion[] = candidatas.flatMap((o) => {
    const pacienteId = idDeReferencia(o.subject);
    const paciente = pacienteId ? ctx.repo.leer<Patient>("Patient", pacienteId) : undefined;
    if (!paciente) return [];
    return [{
      id: o.id,
      paciente,
      etiqueta: o.code.text ?? "Resultado",
      mensaje: `Resultado de "${o.code.text}": dentro de la normalidad. Si tienes dudas, tu centro puede ampliarte la información.`,
      alComunicar: () => {
        o.note = [...(o.note ?? []), { text: "Comunicado al paciente (ver Communication).", time: ahora() }];
        o.status = "amended";
        ctx.repo.guardar(o);
      },
    }];
  });

  return (
    <>
      <ComunicacionesPaciente ctx={ctx} candidatos={candidatos} proposito="comunicacion-resultados-normales" />
      {enviadas.length > 0 && (
        <Tarjeta>
          <h3>Comunicaciones registradas</h3>
          {enviadas.map((c) => (
            <p key={c.id}>
              <Insignia tipo="firmado">Enviada</Insignia> {c.subject.display} · {c.medium?.[0]?.text} · {fechaHora(c.sent)} ·{" "}
              <small>{leerExt(c, EXT.VERIFICACION_IDENTIDAD)}</small>
            </p>
          ))}
        </Tarjeta>
      )}
    </>
  );
}

// ---------- f.6 · Visitas potencialmente evitables (sugerencia) ----------

function VisitasEvitables({ ctx }: { ctx: ContextoExtension }) {
  // Heurística de demo: motivos de visita repetidos con patrón administrativo
  // (renovaciones, justificantes, recetas) → sugerir alternativa sin visita.
  const visitas = ctx.repo.buscar<Encounter>("Encounter");
  const patron = /renovaci[oó]n|justificante|receta|parte de confirmaci[oó]n|tr[aá]mite/i;
  const porPaciente = new Map<string, Encounter[]>();
  for (const e of visitas) {
    if (patron.test(e.reasonCode?.[0]?.text ?? "")) {
      const k = e.subject.reference ?? "";
      porPaciente.set(k, [...(porPaciente.get(k) ?? []), e]);
    }
  }
  const candidatos = [...porPaciente.entries()].filter(([, lista]) => lista.length >= 2);

  if (!candidatos.length) {
    return (
      <Tarjeta>
        <p>Sin patrones detectados con los datos actuales.</p>
        <p className="nota-pie">
          Regla activa: ≥2 visitas con motivo administrativo repetido (renovación de IT, justificantes, recetas) →
          se sugiere una alternativa sin visita presencial. La propuesta siempre pasa por el médico (función 6 del diseño).
        </p>
      </Tarjeta>
    );
  }
  return (
    <>
      {candidatos.map(([pacienteRef, lista]) => (
        <Tarjeta key={pacienteRef} borradorIA>
          <Insignia tipo="ia">Patrón detectado</Insignia>{" "}
          {lista.length} visitas administrativas repetidas — valorar circuito sin visita (renovación telemática, tarea a administración).
        </Tarjeta>
      ))}
    </>
  );
}
