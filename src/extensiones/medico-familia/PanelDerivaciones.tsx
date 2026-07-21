/**
 * EXTENSIÓN 1 · Panel "Derivaciones" (A-06-5 + función 1 del doc. de diseño).
 * - Recoge las derivaciones PROPUESTAS por el scribe y permite crearlas a mano.
 * - Tres opciones: (a) derivación directa, (b) interconsulta previa, (c) recomendación IA según HC.
 * - Volante estructurado (ServiceRequest) con prioridad SUGERIDA y explicada
 *   (ordinaria/preferente/urgente — D-9, GAPS G-3).
 * - Nada entra en lista de espera sin la FIRMA del médico (intent proposal → order).
 * - Re-priorización posible solo con autorización explícita → AuditEvent.
 */
import { useState } from "react";
import type { ContextoExtension } from "../../nucleo/extensiones/tipos";
import { Insignia, Seccion, Tarjeta, useCambiosRepositorio } from "../../nucleo/ui/componentes";
import type { Condition, DocumentReference, MedicationRequest, Observation, Patient, ServiceRequest, Task } from "../../nucleo/fhir/tipos";
import { CODIGOS_TAREA, EXT } from "../../nucleo/fhir/tipos";
import { ahora, edad, fechaCorta, idDeReferencia, leerExt, nombreDe, nuevoId, ponerExt, refDe } from "../../nucleo/fhir/utilidades";

/** Escala de derivación: 3 estadios (D-9, GAPS G-3). No incluye "stat" —
 *  ese valor está reservado para riesgo vital inmediato (NEWS2, PanelPlanta.tsx),
 *  no para una derivación diferida. */
const ETIQUETA_PRIORIDAD: Record<string, string> = {
  asap: "Urgente",
  urgent: "Preferente",
  routine: "Ordinaria",
};

/** Tiempo orientativo de espera por prioridad (demo — en producción, datos reales de la lista). */
const ESPERA_ORIENTATIVA: Record<string, string> = {
  asap: "≤ 30 días",
  urgent: "≤ 60 días",
  routine: "90–180 días",
};

type Via = "directa" | "interconsulta" | "recomendacion-ia";

export function crearPanelDerivaciones(ctx: ContextoExtension) {
  return function PanelDerivaciones() {
    useCambiosRepositorio(ctx.repo);
    const pacientes = ctx.repo.buscar<Patient>("Patient");
    const esDerivacion = (s: ServiceRequest) => !s.category?.some((c) => c.text === "peticion-prueba");
    const borradores = ctx.repo.buscar<ServiceRequest>("ServiceRequest", (s) => esDerivacion(s) && s.status === "draft");
    const enLista = ctx.repo.buscar<ServiceRequest>("ServiceRequest", (s) => esDerivacion(s) && s.status === "active");

    return (
      <>
        <Seccion titulo="Nueva derivación">
          <FormularioDerivacion ctx={ctx} pacientes={pacientes} />
        </Seccion>

        <Seccion titulo={`Borradores pendientes de firma (${borradores.length})`}>
          {borradores.length === 0 && <Tarjeta><p>No hay borradores. Los detectados en consulta por el scribe aparecerán aquí.</p></Tarjeta>}
          {borradores.map((sr) => <TarjetaBorrador key={sr.id} ctx={ctx} sr={sr} />)}
        </Seccion>

        <Seccion titulo={`En lista de espera (${enLista.length})`}>
          {enLista.length === 0 && <Tarjeta><p>Sin derivaciones activas.</p></Tarjeta>}
          {enLista.map((sr) => <TarjetaEnLista key={sr.id} ctx={ctx} sr={sr} />)}
        </Seccion>
      </>
    );
  };
}

// ---------- Crear derivación (las 3 vías del diseño) ----------

function FormularioDerivacion({ ctx, pacientes }: { ctx: ContextoExtension; pacientes: Patient[] }) {
  const [pacienteId, setPacienteId] = useState(pacientes[0]?.id ?? "");
  const [especialidad, setEspecialidad] = useState("");
  const [motivo, setMotivo] = useState("");
  const [via, setVia] = useState<Via>("directa");

  function crear() {
    const paciente = ctx.repo.leer<Patient>("Patient", pacienteId);
    if (!paciente || !especialidad.trim()) return;
    const sr: ServiceRequest = {
      resourceType: "ServiceRequest",
      id: nuevoId("der"),
      status: "draft",
      intent: "proposal",
      category: [{ text: "derivacion" }],
      code: { text: especialidad.trim() },
      subject: refDe("Patient", paciente.id, nombreDe(paciente)),
      requester: refDe("Practitioner", ctx.sesion.practitionerId, ctx.sesion.nombre),
      reasonCode: motivo ? [{ text: motivo }] : undefined,
      authoredOn: ahora(),
      note: [{ text: `Vía elegida: ${via}`, time: ahora() }],
    };
    ponerExt(sr, EXT.ORIGEN, via === "recomendacion-ia" ? "ia" : "humano");
    ctx.repo.guardar(sr);
    ctx.auditoria.registrar("C", `Borrador de derivación creado (vía ${via}) a ${especialidad}`, sr, "priorizacion-derivacion");
    setEspecialidad("");
    setMotivo("");
  }

  return (
    <Tarjeta>
      <div className="rejilla-2">
        <div>
          <label>Paciente</label>
          <select value={pacienteId} onChange={(e) => setPacienteId(e.target.value)}>
            {pacientes.map((p) => <option key={p.id} value={p.id}>{nombreDe(p)}</option>)}
          </select>
          <label style={{ marginTop: "0.5rem" }}>Especialidad de destino</label>
          <input value={especialidad} onChange={(e) => setEspecialidad(e.target.value)} placeholder="Traumatología, Cardiología…" />
        </div>
        <div>
          <label>Vía (diseño: 3 opciones)</label>
          <select value={via} onChange={(e) => setVia(e.target.value as Via)}>
            <option value="directa">a · Derivación directa</option>
            <option value="interconsulta">b · Interconsulta previa con especialista (anclaje A-06-6)</option>
            <option value="recomendacion-ia">c · Recomendación de la IA según la HC</option>
          </select>
          <label style={{ marginTop: "0.5rem" }}>Motivo clínico</label>
          <input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Lumbalgia de 3 semanas sin respuesta a…" />
        </div>
      </div>
      {via === "interconsulta" && (
        <p className="nota-pie">
          La interconsulta con soporte IA (A-06-6) está <strong>preparada, no construida</strong>: el borrador se creará
          igual y quedará anotada la vía elegida.
        </p>
      )}
      <div className="fila" style={{ marginTop: "0.6rem" }}>
        <button className="primario" onClick={crear} disabled={!especialidad.trim()}>Crear borrador de volante</button>
      </div>
    </Tarjeta>
  );
}

// ---------- Borrador → priorización sugerida → firma ----------

function TarjetaBorrador({ ctx, sr }: { ctx: ContextoExtension; sr: ServiceRequest }) {
  const pacienteId = idDeReferencia(sr.subject);
  const paciente = pacienteId ? ctx.repo.leer<Patient>("Patient", pacienteId) : undefined;
  const condiciones = pacienteId
    ? ctx.repo.buscar<Condition>("Condition", (c) => c.subject.reference === `Patient/${pacienteId}`)
    : [];

  const [sospechaMaligna, setSospechaMaligna] = useState(false);
  const [dolorIncapacitante, setDolorIncapacitante] = useState(false);
  const [deterioro, setDeterioro] = useState(false);

  const sugerencia = ctx.ia.priorizarDerivacion({
    motivo: sr.reasonCode?.[0]?.text ?? sr.note?.map((n) => n.text).join(" ") ?? "",
    sospechaMaligna,
    dolorIncapacitante,
    deterioroProgresivo: deterioro,
    edad: edad(paciente?.birthDate),
  });
  const [prioridadElegida, setPrioridadElegida] = useState<ServiceRequest["priority"] | null>(null);
  const prioridadFinal = prioridadElegida ?? sugerencia.priority;

  function firmar() {
    sr.status = "active";
    sr.intent = "order";
    sr.priority = prioridadFinal;
    sr.requester = refDe("Practitioner", ctx.sesion.practitionerId, ctx.sesion.nombre);
    ponerExt(sr, EXT.DECISION_HUMANA, prioridadFinal === sugerencia.priority ? "aceptada" : "editada");
    sr.note = [
      ...(sr.note ?? []),
      { text: `Prioridad sugerida: ${ETIQUETA_PRIORIDAD[sugerencia.priority]} (${sugerencia.porque.join("; ")}). Firmada como ${ETIQUETA_PRIORIDAD[prioridadFinal!]}.`, time: ahora() },
    ];

    // AP-13 (A-13-1) · Volante ENRIQUECIDO generado desde la HC (nudo D-2 del
    // mapa: el especialista recibe contexto, no "1-2 palabras").
    if (paciente) {
      const pid = `Patient/${paciente.id}`;
      const medicaciones = ctx.repo.buscar<MedicationRequest>("MedicationRequest", (m) => m.subject.reference === pid && m.status === "active");
      const observaciones = ctx.repo.buscar<Observation>("Observation", (o) => o.subject.reference === pid && Boolean(o.valueQuantity)).slice(0, 3);
      const pruebas = ctx.repo.buscar<ServiceRequest>("ServiceRequest", (s) => s.subject.reference === pid && Boolean(s.category?.some((c) => c.text === "peticion-prueba")));
      const texto = ctx.ia.redactarVolante({
        paciente: nombreDe(paciente),
        edad: edad(paciente.birthDate),
        especialidad: sr.code?.text ?? "",
        motivo: sr.reasonCode?.[0]?.text ?? "",
        prioridadEtiqueta: ETIQUETA_PRIORIDAD[prioridadFinal!],
        problemasActivos: condiciones.map((c) => c.code.text ?? ""),
        medicacionActiva: medicaciones.map((m) => m.medicationCodeableConcept.text ?? ""),
        ultimosDatos: observaciones.map((o) => `${o.code.text} ${o.valueQuantity?.value} ${o.valueQuantity?.unit} (${fechaCorta(o.effectiveDateTime)})`),
        pruebasPedidas: pruebas.map((p) => p.code?.text ?? ""),
      });
      const volante: DocumentReference = {
        resourceType: "DocumentReference",
        id: nuevoId("vol"),
        status: "current",
        docStatus: "final", // se firma junto con la derivación
        type: { text: "Volante de derivación" },
        subject: refDe("Patient", paciente.id, nombreDe(paciente)),
        date: ahora(),
        author: [refDe("Practitioner", ctx.sesion.practitionerId, ctx.sesion.nombre)],
        description: `Volante enriquecido → ${sr.code?.text}`,
        content: [{ attachment: { contentType: "text/plain", data: btoa(unescape(encodeURIComponent(texto))), title: "volante.txt" } }],
      };
      ponerExt(volante, EXT.ORIGEN, "ia");
      ponerExt(volante, EXT.DECISION_HUMANA, "aceptada");
      ctx.repo.guardar(volante);
      sr.supportingInfo = [...(sr.supportingInfo ?? []), refDe("DocumentReference", volante.id, "Volante enriquecido")];
    }

    ctx.repo.guardar(sr);

    // AP-13 (A-13-2) · Hilo de SEGUIMIENTO de la derivación (Task con
    // businessStatus): deja de ser "lanzar y olvidar" (nudo D-1 del mapa).
    const seguimiento: Task = {
      resourceType: "Task",
      id: nuevoId("seg"),
      status: "in-progress",
      intent: "order",
      priority: sr.priority,
      code: { text: CODIGOS_TAREA.SEGUIMIENTO_DERIVACION },
      businessStatus: { text: "enviada al hospital" },
      description: `Seguimiento de la derivación de ${sr.subject.display} a ${sr.code?.text}`,
      for: sr.subject,
      requester: refDe("Practitioner", ctx.sesion.practitionerId, ctx.sesion.nombre),
      owner: { display: "administracion" },
      focus: refDe("ServiceRequest", sr.id),
      authoredOn: ahora(),
    };
    ctx.repo.guardar(seguimiento);

    ctx.auditoria.registrar(
      "U",
      `Derivación firmada a ${sr.code?.text} con prioridad ${ETIQUETA_PRIORIDAD[prioridadFinal!]} (sugerencia IA ${prioridadFinal === sugerencia.priority ? "aceptada" : "modificada"}); volante enriquecido adjunto y seguimiento abierto`,
      sr,
      "priorizacion-derivacion",
      prioridadFinal === sugerencia.priority ? "aceptada" : "editada" // D-38: mismo valor que la línea 157 sobre sr
    );
    ctx.eventos.publicar("derivacion.firmada", sr.id);
  }

  return (
    <Tarjeta borradorIA={leerExt(sr, EXT.ORIGEN) === "ia"}>
      <div className="fila separada">
        <h3>{sr.subject.display} → {sr.code?.text ?? "(especialidad sin definir)"}</h3>
        <Insignia tipo="ia">{leerExt(sr, EXT.ORIGEN) === "ia" ? "Propuesta de IA · sin firmar" : "Borrador · sin firmar"}</Insignia>
      </div>
      <p><strong>Motivo:</strong> {sr.reasonCode?.[0]?.text ?? "—"} <small>{sr.note?.[0]?.text}</small></p>
      <p><strong>Contexto de la HC:</strong> {condiciones.map((c) => c.code.text).join(" · ") || "sin problemas activos registrados"}</p>

      <label style={{ marginTop: "0.5rem" }}>Criterios de priorización (marca lo que aplique)</label>
      <div className="fila">
        <label style={{ fontWeight: 400 }}><input type="checkbox" style={{ width: "auto" }} checked={sospechaMaligna} onChange={(e) => setSospechaMaligna(e.target.checked)} /> Sospecha de malignidad</label>
        <label style={{ fontWeight: 400 }}><input type="checkbox" style={{ width: "auto" }} checked={dolorIncapacitante} onChange={(e) => setDolorIncapacitante(e.target.checked)} /> Dolor incapacitante</label>
        <label style={{ fontWeight: 400 }}><input type="checkbox" style={{ width: "auto" }} checked={deterioro} onChange={(e) => setDeterioro(e.target.checked)} /> Deterioro progresivo</label>
      </div>

      <p style={{ marginTop: "0.5rem" }}>
        <Insignia tipo="ia">Prioridad sugerida: {sugerencia.etiqueta}</Insignia>{" "}
        <small>Porqué: {sugerencia.porque.join(" · ")}</small>
      </p>

      <div className="fila" style={{ marginTop: "0.4rem" }}>
        <label style={{ margin: 0 }}>Firmar con prioridad</label>
        <select style={{ width: "auto" }} value={prioridadFinal} onChange={(e) => setPrioridadElegida(e.target.value as ServiceRequest["priority"])}>
          {Object.entries(ETIQUETA_PRIORIDAD).map(([v, e]) => <option key={v} value={v}>{e}</option>)}
        </select>
        <button className="primario" onClick={firmar}>✓ Firmar y enviar derivación</button>
        <button onClick={() => { sr.status = "revoked"; ctx.repo.guardar(sr); ctx.auditoria.registrar("U", "Borrador de derivación descartado", sr, "priorizacion-derivacion"); }}>Descartar</button>
      </div>
      <p className="nota-pie">La sugerencia es explicable y rechazable; la prioridad la firma el médico (AI Act art. 14 · alto riesgo — ver supervision-normativas/).</p>
    </Tarjeta>
  );
}

// ---------- En lista: estado + tiempo estimado + re-priorización autorizada ----------

function TarjetaEnLista({ ctx, sr }: { ctx: ContextoExtension; sr: ServiceRequest }) {
  // AP-13 · Fase de tramitación visible para el médico (fin del "lanzar y olvidar").
  const seguimiento = ctx.repo.buscar<Task>(
    "Task",
    (t) => t.code?.text === CODIGOS_TAREA.SEGUIMIENTO_DERIVACION && t.focus?.reference === `ServiceRequest/${sr.id}`
  )[0];
  const [repriorizando, setRepriorizando] = useState(false);
  const [nuevaPrioridad, setNuevaPrioridad] = useState(sr.priority ?? "routine");
  const [motivoCambio, setMotivoCambio] = useState("");

  function autorizarRepriorizacion() {
    if (!motivoCambio.trim()) return;
    const anterior = sr.priority;
    sr.priority = nuevaPrioridad;
    sr.note = [...(sr.note ?? []), { text: `Re-priorización autorizada: ${anterior} → ${nuevaPrioridad}. Motivo: ${motivoCambio}`, time: ahora() }];
    ctx.repo.guardar(sr);
    ctx.auditoria.registrar("U", `Re-priorización autorizada por el médico (${anterior} → ${nuevaPrioridad}): ${motivoCambio}`, sr, "repriorizacion-lista-espera");
    setRepriorizando(false);
    setMotivoCambio("");
  }

  return (
    <Tarjeta>
      <div className="fila separada">
        <h3>{sr.subject.display} → {sr.code?.text}</h3>
        <span>
          <Insignia tipo="firmado">Firmada · en lista</Insignia>{" "}
          <Insignia tipo="neutra">{ETIQUETA_PRIORIDAD[sr.priority ?? "routine"]}</Insignia>{" "}
          {seguimiento?.businessStatus?.text && <Insignia tipo="aviso">Fase: {seguimiento.businessStatus.text}</Insignia>}
        </span>
      </div>
      <p>
        Estado visible para HC y app del paciente: <strong>en lista de espera</strong> · tiempo orientativo{" "}
        <strong>{ESPERA_ORIENTATIVA[sr.priority ?? "routine"]}</strong> · firmada el {fechaCorta(sr.authoredOn)}
      </p>
      {!repriorizando ? (
        <button onClick={() => setRepriorizando(true)}>El paciente ha empeorado — re-priorizar…</button>
      ) : (
        <div>
          <div className="fila">
            <select style={{ width: "auto" }} value={nuevaPrioridad} onChange={(e) => setNuevaPrioridad(e.target.value as any)}>
              {Object.entries(ETIQUETA_PRIORIDAD).map(([v, e]) => <option key={v} value={v}>{e}</option>)}
            </select>
            <input style={{ flex: 1, minWidth: 200 }} placeholder="Motivo clínico del cambio (obligatorio, queda auditado)" value={motivoCambio} onChange={(e) => setMotivoCambio(e.target.value)} />
          </div>
          <div className="fila" style={{ marginTop: "0.4rem" }}>
            <button className="primario" disabled={!motivoCambio.trim()} onClick={autorizarRepriorizacion}>✓ Autorizar re-priorización</button>
            <button onClick={() => setRepriorizando(false)}>Cancelar</button>
          </div>
        </div>
      )}
      {sr.note && sr.note.length > 1 && (
        <p className="nota-pie">{sr.note[sr.note.length - 1].text}</p>
      )}
    </Tarjeta>
  );
}
