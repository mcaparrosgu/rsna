/**
 * EXTENSIÓN 6 · Panel "Interconsultas" del especialista hospitalario
 * (H-6 / B-06-5 y C-10 · nudo del mapa: "interconsultas sin soporte de
 * decisión; interrupciones telefónicas" — sustituye el circuito de
 * papel + llamada por una consulta asincrónica trazable).
 *
 * MODELO (GAPS G-21, patrón Advice & Guidance del NHS e-RS sobre FHIR R4):
 *   · ServiceRequest  = la petición clínica (categoría "interconsulta",
 *     code = especialidad destino, reasonCode = pregunta, note = dossier IA).
 *   · Task            = el seguimiento, con businessStatus como fase legible
 *     (pendiente → respondida → cerrada), la MISMA disciplina de fases que
 *     las derivaciones de AP-13 (G-17). El enrutado usa Task.owner por
 *     especialidad, igual que el resto de TASK del núcleo.
 *   · Task.restriction.period.end = plazo orientativo (24 h urgente / 48 h
 *     ordinaria, los tiempos de respuesta asincrónica que describe el Mapa).
 *   · Al CERRAR, el hilo completo queda en la HC del paciente como
 *     DocumentReference `final` ("respuesta documentada automáticamente").
 *
 * SELECTOR DE ESPECIALIDAD (lista ABIERTA): el catálogo vive en el núcleo
 * (nucleo/fhir/especialidades) y siempre admite texto libre; la especialidad
 * efectiva del profesional viaja en su PractitionerRole.code (campo estándar
 * FHIR), y cambiarla queda auditado.
 *
 * Validación humana intacta (D-16): la IA compila el dossier y SUGIERE la
 * prioridad con su porqué; la prioridad final, la respuesta y el cierre son
 * siempre decisiones firmadas por un profesional y auditadas.
 */
import { useMemo, useState } from "react";
import type { ContextoExtension } from "../../nucleo/extensiones/tipos";
import { Insignia, Seccion, Tarjeta, useCambiosRepositorio } from "../../nucleo/ui/componentes";
import type {
  Condition, DocumentReference, MedicationRequest, Patient, PractitionerRole, ServiceRequest, Task,
} from "../../nucleo/fhir/tipos";
import { CODIGOS_TAREA, EXT } from "../../nucleo/fhir/tipos";
import { ahora, edad, fechaHora, idDeReferencia, nombreDe, nuevoId, ponerExt, refDe } from "../../nucleo/fhir/utilidades";
import { ESPECIALIDADES, etiquetaEspecialidad, normalizarEspecialidad } from "../../nucleo/fhir/especialidades";
import { ingresosDePlanta, observacionesDe } from "../../nucleo/fhir/planta";
import { riesgoDeIngreso } from "../../nucleo/ui/hospital/riesgo";

const OTRA = "__otra__";

export function crearPanelEspecialista(ctx: ContextoExtension) {
  return function PanelEspecialista() {
    useCambiosRepositorio(ctx.repo);

    // ---------- Mi especialidad (PractitionerRole.code, campo estándar) ----------
    const miRol = ctx.repo.buscar<PractitionerRole>(
      "PractitionerRole",
      (r) => idDeReferencia(r.practitioner) === ctx.sesion.practitionerId
    )[0];
    const miEspecialidad = miRol?.code?.[0]?.text ?? "";
    const [textoOtra, setTextoOtra] = useState("");

    function cambiarEspecialidad(valor: string) {
      const clave = normalizarEspecialidad(valor);
      if (!clave) return;
      const rol: PractitionerRole = miRol ?? {
        resourceType: "PractitionerRole", id: nuevoId("rol"),
        practitioner: refDe("Practitioner", ctx.sesion.practitionerId, ctx.sesion.nombre),
      };
      rol.code = [{ text: clave }];
      ctx.repo.guardar(rol);
      ctx.auditoria.registrar("U", `Especialidad del profesional establecida: ${clave}`, rol, "interconsulta");
      setTextoOtra("");
    }

    // ---------- Bandeja: cola priorizada por urgencia y plazo (C-10) ----------
    const tareas = ctx.repo.buscar<Task>("Task", (t) => t.code?.text === CODIGOS_TAREA.INTERCONSULTA);
    const ordenar = (a: Task, b: Task) =>
      (a.priority === "urgent" ? 0 : 1) - (b.priority === "urgent" ? 0 : 1) ||
      (a.restriction?.period?.end ?? "").localeCompare(b.restriction?.period?.end ?? "");
    const recibidas = tareas.filter((t) => t.owner?.display === miEspecialidad).sort(ordenar);
    const enviadas = tareas
      .filter((t) => idDeReferencia(t.requester) === ctx.sesion.practitionerId)
      .sort(ordenar);
    const abiertas = recibidas.filter((t) => t.businessStatus?.text === "pendiente").length;

    return (
      <>
        <Seccion
          titulo="Mi especialidad"
          extra={
            <span className="fila">
              <select
                style={{ width: "auto" }}
                value={ESPECIALIDADES.includes(miEspecialidad) ? miEspecialidad : miEspecialidad ? OTRA : ""}
                onChange={(e) => e.target.value !== OTRA && e.target.value && cambiarEspecialidad(e.target.value)}
              >
                <option value="">— elegir —</option>
                {ESPECIALIDADES.map((e) => <option key={e} value={e}>{etiquetaEspecialidad(e)}</option>)}
                <option value={OTRA}>Otra…</option>
              </select>
              <input
                style={{ width: "12rem" }} placeholder="Otra especialidad (texto libre)"
                value={textoOtra} onChange={(e) => setTextoOtra(e.target.value)}
              />
              <button onClick={() => cambiarEspecialidad(textoOtra)} disabled={!textoOtra.trim()}>Fijar</button>
            </span>
          }
        >
          <p className="suave" style={{ margin: 0 }}>
            {miEspecialidad
              ? <>Recibes las interconsultas dirigidas a <strong>{etiquetaEspecialidad(miEspecialidad)}</strong>. La lista es abierta: cualquier especialidad nueva se escribe y queda registrada (PractitionerRole, auditado).</>
              : "Elige tu especialidad para ver tu bandeja de interconsultas."}
          </p>
        </Seccion>

        <Seccion titulo={`Interconsultas recibidas · ${abiertas} pendiente(s), cola por urgencia y plazo`}>
          {recibidas.length === 0 && <p>No hay interconsultas dirigidas a tu especialidad.</p>}
          {recibidas.map((t) => <TarjetaInterconsulta key={t.id} ctx={ctx} tarea={t} soyDestino />)}
        </Seccion>

        <NuevaInterconsulta ctx={ctx} miEspecialidad={miEspecialidad} />

        <Seccion titulo="Interconsultas enviadas por mí">
          {enviadas.length === 0 && <p>No has enviado interconsultas.</p>}
          {enviadas.map((t) => <TarjetaInterconsulta key={t.id} ctx={ctx} tarea={t} soyDestino={false} />)}
        </Seccion>
      </>
    );
  };
}

// ---------- Una interconsulta: hilo, estado y acciones según quién eres ----------

function TarjetaInterconsulta({ ctx, tarea, soyDestino }: { ctx: ContextoExtension; tarea: Task; soyDestino: boolean }) {
  const [respuesta, setRespuesta] = useState("");
  const srId = idDeReferencia(tarea.focus);
  const sr = srId ? ctx.repo.leer<ServiceRequest>("ServiceRequest", srId) : undefined;
  const estado = tarea.businessStatus?.text ?? "pendiente";
  const limite = tarea.restriction?.period?.end;
  const fueraDePlazo = estado === "pendiente" && limite && new Date(limite).getTime() < Date.now();
  const soySolicitante = idDeReferencia(tarea.requester) === ctx.sesion.practitionerId;

  function responder() {
    if (!respuesta.trim()) return;
    tarea.note = [
      ...(tarea.note ?? []),
      { authorReference: refDe("Practitioner", ctx.sesion.practitionerId, ctx.sesion.nombre), time: ahora(), text: respuesta.trim() },
    ];
    tarea.status = "in-progress";
    tarea.businessStatus = { text: "respondida" };
    ctx.repo.guardar(tarea);
    ctx.auditoria.registrar("U", `Interconsulta respondida por ${ctx.sesion.nombre} (${tarea.description ?? ""})`, tarea, "interconsulta");
    ctx.eventos.publicar("interconsulta.respondida", { task: tarea.id });
    setRespuesta("");
  }

  function cerrar() {
    // El hilo completo queda en la HC del paciente como documento final
    // (C-10: "respuesta documentada automáticamente, no requiere llamada").
    const hilo = [
      `INTERCONSULTA CERRADA · ${tarea.description ?? ""}`,
      `Solicitante: ${tarea.requester?.display ?? "—"} · Destino: ${etiquetaEspecialidad(tarea.owner?.display ?? "")}`,
      `Pregunta clínica: ${sr?.reasonCode?.[0]?.text ?? "—"}`,
      ``,
      ...(tarea.note ?? []).map((n) => `[${fechaHora(n.time)}] ${n.authorReference?.display ?? "—"}: ${n.text}`),
    ].join("\n");
    const doc: DocumentReference = {
      resourceType: "DocumentReference", id: nuevoId("ic-doc"), status: "current", docStatus: "final",
      type: { text: "Interconsulta" },
      subject: tarea.for,
      date: ahora(),
      author: [refDe("Practitioner", ctx.sesion.practitionerId, ctx.sesion.nombre)],
      description: tarea.description,
      content: [{ attachment: { contentType: "text/plain", data: btoa(unescape(encodeURIComponent(hilo))), title: "interconsulta.txt" } }],
    };
    ctx.repo.guardar(doc);
    tarea.status = "completed";
    tarea.businessStatus = { text: "cerrada" };
    ctx.repo.guardar(tarea);
    if (sr) { sr.status = "completed"; ctx.repo.guardar(sr); }
    ctx.auditoria.registrar("U", `Interconsulta cerrada por ${ctx.sesion.nombre}; hilo archivado en la HC del paciente`, tarea, "interconsulta");
    ctx.auditoria.registrar("C", `Documento de interconsulta archivado en la HC (${tarea.for?.display ?? ""})`, doc, "interconsulta");
    ctx.eventos.publicar("interconsulta.cerrada", { task: tarea.id });
  }

  return (
    <Tarjeta>
      <div className="fila separada">
        <h3>{tarea.for?.display ?? "Paciente"} · {soyDestino ? `de ${tarea.requester?.display ?? "—"}` : `a ${etiquetaEspecialidad(tarea.owner?.display ?? "")}`}</h3>
        <span className="fila">
          {tarea.priority === "urgent" && <Insignia tipo="alerta">urgente · 24 h</Insignia>}
          {fueraDePlazo && <Insignia tipo="alerta">fuera de plazo</Insignia>}
          <Insignia tipo={estado === "cerrada" ? "firmado" : estado === "respondida" ? "aviso" : "neutra"}>Estado: {estado}</Insignia>
        </span>
      </div>
      <p style={{ margin: "0.2rem 0" }}><strong>Pregunta:</strong> {sr?.reasonCode?.[0]?.text ?? "—"}</p>
      <p className="suave" style={{ margin: 0 }}>
        Creada {fechaHora(tarea.authoredOn)}{limite ? ` · plazo orientativo hasta ${fechaHora(limite)}` : ""}
      </p>
      {sr?.note?.[0]?.text && (
        <details><summary>Dossier automático adjunto (compilado por IA — agrega lo registrado)</summary>
          <pre style={{ whiteSpace: "pre-wrap" }}>{sr.note[0].text}</pre>
        </details>
      )}
      {(tarea.note ?? []).length > 0 && (
        <div style={{ marginTop: "0.4rem" }}>
          <label>Hilo de la interconsulta (trazable)</label>
          {(tarea.note ?? []).map((n, i) => (
            <p key={i} className="dato-clinico">[{fechaHora(n.time)}] <strong>{n.authorReference?.display ?? "—"}</strong>: {n.text}</p>
          ))}
        </div>
      )}
      {soyDestino && estado === "pendiente" && (
        <div style={{ marginTop: "0.5rem" }}>
          <textarea placeholder="Tu respuesta clínica…" value={respuesta} onChange={(e) => setRespuesta(e.target.value)} />
          <button className="primario" onClick={responder} disabled={!respuesta.trim()}>✓ Firmar respuesta</button>
          <p className="nota-pie">La respuesta queda en el hilo con tu nombre y hora, y el solicitante la ve sin llamada telefónica (AuditEvent, D-16).</p>
        </div>
      )}
      {soySolicitante && estado === "respondida" && (
        <div style={{ marginTop: "0.5rem" }}>
          <button className="primario" onClick={cerrar}>✓ Dar por resuelta y archivar en la HC</button>
          <p className="nota-pie">Cerrar la interconsulta guarda el hilo completo como documento final en la historia del paciente.</p>
        </div>
      )}
    </Tarjeta>
  );
}

// ---------- Nueva interconsulta: dossier IA + prioridad sugerida, firma humana ----------

function NuevaInterconsulta({ ctx, miEspecialidad }: { ctx: ContextoExtension; miEspecialidad: string }) {
  const pacientes = ctx.repo.buscar<Patient>("Patient", () => true);
  const [pacienteId, setPacienteId] = useState("");
  const [destino, setDestino] = useState("");
  const [textoOtra, setTextoOtra] = useState("");
  const [pregunta, setPregunta] = useState("");
  const [prioridad, setPrioridad] = useState<"routine" | "urgent">("routine");

  const compilado = useMemo(() => {
    const paciente = pacientes.find((p) => p.id === pacienteId);
    if (!paciente) return undefined;
    const pid = `Patient/${paciente.id}`;
    const problemas = ctx.repo.buscar<Condition>("Condition", (c) => c.subject.reference === pid && c.clinicalStatus?.text === "active");
    const medicaciones = ctx.repo.buscar<MedicationRequest>("MedicationRequest", (m) => m.subject.reference === pid && m.status === "active");
    const obs = observacionesDe(ctx.repo, paciente.id);
    const informes = ctx.repo.buscar<DocumentReference>("DocumentReference", (d) => d.subject?.reference === pid && d.docStatus === "final").slice(0, 4);
    const ingreso = ingresosDePlanta(ctx.repo).find((i) => i.paciente?.id === paciente.id);
    return ctx.ia.compilarDossierInterconsulta({
      paciente: nombreDe(paciente),
      edad: edad(paciente.birthDate),
      problemasActivos: problemas.map((c) => ({ texto: c.code.text ?? "", codigo: c.code.coding?.[0]?.code })),
      medicacionActiva: medicaciones.map((m) => m.medicationCodeableConcept.text ?? ""),
      ultimasConstantes: obs.slice(0, 4).map((o) =>
        `${o.code.text}: ${o.valueQuantity ? `${o.valueQuantity.value} ${o.valueQuantity.unit ?? ""}`.trim() : o.component ? o.component.map((c) => c.valueQuantity?.value).join("/") : o.note?.[0]?.text ?? "—"}`),
      informesPrevios: informes.map((d) => `${d.type?.text ?? "Documento"} · ${fechaHora(d.date)}`),
      riesgoReingreso: ingreso ? riesgoDeIngreso(ctx, paciente.id, ingreso.encounter) : undefined,
      news2: obs.length ? ctx.ia.calcularNEWS2(obs) : undefined,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pacienteId]);

  const destinoFinal = normalizarEspecialidad(destino === OTRA ? textoOtra : destino);

  function crear() {
    const paciente = pacientes.find((p) => p.id === pacienteId);
    if (!paciente || !destinoFinal || pregunta.trim().length < 15 || !compilado) return;
    const creada = ahora();
    const limite = new Date(Date.now() + (prioridad === "urgent" ? 24 : 48) * 3600 * 1000).toISOString();
    const sr: ServiceRequest = {
      resourceType: "ServiceRequest", id: nuevoId("sr-ic"), status: "active", intent: "order",
      priority: prioridad,
      category: [{ text: "interconsulta" }],
      code: { text: destinoFinal },
      subject: refDe("Patient", paciente.id, nombreDe(paciente)),
      requester: refDe("Practitioner", ctx.sesion.practitionerId, ctx.sesion.nombre),
      reasonCode: [{ text: pregunta.trim() }],
      note: [{ text: compilado.dossier, time: creada }],
      authoredOn: creada,
    };
    // AUD-5 (D-16): la prioridad sugerida por la IA (compilado.prioridadSugerida)
    // puede confirmarse tal cual o editarse; queda registrado, igual que ya
    // hace nucleo/ui/hospital/PanelAlta.tsx con el informe de alta.
    ponerExt(sr, EXT.DECISION_HUMANA, prioridad === compilado.prioridadSugerida ? "aceptada" : "editada");
    ctx.repo.guardar(sr);
    const tarea: Task = {
      resourceType: "Task", id: nuevoId("t-ic"), status: "requested", intent: "order",
      priority: prioridad,
      code: { text: CODIGOS_TAREA.INTERCONSULTA },
      businessStatus: { text: "pendiente" },
      description: `Interconsulta a ${destinoFinal} · ${nombreDe(paciente)}`,
      for: refDe("Patient", paciente.id, nombreDe(paciente)),
      focus: refDe("ServiceRequest", sr.id, "Interconsulta"),
      requester: refDe("Practitioner", ctx.sesion.practitionerId, ctx.sesion.nombre),
      owner: { display: destinoFinal },
      restriction: { period: { end: limite } },
      authoredOn: creada,
    };
    ctx.repo.guardar(tarea);
    // AUD-4: la interconsulta crea DOS recursos (ServiceRequest + Task) en un
    // solo acto de firma; cada uno necesita su propio AuditEvent enlazado por
    // entity.what, no solo el Task.
    ctx.auditoria.auditarCreacionMultiple(
      [
        {
          recurso: sr,
          descripcion: `Petición de interconsulta a ${destinoFinal} creada con dossier IA adjunto (prioridad ${prioridad} firmada por ${ctx.sesion.nombre})`,
          decisionHumana: prioridad === compilado.prioridadSugerida ? "aceptada" : "editada", // D-38: mismo valor que la línea 276 sobre sr
        },
        { recurso: tarea, descripcion: `Interconsulta a ${destinoFinal} creada con dossier IA adjunto (prioridad ${prioridad} firmada por ${ctx.sesion.nombre})` },
      ],
      "interconsulta"
    );
    ctx.eventos.publicar("interconsulta.creada", { task: tarea.id, destino: destinoFinal });
    setPregunta(""); setPacienteId(""); setDestino(""); setTextoOtra("");
  }

  return (
    <Seccion titulo="Nueva interconsulta (asincrónica, sin llamada telefónica)">
      <Tarjeta>
        <div className="rejilla-2">
          <div>
            <label>Paciente</label>
            <select value={pacienteId} onChange={(e) => setPacienteId(e.target.value)}>
              <option value="">— elegir —</option>
              {pacientes.map((p) => <option key={p.id} value={p.id}>{nombreDe(p)}</option>)}
            </select>
            <label style={{ marginTop: "0.5rem" }}>Especialidad de destino (lista abierta)</label>
            <select value={destino} onChange={(e) => setDestino(e.target.value)}>
              <option value="">— elegir —</option>
              {ESPECIALIDADES.filter((e) => e !== miEspecialidad).map((e) => <option key={e} value={e}>{etiquetaEspecialidad(e)}</option>)}
              <option value={OTRA}>Otra…</option>
            </select>
            {destino === OTRA && <input placeholder="Escribe la especialidad" value={textoOtra} onChange={(e) => setTextoOtra(e.target.value)} />}
            <label style={{ marginTop: "0.5rem" }}>Prioridad (la firmas tú)</label>
            <select value={prioridad} onChange={(e) => setPrioridad(e.target.value as "routine" | "urgent")}>
              <option value="routine">Ordinaria · plazo 48 h</option>
              <option value="urgent">Urgente · plazo 24 h</option>
            </select>
            {compilado && (
              <p className="nota-pie">
                Prioridad sugerida por IA: <strong>{compilado.prioridadSugerida === "urgent" ? "urgente" : "ordinaria"}</strong> — {compilado.porque.join("; ")}. La decisión es tuya.
              </p>
            )}
          </div>
          <div>
            <label>Pregunta clínica (≥15 caracteres)</label>
            <textarea style={{ minHeight: 96 }} value={pregunta} onChange={(e) => setPregunta(e.target.value)} placeholder="Qué necesitas del otro especialista y por qué…" />
            {compilado && (
              <details><summary>Dossier que se adjuntará (compilado por IA)</summary>
                <pre style={{ whiteSpace: "pre-wrap" }}>{compilado.dossier}</pre>
              </details>
            )}
          </div>
        </div>
        <button className="primario" style={{ marginTop: "0.5rem" }} onClick={crear} disabled={!pacienteId || !destinoFinal || pregunta.trim().length < 15}>
          ✓ Firmar y enviar interconsulta
        </button>
        <p className="nota-pie">
          Sustituye el circuito papel + llamada: petición trazable (ServiceRequest), fase visible (Task.businessStatus:
          pendiente → respondida → cerrada, patrón NHS e-RS A&G — GAPS G-21) y todo auditado.
        </p>
      </Tarjeta>
    </Seccion>
  );
}
