/**
 * EXTENSIÓN 1 · Panel "Documentos y trámites" (mejoras 2d y 2f de la etapa adicional).
 *
 * Tres subsecciones — informes, peticiones, justificantes — con el MISMO patrón
 * visual que la sección de derivaciones: formulario de creación → borradores
 * pendientes de firma (costura ámbar) → firmados/enviados.
 *
 * - INFORMES: borrador redactado por la IA a partir de la HC (problemas,
 *   medicación, últimas constantes), editable; se mantiene la confirmación de
 *   dato dudoso ANTES de firmar (f.3 del diseño original).
 * - PETICIONES: pruebas (analítica, imagen…) como ServiceRequest con
 *   category "peticion-prueba" (campo estándar FHIR) — misma pieza de datos que
 *   las derivaciones, sin mezclarse con ellas.
 * - JUSTIFICANTES: formulario SIMPLIFICADO (mejora 2f) con solo los campos
 *   imprescindibles del justificante de asistencia real: paciente, fecha,
 *   franja horaria y destinatario opcional (GAPS G-15). Centro y profesional
 *   se rellenan solos desde la sesión.
 */
import { useState } from "react";
import type { ContextoExtension } from "../../nucleo/extensiones/tipos";
import { Insignia, Seccion, Tarjeta, useCambiosRepositorio } from "../../nucleo/ui/componentes";
import type { Condition, DocumentReference, MedicationRequest, Observation, Patient, ServiceRequest } from "../../nucleo/fhir/tipos";
import { EXT } from "../../nucleo/fhir/tipos";
import { ahora, fechaCorta, fechaHora, leerExt, nombreDe, nuevoId, ponerExt, refDe } from "../../nucleo/fhir/utilidades";

type Subseccion = "informes" | "peticiones" | "justificantes";

export function crearPanelDocumentos(ctx: ContextoExtension) {
  return function PanelDocumentos() {
    useCambiosRepositorio(ctx.repo);
    const [sub, setSub] = useState<Subseccion>("informes");
    const pacientes = ctx.repo.buscar<Patient>("Patient");

    return (
      <>
        <div className="subpestanas">
          {(["informes", "peticiones", "justificantes"] as Subseccion[]).map((s) => (
            <button key={s} className={s === sub ? "activo" : ""} onClick={() => setSub(s)}>
              {s[0].toUpperCase() + s.slice(1)}
            </button>
          ))}
        </div>
        {sub === "informes" && <Informes ctx={ctx} pacientes={pacientes} />}
        {sub === "peticiones" && <Peticiones ctx={ctx} pacientes={pacientes} />}
        {sub === "justificantes" && <Justificantes ctx={ctx} pacientes={pacientes} />}
      </>
    );
  };
}

// ==================== INFORMES ====================

const ES_JUSTIFICANTE = (d: DocumentReference) => /justificante/i.test(d.type?.text ?? "");

function borradorInformeDesdeHC(ctx: ContextoExtension, paciente: Patient, titulo: string): string {
  const pid = `Patient/${paciente.id}`;
  const problemas = ctx.repo.buscar<Condition>("Condition", (c) => c.subject.reference === pid && c.clinicalStatus?.text === "active");
  const meds = ctx.repo.buscar<MedicationRequest>("MedicationRequest", (m) => m.subject.reference === pid && m.status === "active");
  const obs = ctx.repo.buscar<Observation>("Observation", (o) => o.subject.reference === pid && Boolean(o.valueQuantity)).slice(0, 3);
  return [
    `${titulo.toUpperCase()} — ${nombreDe(paciente)}`,
    ``,
    `Problemas activos: ${problemas.map((c) => c.code.text).join("; ") || "ninguno registrado"}.`,
    `Medicación activa: ${meds.map((m) => `${m.medicationCodeableConcept.text} (${m.dosageInstruction?.[0]?.text ?? "sin pauta registrada"})`).join("; ") || "sin medicación activa"}.`,
    `Últimos datos: ${obs.map((o) => `${o.code.text} ${o.valueQuantity?.value} ${o.valueQuantity?.unit} (${fechaCorta(o.effectiveDateTime)})`).join("; ") || "sin datos recientes"}.`,
    ``,
    `[REVISAR Y COMPLETAR: juicio clínico y recomendaciones]`,
  ].join("\n");
}

function Informes({ ctx, pacientes }: { ctx: ContextoExtension; pacientes: Patient[] }) {
  const [pacienteId, setPacienteId] = useState(pacientes[0]?.id ?? "");
  const [titulo, setTitulo] = useState("");
  const [confirmaciones, setConfirmaciones] = useState<Record<string, string>>({});

  const borradores = ctx.repo.buscar<DocumentReference>(
    "DocumentReference",
    (d) => d.status === "current" && d.docStatus === "preliminary" && !ES_JUSTIFICANTE(d) && d.type?.text !== "Volante de derivación"
  );
  const firmados = ctx.repo.buscar<DocumentReference>(
    "DocumentReference",
    (d) => d.docStatus === "final" && !ES_JUSTIFICANTE(d) && d.type?.text !== "Nota de consulta" && d.type?.text !== "Nota de enfermería" && d.type?.text !== "Volante de derivación"
  ).slice(0, 10);

  function crearBorrador() {
    const paciente = ctx.repo.leer<Patient>("Patient", pacienteId);
    if (!paciente || !titulo.trim()) return;
    const texto = borradorInformeDesdeHC(ctx, paciente, titulo.trim());
    const doc: DocumentReference = {
      resourceType: "DocumentReference",
      id: nuevoId("doc"),
      status: "current",
      docStatus: "preliminary",
      type: { text: titulo.trim() },
      subject: refDe("Patient", paciente.id, nombreDe(paciente)),
      date: ahora(),
      content: [{ attachment: { contentType: "text/plain", data: btoa(unescape(encodeURIComponent(texto))), title: "informe.txt" } }],
    };
    ponerExt(doc, EXT.ORIGEN, "ia");
    ctx.repo.guardar(doc);
    ctx.auditoria.registrar("C", `Borrador de informe generado desde la HC: ${titulo.trim()}`, doc, "documentacion-asistida");
    setTitulo("");
  }

  function firmar(d: DocumentReference) {
    const dato = confirmaciones[d.id]?.trim();
    if (!dato) return; // el diseño exige confirmar el dato dudoso ANTES de finalizar (f.3)
    d.docStatus = "final";
    d.author = [refDe("Practitioner", ctx.sesion.practitionerId, ctx.sesion.nombre)];
    d.description = `${d.type?.text} — dato confirmado por el médico: ${dato}`;
    ponerExt(d, EXT.DECISION_HUMANA, "editada");
    ctx.repo.guardar(d);
    ctx.auditoria.registrar("U", `Informe firmado tras confirmación de datos: ${d.type?.text}`, d, "documentacion-asistida", "editada");
  }

  return (
    <>
      <Seccion titulo="Nuevo informe">
        <Tarjeta>
          <div className="rejilla-2">
            <div>
              <label>Paciente</label>
              <select value={pacienteId} onChange={(e) => setPacienteId(e.target.value)}>
                {pacientes.map((p) => <option key={p.id} value={p.id}>{nombreDe(p)}</option>)}
              </select>
            </div>
            <div>
              <label>Tipo de informe</label>
              <input value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Informe médico, informe para mutua, transporte sanitario…" />
            </div>
          </div>
          <div className="fila" style={{ marginTop: "0.6rem" }}>
            <button className="primario" disabled={!titulo.trim()} onClick={crearBorrador}>Generar borrador desde la HC</button>
          </div>
        </Tarjeta>
      </Seccion>

      <Seccion titulo={`Borradores pendientes de firma (${borradores.length})`}>
        {borradores.length === 0 && <Tarjeta><p>Sin informes pendientes. Los detectados en consulta por el scribe también aparecen aquí.</p></Tarjeta>}
        {borradores.map((d) => (
          <Tarjeta key={d.id} borradorIA>
            <div className="fila separada">
              <strong>{d.type?.text}</strong>
              <Insignia tipo="ia">Borrador · requiere confirmación</Insignia>
            </div>
            <p>Paciente: {d.subject?.display}</p>
            {d.content[0]?.attachment.data && (
              <textarea
                style={{ minHeight: 110 }}
                defaultValue={decodeURIComponent(escape(atob(d.content[0].attachment.data)))}
                onChange={(e) => {
                  d.content[0].attachment.data = btoa(unescape(encodeURIComponent(e.target.value)));
                }}
              />
            )}
            <label style={{ marginTop: "0.4rem" }}>Dato dudoso a confirmar antes de finalizar (fechas, destino, alcance…)</label>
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
      </Seccion>

      <Seccion titulo="Informes firmados">
        {firmados.length === 0 && <Tarjeta><p>Aún no hay informes firmados.</p></Tarjeta>}
        {firmados.map((d) => (
          <Tarjeta key={d.id}>
            <Insignia tipo="firmado">Firmado</Insignia> <strong>{d.type?.text}</strong> · {d.subject?.display} · {fechaHora(d.date)}
          </Tarjeta>
        ))}
      </Seccion>
    </>
  );
}

// ==================== PETICIONES ====================

const PRUEBAS = ["Analítica de sangre", "Analítica de orina", "Radiografía", "Ecografía", "Electrocardiograma", "Espirometría", "Otra prueba"];

function Peticiones({ ctx, pacientes }: { ctx: ContextoExtension; pacientes: Patient[] }) {
  const [pacienteId, setPacienteId] = useState(pacientes[0]?.id ?? "");
  const [prueba, setPrueba] = useState(PRUEBAS[0]);
  const [motivo, setMotivo] = useState("");

  const esPeticion = (s: ServiceRequest) => s.category?.some((c) => c.text === "peticion-prueba") ?? false;
  const borradores = ctx.repo.buscar<ServiceRequest>("ServiceRequest", (s) => esPeticion(s) && s.status === "draft");
  const firmadas = ctx.repo.buscar<ServiceRequest>("ServiceRequest", (s) => esPeticion(s) && s.status === "active").slice(0, 10);

  function crear() {
    const paciente = ctx.repo.leer<Patient>("Patient", pacienteId);
    if (!paciente) return;
    const sr: ServiceRequest = {
      resourceType: "ServiceRequest",
      id: nuevoId("pet"),
      status: "draft",
      intent: "proposal",
      category: [{ text: "peticion-prueba" }],
      code: { text: prueba },
      subject: refDe("Patient", paciente.id, nombreDe(paciente)),
      requester: refDe("Practitioner", ctx.sesion.practitionerId, ctx.sesion.nombre),
      reasonCode: motivo ? [{ text: motivo }] : undefined,
      authoredOn: ahora(),
    };
    ponerExt(sr, EXT.ORIGEN, "humano");
    ctx.repo.guardar(sr);
    ctx.auditoria.registrar("C", `Borrador de petición de prueba creado: ${prueba}`, sr, "peticion-prueba");
    setMotivo("");
  }

  function firmar(sr: ServiceRequest) {
    sr.status = "active";
    sr.intent = "order";
    ponerExt(sr, EXT.DECISION_HUMANA, "aceptada");
    ctx.repo.guardar(sr);
    ctx.auditoria.registrar("U", `Petición de prueba firmada: ${sr.code?.text} para ${sr.subject.display}`, sr, "peticion-prueba", "aceptada");
  }

  return (
    <>
      <Seccion titulo="Nueva petición de prueba">
        <Tarjeta>
          <div className="rejilla-2">
            <div>
              <label>Paciente</label>
              <select value={pacienteId} onChange={(e) => setPacienteId(e.target.value)}>
                {pacientes.map((p) => <option key={p.id} value={p.id}>{nombreDe(p)}</option>)}
              </select>
              <label style={{ marginTop: "0.5rem" }}>Prueba</label>
              <select value={prueba} onChange={(e) => setPrueba(e.target.value)}>
                {PRUEBAS.map((p) => <option key={p}>{p}</option>)}
              </select>
            </div>
            <div>
              <label>Motivo clínico</label>
              <input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Control anual DM2, dolor torácico atípico…" />
            </div>
          </div>
          <div className="fila" style={{ marginTop: "0.6rem" }}>
            <button className="primario" onClick={crear}>Crear borrador de petición</button>
          </div>
        </Tarjeta>
      </Seccion>

      <Seccion titulo={`Borradores pendientes de firma (${borradores.length})`}>
        {borradores.length === 0 && <Tarjeta><p>Sin peticiones pendientes.</p></Tarjeta>}
        {borradores.map((sr) => (
          <Tarjeta key={sr.id} borradorIA={leerExt(sr, EXT.ORIGEN) === "ia"}>
            <div className="fila separada">
              <span><strong>{sr.code?.text}</strong> · {sr.subject.display} <small>{sr.reasonCode?.[0]?.text}</small></span>
              <span className="fila">
                <Insignia tipo="ia">Borrador · sin firmar</Insignia>
                <button className="primario" onClick={() => firmar(sr)}>✓ Firmar y enviar petición</button>
              </span>
            </div>
          </Tarjeta>
        ))}
      </Seccion>

      <Seccion titulo="Peticiones firmadas">
        {firmadas.length === 0 && <Tarjeta><p>Aún no hay peticiones firmadas.</p></Tarjeta>}
        {firmadas.map((sr) => (
          <Tarjeta key={sr.id}>
            <Insignia tipo="firmado">Firmada</Insignia> <strong>{sr.code?.text}</strong> · {sr.subject.display} · {fechaCorta(sr.authoredOn)}
          </Tarjeta>
        ))}
      </Seccion>
    </>
  );
}

// ==================== JUSTIFICANTES (formulario simplificado, mejora 2f) ====================

function Justificantes({ ctx, pacientes }: { ctx: ContextoExtension; pacientes: Patient[] }) {
  const hoyISO = new Date().toISOString().slice(0, 10);
  const [pacienteId, setPacienteId] = useState(pacientes[0]?.id ?? "");
  const [fecha, setFecha] = useState(hoyISO);
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [destinatario, setDestinatario] = useState("");

  const borradores = ctx.repo.buscar<DocumentReference>("DocumentReference", (d) => d.status === "current" && d.docStatus === "preliminary" && ES_JUSTIFICANTE(d));
  const firmados = ctx.repo.buscar<DocumentReference>("DocumentReference", (d) => d.docStatus === "final" && ES_JUSTIFICANTE(d)).slice(0, 10);

  function textoJustificante(paciente: Patient): string {
    const identificador = paciente.identifier?.[0]?.value;
    const franja = desde && hasta ? ` en horario de ${desde} a ${hasta}` : desde ? ` a partir de las ${desde}` : "";
    return [
      `JUSTIFICANTE DE ASISTENCIA`,
      ``,
      `Se hace constar que ${nombreDe(paciente)}${identificador ? ` (${identificador})` : ""} ha acudido a este centro`,
      `el día ${new Date(fecha + "T12:00").toLocaleDateString("es-ES", { day: "2-digit", month: "long", year: "numeric" })}${franja}.`,
      destinatario ? `A los efectos oportunos ante: ${destinatario}.` : `A los efectos oportunos.`,
      ``,
      `Profesional: ${ctx.sesion.nombre} · Centro: CAP de demostración RSNA`,
    ].join("\n");
  }

  function crearBorrador() {
    const paciente = ctx.repo.leer<Patient>("Patient", pacienteId);
    if (!paciente || !fecha) return;
    const doc: DocumentReference = {
      resourceType: "DocumentReference",
      id: nuevoId("doc"),
      status: "current",
      docStatus: "preliminary",
      type: { text: "Justificante de asistencia" },
      subject: refDe("Patient", paciente.id, nombreDe(paciente)),
      date: ahora(),
      content: [{ attachment: { contentType: "text/plain", data: btoa(unescape(encodeURIComponent(textoJustificante(paciente)))), title: "justificante.txt" } }],
    };
    ponerExt(doc, EXT.ORIGEN, "humano");
    ctx.repo.guardar(doc);
    ctx.auditoria.registrar("C", `Borrador de justificante de asistencia creado para ${nombreDe(paciente)}`, doc, "justificante-asistencia");
    setDesde("");
    setHasta("");
    setDestinatario("");
  }

  function firmar(d: DocumentReference) {
    d.docStatus = "final";
    d.author = [refDe("Practitioner", ctx.sesion.practitionerId, ctx.sesion.nombre)];
    ponerExt(d, EXT.DECISION_HUMANA, "aceptada");
    ctx.repo.guardar(d);
    ctx.auditoria.registrar("U", `Justificante de asistencia firmado: ${d.subject?.display}`, d, "justificante-asistencia", "aceptada");
  }

  return (
    <>
      <Seccion titulo="Nuevo justificante de asistencia">
        <Tarjeta>
          <div className="rejilla-2">
            <div>
              <label>Paciente</label>
              <select value={pacienteId} onChange={(e) => setPacienteId(e.target.value)}>
                {pacientes.map((p) => <option key={p.id} value={p.id}>{nombreDe(p)}</option>)}
              </select>
              <label style={{ marginTop: "0.5rem" }}>Fecha de asistencia</label>
              <input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} />
            </div>
            <div>
              <label>Franja horaria (opcional)</label>
              <div className="fila">
                <input type="time" style={{ flex: 1 }} value={desde} onChange={(e) => setDesde(e.target.value)} />
                <span>–</span>
                <input type="time" style={{ flex: 1 }} value={hasta} onChange={(e) => setHasta(e.target.value)} />
              </div>
              <label style={{ marginTop: "0.5rem" }}>Destinatario (opcional)</label>
              <input value={destinatario} onChange={(e) => setDestinatario(e.target.value)} placeholder="Empresa, centro de estudios…" />
            </div>
          </div>
          <div className="fila" style={{ marginTop: "0.6rem" }}>
            <button className="primario" onClick={crearBorrador}>Generar borrador de justificante</button>
          </div>
          <p className="nota-pie">
            Solo los campos imprescindibles del justificante de asistencia real (mejora 2f — GAPS G-15): identidad,
            fecha, franja horaria y destinatario opcional. Profesional y centro se rellenan solos desde la sesión.
          </p>
        </Tarjeta>
      </Seccion>

      <Seccion titulo={`Borradores pendientes de firma (${borradores.length})`}>
        {borradores.length === 0 && <Tarjeta><p>Sin justificantes pendientes. Los detectados en consulta por el scribe aparecen aquí.</p></Tarjeta>}
        {borradores.map((d) => (
          <Tarjeta key={d.id} borradorIA>
            <div className="fila separada">
              <strong>Justificante de asistencia · {d.subject?.display}</strong>
              <Insignia tipo="ia">Borrador · sin firmar</Insignia>
            </div>
            {d.content[0]?.attachment.data ? (
              <textarea
                style={{ minHeight: 110 }}
                defaultValue={decodeURIComponent(escape(atob(d.content[0].attachment.data)))}
                onChange={(e) => {
                  d.content[0].attachment.data = btoa(unescape(encodeURIComponent(e.target.value)));
                }}
              />
            ) : (
              <p><small>Detectado en consulta sin contenido — usa el formulario de arriba para generarlo con los campos imprescindibles y descarta este.</small></p>
            )}
            <div className="fila" style={{ marginTop: "0.4rem" }}>
              {d.content[0]?.attachment.data && <button className="primario" onClick={() => firmar(d)}>✓ Firmar justificante</button>}
              <button onClick={() => { d.status = "superseded"; ctx.repo.guardar(d); ctx.auditoria.registrar("U", "Borrador de justificante descartado", d, "justificante-asistencia"); }}>Descartar</button>
            </div>
          </Tarjeta>
        ))}
      </Seccion>

      <Seccion titulo="Justificantes firmados">
        {firmados.length === 0 && <Tarjeta><p>Aún no hay justificantes firmados.</p></Tarjeta>}
        {firmados.map((d) => (
          <Tarjeta key={d.id}>
            <Insignia tipo="firmado">Firmado</Insignia> {d.subject?.display} · {fechaHora(d.date)}
          </Tarjeta>
        ))}
      </Seccion>
    </>
  );
}
