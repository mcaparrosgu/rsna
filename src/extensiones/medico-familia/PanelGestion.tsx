/**
 * EXTENSIÓN 1 · Panel "Gestión" — funciones 2 a 6 del doc. de diseño:
 *   f.2 Programación de visitas (citas propuestas por el scribe → confirmar; editables por el paciente después)
 *   f.3 Informes y trámites con confirmación de datos dudosos antes de finalizar
 *   f.4 Reenvío de peticiones a otros roles (Task trazable)
 *   f.5 Comunicación de resultados normales con verificación de identidad + consentimiento
 *   f.6 Detección de visitas evitables (sugerencia, nunca acción)
 */
import { useState } from "react";
import type { ContextoExtension } from "../../nucleo/extensiones/tipos";
import { Insignia, Seccion, Tarjeta, useCambiosRepositorio } from "../../nucleo/ui/componentes";
import type { Appointment, Communication, Consent, DocumentReference, Encounter, Observation, Patient, Task } from "../../nucleo/fhir/tipos";
import { EXT } from "../../nucleo/fhir/tipos";
import { ahora, fechaCorta, fechaHora, idDeReferencia, leerExt, nombreDe, nuevoId, ponerExt, refDe } from "../../nucleo/fhir/utilidades";

export function crearPanelGestion(ctx: ContextoExtension) {
  return function PanelGestion() {
    useCambiosRepositorio(ctx.repo);
    return (
      <>
        <Seccion titulo="Citas propuestas (detectadas en consulta)"><Citas ctx={ctx} /></Seccion>
        <Seccion titulo="Documentos y trámites"><Documentos ctx={ctx} /></Seccion>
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
    ctx.auditoria.registrar("U", `Cita confirmada en agenda: ${a.description}`, a);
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

// ---------- f.3 · Documentos con confirmación de dato dudoso ----------

function Documentos({ ctx }: { ctx: ContextoExtension }) {
  const borradores = ctx.repo.buscar<DocumentReference>("DocumentReference", (d) => d.docStatus === "preliminary");
  const [confirmaciones, setConfirmaciones] = useState<Record<string, string>>({});

  function firmar(d: DocumentReference) {
    const dato = confirmaciones[d.id]?.trim();
    if (!dato) return; // el diseño exige confirmar el dato dudoso ANTES de finalizar
    d.docStatus = "final";
    d.description = `${d.type?.text} — dato confirmado por el médico: ${dato}`;
    ponerExt(d, EXT.DECISION_HUMANA, "editada");
    ctx.repo.guardar(d);
    ctx.auditoria.registrar("U", `Documento firmado tras confirmación de datos: ${d.type?.text}`, d);
  }

  if (!borradores.length) return <Tarjeta><p>Sin trámites pendientes. Los detectados en consulta (justificantes, transporte…) aparecerán aquí.</p></Tarjeta>;
  return (
    <>
      {borradores.map((d) => (
        <Tarjeta key={d.id} borradorIA>
          <div className="fila separada">
            <strong>{d.type?.text}</strong>
            <Insignia tipo="ia">Borrador · requiere confirmación</Insignia>
          </div>
          <p>Paciente: {d.subject?.display}</p>
          <label>Dato dudoso a confirmar antes de finalizar (fechas, destino del transporte, texto del justificante…)</label>
          <input
            value={confirmaciones[d.id] ?? ""}
            onChange={(e) => setConfirmaciones({ ...confirmaciones, [d.id]: e.target.value })}
            placeholder="Escribe el dato confirmado"
          />
          <div className="fila" style={{ marginTop: "0.4rem" }}>
            <button className="primario" disabled={!confirmaciones[d.id]?.trim()} onClick={() => firmar(d)}>✓ Confirmar dato y firmar</button>
          </div>
        </Tarjeta>
      ))}
    </>
  );
}

// ---------- f.4 · Tareas enrutadas ----------

function Tareas({ ctx }: { ctx: ContextoExtension }) {
  const tareas = ctx.repo.buscar<Task>("Task", (t) => t.code?.text !== "alerta-rpm");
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
// Circuito: resultado normal respaldado por flujo validado → verificación de identidad
// (simulada, DECISIONES D-8) → consentimiento de canal → registro Communication + auditoría.

function Comunicaciones({ ctx }: { ctx: ContextoExtension }) {
  const candidatas = ctx.repo.buscar<Observation>(
    "Observation",
    (o) => o.status === "final" && Boolean(o.note?.some((n) => /dentro de rango/i.test(n.text)))
  );
  const enviadas = ctx.repo.buscar<Communication>("Communication");
  const [canal, setCanal] = useState<Record<string, string>>({});

  function comunicar(o: Observation) {
    const pacienteId = idDeReferencia(o.subject);
    const paciente = pacienteId ? ctx.repo.leer<Patient>("Patient", pacienteId) : undefined;
    if (!paciente) return;
    const consentimiento = ctx.repo.buscar<Consent>(
      "Consent",
      (c) => c.patient.reference === `Patient/${paciente.id}` && c.status === "active" &&
        c.category.some((cat) => cat.text === "comunicacion-resultados") && c.provision?.type === "permit"
    )[0];
    if (!consentimiento) return; // el botón ya está bloqueado; doble guarda

    const c: Communication = {
      resourceType: "Communication",
      id: nuevoId("com"),
      status: "completed",
      subject: refDe("Patient", paciente.id, nombreDe(paciente)),
      recipient: [refDe("Patient", paciente.id, nombreDe(paciente))],
      sender: refDe("Practitioner", ctx.sesion.practitionerId, ctx.sesion.nombre),
      sent: ahora(),
      medium: [{ text: canal[o.id] ?? "llamada" }],
      payload: [{ contentString: `Resultado de "${o.code.text}": dentro de la normalidad. Si tienes dudas, tu centro puede ampliarte la información.` }],
      note: [{ text: `Criterio "normal" respaldado por flujo validado. Consentimiento ${consentimiento.id}.`, time: ahora() }],
    };
    ponerExt(c, EXT.ORIGEN, "ia");
    ponerExt(c, EXT.VERIFICACION_IDENTIDAD, "dni-verificado"); // simulación declarada (D-8)
    ctx.repo.guardar(c);
    // El resultado deja de ser candidato: lo marcamos como comunicado.
    o.note = [...(o.note ?? []), { text: "Comunicado al paciente (ver Communication).", time: ahora() }];
    o.status = "amended";
    ctx.repo.guardar(o);
    ctx.auditoria.registrar("C", `Resultado normal comunicado por ${canal[o.id] ?? "llamada"} con identidad verificada y consentimiento`, c, "comunicacion-resultados-normales");
  }

  return (
    <>
      {candidatas.length === 0 && <Tarjeta><p>Sin resultados normales pendientes de comunicar.</p></Tarjeta>}
      {candidatas.map((o) => {
        const pacienteId = idDeReferencia(o.subject);
        const tieneConsentimiento = Boolean(
          pacienteId &&
          ctx.repo.buscar<Consent>("Consent", (c) => c.patient.reference === `Patient/${pacienteId}` && c.status === "active" && c.category.some((cat) => cat.text === "comunicacion-resultados") && c.provision?.type === "permit").length
        );
        const paciente = pacienteId ? ctx.repo.leer<Patient>("Patient", pacienteId) : undefined;
        return (
          <Tarjeta key={o.id} borradorIA>
            <div className="fila separada">
              <span><strong>{o.code.text}</strong> · {paciente ? nombreDe(paciente) : "—"} · {fechaCorta(o.effectiveDateTime)}</span>
              <Insignia tipo="ia">Candidato a comunicación automática</Insignia>
            </div>
            <p>{o.note?.[0]?.text}</p>
            {tieneConsentimiento ? (
              <div className="fila">
                <label style={{ margin: 0 }}>Canal consentido</label>
                <select style={{ width: "auto" }} value={canal[o.id] ?? "llamada"} onChange={(e) => setCanal({ ...canal, [o.id]: e.target.value })}>
                  <option value="llamada">Llamada (agente IA)</option>
                  <option value="email">Email</option>
                  <option value="whatsapp">WhatsApp</option>
                </select>
                <button className="primario" onClick={() => comunicar(o)}>Verificar identidad y comunicar</button>
              </div>
            ) : (
              <p><Insignia tipo="alerta">Bloqueado</Insignia> Sin consentimiento activo de comunicación de resultados: no se comunica (RGPD).</p>
            )}
            <p className="nota-pie">Solo resultados cuyo criterio "normal" respalda el flujo clínico validado. Verificación de identidad simulada en esta fase (DECISIONES D-8).</p>
          </Tarjeta>
        );
      })}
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
