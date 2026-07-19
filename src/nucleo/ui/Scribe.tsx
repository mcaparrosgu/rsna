/**
 * NÚCLEO · Scribe compartido (G-2): consentimiento → captura de voz →
 * borrador estructurado → revisión → FIRMA.
 *
 * Vive en el núcleo porque lo usan varias extensiones (médico de familia A-06-1
 * y enfermería hospitalaria B-03-1) SIN duplicar código — misma pieza, distinta
 * configuración (tipo de nota, a quién propone acciones).
 *
 * Mejoras de la etapa adicional:
 * - (2a) INICIO AUTOMÁTICO: la escucha arranca sola al abrir la visita del
 *   paciente, PERO solo si existe consentimiento activo de grabación — el
 *   automatismo nunca salta la garantía. Si el navegador bloquea el arranque
 *   sin gesto del usuario (permiso de micrófono), se degrada a botón manual
 *   con aviso visible. Cada arranque (automático o manual) queda auditado.
 * - (2c) DOBLE CONFIRMACIÓN al descartar un borrador: segunda pregunta
 *   explícita antes de eliminar definitivamente la transcripción y el borrador.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import type { ContextoExtension } from "../extensiones/tipos";
import { Insignia, Tarjeta } from "./componentes";
import type { Consent, DocumentReference, Patient } from "../fhir/tipos";
import { EXT } from "../fhir/tipos";
import { ahora, fechaCorta, fechaHora, nombreDe, nuevoId, ponerExt, refDe } from "../fhir/utilidades";
import type { DeteccionAccion, NotaEstructurada } from "../ia/pasarela";
import { buscarCIE10, cargarCIE10, fuenteTerminologia, terminologiaPreparada, type EntradaCIE } from "../terminologia/cie10";

// ---- Reconocimiento de voz del navegador (Web Speech API, estándar W3C — GAPS G-2) ----
type Reconocedor = { start: () => void; stop: () => void; onerror?: (e: any) => void } | null;
function crearReconocedor(alTexto: (t: string) => void, alError: (motivo: string) => void): Reconocedor {
  const w = window as unknown as { SpeechRecognition?: any; webkitSpeechRecognition?: any };
  const Clase = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  if (!Clase) return null;
  const r = new Clase();
  r.lang = "es-ES";
  r.continuous = true;
  r.interimResults = false;
  r.onresult = (ev: any) => {
    let texto = "";
    for (let i = ev.resultIndex; i < ev.results.length; i++) texto += ev.results[i][0].transcript + ". ";
    alTexto(texto);
  };
  r.onerror = (ev: any) => alError(ev?.error ?? "desconocido");
  return r;
}

export interface OpcionesScribe {
  /** Tipo del documento resultante, p. ej. "Nota de consulta" o "Nota de enfermería". */
  tipoNota: string;
  /** Texto de ejemplo del área de transcripción. */
  ejemplo?: string;
  /** Si se pasa, las acciones detectadas se convierten en propuestas al firmar. */
  alProponerAccion?: (paciente: Patient, accion: DeteccionAccion) => void;
  /** Inicio automático de la escucha al abrir la visita (mejora 2a). Por defecto true. */
  autoInicio?: boolean;
}

export function Scribe({ ctx, paciente, opciones }: { ctx: ContextoExtension; paciente: Patient; opciones: OpcionesScribe }) {
  const [transcripcion, setTranscripcion] = useState("");
  const [escuchando, setEscuchando] = useState(false);
  const [nota, setNota] = useState<NotaEstructurada | null>(null);
  const [editada, setEditada] = useState(false);
  const [confirmandoDescarte, setConfirmandoDescarte] = useState(false); // 2c: doble confirmación
  const [autoActivo, setAutoActivo] = useState(opciones.autoInicio ?? true);
  const [avisoAuto, setAvisoAuto] = useState<string | null>(null);
  const reconocedor = useRef<Reconocedor>(null);

  const consentimiento = ctx.repo.buscar<Consent>(
    "Consent",
    (c) => c.patient.reference === `Patient/${paciente.id}` && c.status === "active" &&
      c.category.some((cat) => cat.text === "grabacion-consulta") && c.provision?.type === "permit"
  )[0];

  // N-6: precarga perezosa del catálogo CIE-10 (una vez por sesión, chunk cacheado por la PWA).
  useEffect(() => {
    void cargarCIE10();
  }, []);

  const soportaVoz = useMemo(
    () => Boolean((window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition),
    []
  );

  function detener() {
    reconocedor.current?.stop();
    setEscuchando(false);
  }

  function empezar(modo: "automatico" | "manual") {
    if (escuchando) return;
    setAvisoAuto(null);
    reconocedor.current = crearReconocedor(
      (t) => setTranscripcion((prev) => prev + t),
      (motivo) => {
        // El navegador puede bloquear el micrófono sin gesto del usuario:
        // degradación honesta a modo manual, sin perder nada.
        setEscuchando(false);
        if (motivo === "not-allowed" || motivo === "service-not-allowed") {
          setAvisoAuto("El navegador ha bloqueado el arranque del micrófono — pulsa «Escuchar consulta» para autorizarlo.");
        }
      }
    );
    try {
      reconocedor.current?.start();
      setEscuchando(true);
      ctx.auditoria.registrar(
        "E",
        `Inicio ${modo} de captura de audio de la visita (consentimiento ${consentimiento?.id})`,
        undefined,
        "documentacion-asistida"
      );
    } catch {
      setAvisoAuto("No se pudo iniciar la escucha automática — usa el botón «Escuchar consulta».");
    }
  }

  // 2a · Inicio automático al abrir la visita del paciente: SOLO con consentimiento
  // activo verificado (la condición está en el JSX: sin Consent no se llega aquí).
  useEffect(() => {
    if (!autoActivo || !soportaVoz || !consentimiento) return;
    empezar("automatico");
    return () => detener();
    // Se re-lanza al cambiar de paciente (nueva visita).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paciente.id, autoActivo, soportaVoz, Boolean(consentimiento)]);

  async function generarBorrador() {
    detener(); // la visita termina al pasar a redacción
    const n = await ctx.ia.estructurarNota(transcripcion); // 1ª vez: descarga el catálogo CIE-10 (N-6)
    setNota(n);
    setEditada(false);
    setConfirmandoDescarte(false);
    ctx.auditoria.registrar("C", "Borrador de nota generado por IA (pendiente de revisión)", undefined, "documentacion-asistida");
  }

  function firmar() {
    if (!nota) return;
    const texto =
      `${opciones.tipoNota.toUpperCase()} (SOAP)\n\nS · ${nota.subjetivo}\n\nO · ${nota.objetivo}\n\nV · ${nota.valoracion}\n\nP · ${nota.plan}`;
    const doc: DocumentReference = {
      resourceType: "DocumentReference",
      id: nuevoId("doc"),
      status: "current",
      docStatus: "final", // firmada
      type: { text: opciones.tipoNota },
      subject: refDe("Patient", paciente.id, nombreDe(paciente)),
      date: ahora(),
      author: [refDe("Practitioner", ctx.sesion.practitionerId, ctx.sesion.nombre)],
      description: nota.codigosCIESugeridos.map((c) => `${c.display} (${c.code})`).join("; "),
      // los códigos ya reflejan la curación del profesional (añadir/quitar cuenta como edición)
      content: [{ attachment: { contentType: "text/plain", data: btoa(unescape(encodeURIComponent(texto))), title: "nota-soap.txt" } }],
    };
    ponerExt(doc, EXT.ORIGEN, "ia");
    ponerExt(doc, EXT.DECISION_HUMANA, editada ? "editada" : "aceptada"); // D-16
    ctx.repo.guardar(doc);
    ctx.auditoria.registrar("U", `${opciones.tipoNota} firmada (borrador IA ${editada ? "EDITADO" : "aceptado tal cual"})`, doc, "documentacion-asistida", editada ? "editada" : "aceptada");

    if (opciones.alProponerAccion) {
      for (const a of nota.accionesDetectadas) opciones.alProponerAccion(paciente, a);
    }
    setNota(null);
    setTranscripcion("");
  }

  // 2c · Descartar con doble confirmación explícita.
  function descartarDefinitivamente() {
    setNota(null);
    setTranscripcion("");
    setConfirmandoDescarte(false);
    ctx.auditoria.registrar("D", "Borrador de nota y transcripción descartados definitivamente (doble confirmación)", undefined, "documentacion-asistida");
  }

  if (!consentimiento) {
    return (
      <Tarjeta>
        <p>
          <Insignia tipo="alerta">Bloqueado</Insignia> No consta consentimiento activo de grabación para este
          paciente. El scribe no puede activarse — tampoco automáticamente — sin él (RGPD art. 9, ver
          supervision-normativas/).
        </p>
      </Tarjeta>
    );
  }

  return (
    <>
      <Tarjeta>
        <div className="fila separada">
          <span>
            <Insignia tipo="firmado">Consentimiento verificado</Insignia>{" "}
            <small>grabación de consulta · {fechaCorta(consentimiento.dateTime)}</small>
          </span>
          {soportaVoz ? (
            <span className="fila">
              {escuchando && <Insignia tipo="alerta">● Grabando</Insignia>}
              <button className={escuchando ? "peligro" : "primario"} onClick={() => (escuchando ? detener() : empezar("manual"))}>
                {escuchando ? "■ Detener escucha" : "● Escuchar consulta"}
              </button>
            </span>
          ) : (
            <Insignia tipo="neutra">Este navegador no expone micrófono — usa el modo texto</Insignia>
          )}
        </div>
        {soportaVoz && (
          <label style={{ fontWeight: 400, marginTop: "0.4rem" }}>
            <input type="checkbox" checked={autoActivo} onChange={(e) => setAutoActivo(e.target.checked)} /> Iniciar la
            escucha automáticamente al abrir la visita (solo con consentimiento verificado)
          </label>
        )}
        {avisoAuto && <p><Insignia tipo="aviso">Aviso</Insignia> {avisoAuto}</p>}
        <label style={{ marginTop: "0.6rem" }}>Transcripción de la visita (editable)</label>
        <textarea
          value={transcripcion}
          onChange={(e) => setTranscripcion(e.target.value)}
          placeholder={opciones.ejemplo}
        />
        <div className="fila" style={{ marginTop: "0.5rem" }}>
          <button className="primario" disabled={!transcripcion.trim()} onClick={generarBorrador}>
            Generar borrador de nota
          </button>
        </div>
      </Tarjeta>

      {nota && (
        <Tarjeta borradorIA>
          <div className="fila separada">
            <h3>Borrador · {opciones.tipoNota} (SOAP)</h3>
            <Insignia tipo="ia">Propuesta de IA · sin firmar</Insignia>
          </div>
          {(["subjetivo", "objetivo", "valoracion", "plan"] as const).map((campo) => (
            <div key={campo}>
              <label>{campo === "valoracion" ? "Valoración" : campo[0].toUpperCase() + campo.slice(1)}</label>
              <textarea
                style={{ minHeight: 56 }}
                value={nota[campo]}
                onChange={(e) => {
                  setNota({ ...nota, [campo]: e.target.value });
                  setEditada(true);
                }}
              />
            </div>
          ))}

          <CuradorCodigos
            nota={nota}
            alCambiar={(codigos) => {
              setNota({ ...nota, codigosCIESugeridos: codigos });
              setEditada(true); // añadir/quitar códigos es una decisión del profesional
            }}
          />

          {nota.accionesDetectadas.length > 0 && opciones.alProponerAccion && (
            <>
              <label style={{ marginTop: "0.5rem" }}>Acciones detectadas en la conversación (se crearán como propuestas al firmar)</label>
              {nota.accionesDetectadas.map((a, i) => (
                <p key={i}>
                  <Insignia tipo="ia">{a.tipo}</Insignia> {a.detalle}{" "}
                  <small>· disparada por: «{a.fragmento.slice(0, 90)}»</small>
                </p>
              ))}
            </>
          )}
          <div className="fila" style={{ marginTop: "0.6rem" }}>
            <button className="primario" onClick={firmar}>✓ Revisar y firmar</button>
            {!confirmandoDescarte && <button onClick={() => setConfirmandoDescarte(true)}>Descartar borrador…</button>}
          </div>
          {confirmandoDescarte && (
            <div style={{ marginTop: "0.5rem", padding: "0.6rem", border: `1px solid var(--alerta)`, borderRadius: 8, background: "var(--alerta-fondo)" }}>
              <p style={{ fontWeight: 600 }}>¿Seguro que quieres eliminar definitivamente estos datos?</p>
              <p><small>Se borrarán el borrador de la nota y la transcripción de la visita. Esta acción no se puede deshacer.</small></p>
              <div className="fila" style={{ marginTop: "0.4rem" }}>
                <button className="peligro" onClick={descartarDefinitivamente}>Sí, eliminar definitivamente</button>
                <button onClick={() => setConfirmandoDescarte(false)}>No, conservar el borrador</button>
              </div>
            </div>
          )}
          <p className="nota-pie">
            Nada de este borrador entra en la historia hasta tu firma. La firma registra si lo aceptaste tal cual o lo
            editaste (AuditEvent — AI Act art. 12/14).
          </p>
        </Tarjeta>
      )}

      <HistorialNotas ctx={ctx} paciente={paciente} tipoNota={opciones.tipoNota} />
    </>
  );
}

/**
 * Curador de códigos diagnósticos (N-6 · G-11): los códigos sugeridos por la
 * terminología se muestran como fichas ELIMINABLES con su "porqué" (las
 * palabras de la transcripción que los dispararon — AI Act art. 13), y el
 * profesional puede AÑADIR cualquier código buscando en el catálogo completo.
 * Toda alta/baja cuenta como edición del borrador (se registra en la firma).
 */
function CuradorCodigos({ nota, alCambiar }: { nota: NotaEstructurada; alCambiar: (c: NotaEstructurada["codigosCIESugeridos"]) => void }) {
  const [busqueda, setBusqueda] = useState("");
  const [resultados, setResultados] = useState<EntradaCIE[]>([]);

  function buscar(texto: string) {
    setBusqueda(texto);
    setResultados(texto.trim().length >= 3 && terminologiaPreparada() ? buscarCIE10(texto, 6) : []);
  }

  function quitar(code: string) {
    alCambiar(nota.codigosCIESugeridos.filter((c) => c.code !== code));
  }

  function anadir(e: EntradaCIE) {
    if (nota.codigosCIESugeridos.some((c) => c.code === e.code)) return;
    alCambiar([...nota.codigosCIESugeridos, { ...e, porque: ["añadido por el profesional"] }]);
    setBusqueda("");
    setResultados([]);
  }

  return (
    <div>
      <label style={{ marginTop: "0.4rem" }}>Códigos diagnósticos (CIE-10) — sugeridos a revisar, quita o añade antes de firmar</label>
      {nota.codigosCIESugeridos.length === 0 && <p><small>Sin códigos sugeridos: añade el que corresponda con el buscador.</small></p>}
      {nota.codigosCIESugeridos.map((c) => (
        <p key={c.code} style={{ margin: "0.15rem 0" }}>
          <Insignia tipo="ia">{c.code}</Insignia> {c.display}{" "}
          <small>· porqué: {c.porque.join(", ")}</small>{" "}
          <button style={{ fontSize: "0.72rem", padding: "0.05rem 0.45rem" }} onClick={() => quitar(c.code)} aria-label={`Quitar ${c.code}`}>✕ quitar</button>
        </p>
      ))}
      <input
        value={busqueda}
        onChange={(e) => buscar(e.target.value)}
        placeholder="Buscar en el catálogo para añadir (p. ej. «fractura cadera», «diabetes mellitus», «I10»)…"
      />
      {resultados.length > 0 && (
        <div style={{ border: "1px solid var(--linea)", borderRadius: 8, marginTop: 4, background: "var(--papel-alzado)" }}>
          {resultados.map((r) => (
            <button
              key={r.code}
              style={{ display: "block", width: "100%", textAlign: "left", border: "none", borderBottom: "1px solid var(--linea)", borderRadius: 0 }}
              onClick={() => anadir(r)}
            >
              <strong>{r.code}</strong> · {r.display} <small className="suave">{r.capitulo.split("  ")[0]}</small>
            </button>
          ))}
        </div>
      )}
      <p className="nota-pie" style={{ marginTop: "0.35rem" }}>
        Catálogo: {terminologiaPreparada() ? fuenteTerminologia() : "cargando catálogo CIE-10…"}. La codificación
        definitiva es responsabilidad del profesional (Ley 41/2002); quitar o añadir queda registrado como edición.
      </p>
    </div>
  );
}

function HistorialNotas({ ctx, paciente, tipoNota }: { ctx: ContextoExtension; paciente: Patient; tipoNota: string }) {
  const notas = ctx.repo.buscar<DocumentReference>(
    "DocumentReference",
    (d) => d.subject?.reference === `Patient/${paciente.id}` && d.type?.text === tipoNota
  );
  if (!notas.length) return null;
  return (
    <Tarjeta>
      <h3>{tipoNota}s firmadas de este paciente</h3>
      {notas.map((n) => (
        <p key={n.id}>
          <Insignia tipo="firmado">Firmada</Insignia> {fechaHora(n.date)} · {n.description || "sin códigos"} ·{" "}
          <small>decisión sobre el borrador IA: {n.extension?.find((e) => e.url === EXT.DECISION_HUMANA)?.valueString}</small>
        </p>
      ))}
    </Tarjeta>
  );
}
