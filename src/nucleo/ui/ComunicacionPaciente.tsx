/**
 * NÚCLEO · Comunicación de resultados normales al paciente (GAP-A, D-36).
 *
 * Circuito PROMOCIONADO al núcleo (mismo criterio que el Scribe — D-21 — y los
 * paneles de hospital — D-33): estaba duplicado casi literalmente en
 * `medico-familia/PanelGestion.tsx` (f.5) y `enfermeria/PanelRPM.tsx` (f.3).
 * Ambos hacían lo mismo: buscar `Consent` activo del canal → verificar
 * identidad → crear `Communication` → auditar. Lo que diferencia a cada
 * extensión (CÓMO se decide quién es "candidato" a que se le comunique un
 * resultado normal) sigue viviendo en cada extensión; lo que aquí se
 * comparte es el circuito de comunicación en sí, idéntico en las dos.
 *
 * Añade, en un único punto:
 *   1. Aviso del art. 50 del AI Act: todo `Communication` generado por el
 *      sistema deja constancia, VISIBLE PARA EL PACIENTE en el propio
 *      mensaje, de que le atiende un sistema automático.
 *   2. `verificarIdentidad`: único punto de verificación de identidad. Hoy
 *      devuelve la simulación declarada (D-8: literal "dni-verificado"),
 *      antes duplicada en dos archivos; el día que exista Cl@ve/certificado
 *      real, se sustituye AQUÍ y ninguna extensión cambia.
 *   3. Auditoría del BLOQUEO por consentimiento (GAPS G-27): antes, cuando un
 *      candidato no tenía `Consent` activo, el circuito se detenía en
 *      silencio (el botón no aparecía) y no quedaba ningún rastro de que la
 *      guarda había actuado. El indicador "tasa de bloqueo por
 *      consentimiento" del panel de supervisión (Ítem 5) necesita ese dato.
 *      Ver `registrarBloqueosDeHoy` más abajo para la idempotencia diaria.
 */
import { useEffect, useState } from "react";
import type { ContextoExtension } from "../extensiones/tipos";
import { Insignia, Tarjeta } from "./componentes";
import type { AuditEvent, Communication, Consent, Patient } from "../fhir/tipos";
import { EXT } from "../fhir/tipos";
import { ahora, leerExt, nombreDe, nuevoId, ponerExt, refDe } from "../fhir/utilidades";

/** Aviso del AI Act art. 50 (transparencia): visible para el paciente en el propio mensaje. */
export const AVISO_SISTEMA_AUTOMATICO =
  "Este mensaje lo ha generado y enviado un sistema automático. Puedes pedir hablar con tu equipo asistencial cuando quieras.";

/**
 * Único punto de verificación de identidad del paciente para comunicaciones
 * automáticas (D-8, DECISIONES pregunta 1: pendiente de decidir entre
 * Cl@ve/certificado digital o verificación propia del centro). Hoy simula
 * éxito; sustituir esta función basta para conectar la verificación real.
 */
export function verificarIdentidad(_paciente: Patient): "dni-verificado" | "pendiente" {
  return "dni-verificado";
}

/** Un candidato a comunicación: la extensión decide QUIÉN es candidato y QUÉ mensaje clínico lleva. */
export interface CandidatoComunicacion {
  /** Clave de React y de log; no necesita ser el id de ningún recurso. */
  id: string;
  paciente: Patient;
  /** Texto corto para la cabecera de la tarjeta, p. ej. "TA: dentro de rango". */
  etiqueta: string;
  /** Mensaje clínico (el aviso del art. 50 se añade automáticamente, no hace falta incluirlo). */
  mensaje: string;
  /** Efecto propio de la extensión tras comunicar (p. ej. marcar la Observation de origen). */
  alComunicar?: () => void;
}

function tieneConsentimientoActivo(ctx: ContextoExtension, pacienteId: string): Consent | undefined {
  return ctx.repo.buscar<Consent>(
    "Consent",
    (c) =>
      c.patient.reference === `Patient/${pacienteId}` &&
      c.status === "active" &&
      c.category.some((cat) => cat.text === "comunicacion-resultados") &&
      c.provision?.type === "permit"
  )[0];
}

/** Mismo criterio de "día natural" que D-19 (día calendario local, no ventana de 24h). */
function esMismoDiaNatural(iso: string): boolean {
  return new Date(iso).toDateString() === new Date().toDateString();
}

/**
 * G-27: registra UN `AuditEvent` por candidato-y-día bloqueado por falta de
 * consentimiento, sin duplicar si el componente se renderiza varias veces el
 * mismo día para el mismo candidato.
 *
 * Idempotencia: cada evento de bloqueo lleva `EXT.CLAVE_BLOQUEO_COMUNICACION`
 * = `candidato.id` (el campo ya documentado como "clave de React y de log").
 * La fecha NO se codifica dentro de ese valor —evita depender de un formato
 * de fecha canónico que haya que parsear igual al escribir y al leer—: en su
 * lugar, antes de registrar se busca si YA existe un evento con esa clave
 * cuyo `recorded` caiga en el día natural de hoy (`esMismoDiaNatural`, mismo
 * criterio que D-19 usa para "reaparece al día siguiente"). Si lo hay, se
 * omite; si no, se registra uno nuevo — así un segundo render el mismo día no
 * duplica, y un render al día siguiente si el paciente SIGUE sin consentir sí
 * crea un evento nuevo (el bloqueo persiste y debe seguir siendo medible).
 *
 * `outcome: "4"` (fallo menor, no éxito): la guarda actuó correctamente, pero
 * la comunicación en sí no se produjo — así se distingue por `outcome` de las
 * comunicaciones sí enviadas sin inventar un `purposeOfEvent` nuevo (GAPS G-27).
 */
function registrarBloqueosDeHoy(ctx: ContextoExtension, candidatos: CandidatoComunicacion[], proposito: string): void {
  for (const candidato of candidatos) {
    if (tieneConsentimientoActivo(ctx, candidato.paciente.id)) continue;
    const yaRegistradoHoy = ctx.repo
      .buscar<AuditEvent>("AuditEvent", (a) => leerExt(a, EXT.CLAVE_BLOQUEO_COMUNICACION) === candidato.id)
      .some((a) => esMismoDiaNatural(a.recorded));
    if (yaRegistradoHoy) continue;
    const evento = ctx.auditoria.registrar(
      "E", // intento de ejecución bloqueado, no una lectura/escritura de recurso
      `Comunicación bloqueada: sin consentimiento activo de comunicación de resultados (${nombreDe(candidato.paciente)})`,
      candidato.paciente,
      proposito,
      undefined,
      "4"
    );
    ponerExt(evento, EXT.CLAVE_BLOQUEO_COMUNICACION, candidato.id);
    ctx.repo.guardar(evento);
  }
}

/**
 * Lista de tarjetas de comunicación de resultados normales. Cada extensión
 * arma su propia lista de `candidatos` (su criterio clínico de "normal"/
 * "estable" no se toca) y le pasa esta pieza compartida para el circuito de
 * consentimiento → verificación de identidad → `Communication` → auditoría.
 */
export function ComunicacionesPaciente({
  ctx,
  candidatos,
  proposito,
  sinCandidatos,
}: {
  ctx: ContextoExtension;
  candidatos: CandidatoComunicacion[];
  proposito: string;
  sinCandidatos?: string;
}) {
  const [canal, setCanal] = useState<Record<string, string>>({});

  // G-27: al componer la lista de candidatos, auditar los que estén
  // bloqueados por falta de consentimiento (idempotente por día, ver
  // `registrarBloqueosDeHoy`). En un efecto, no durante el render: escribir
  // en el repositorio es un efecto secundario y debe ocurrir después de
  // pintar, no mientras React calcula el árbol. Se ejecuta en cada
  // recomposición de `candidatos` (los llamantes la recrean con
  // map/flatMap en cada render); la idempotencia la garantiza
  // `registrarBloqueosDeHoy` consultando el repositorio, no esta lista de
  // dependencias — así también se detecta un consentimiento revocado entre
  // renders sin esperar a que cambien los ids de la lista.
  useEffect(() => {
    registrarBloqueosDeHoy(ctx, candidatos, proposito);
  }, [ctx, proposito, candidatos]);

  function comunicar(candidato: CandidatoComunicacion) {
    const consentimiento = tieneConsentimientoActivo(ctx, candidato.paciente.id);
    if (!consentimiento) return; // el botón ya está bloqueado; doble guarda

    const identidad = verificarIdentidad(candidato.paciente);
    if (identidad !== "dni-verificado") return; // sin identidad verificada, no se comunica

    const com: Communication = {
      resourceType: "Communication",
      id: nuevoId("com"),
      status: "completed",
      subject: refDe("Patient", candidato.paciente.id, nombreDe(candidato.paciente)),
      recipient: [refDe("Patient", candidato.paciente.id, nombreDe(candidato.paciente))],
      sender: refDe("Practitioner", ctx.sesion.practitionerId, ctx.sesion.nombre),
      sent: ahora(),
      medium: [{ text: canal[candidato.id] ?? "llamada" }],
      payload: [{ contentString: `${candidato.mensaje}\n\n${AVISO_SISTEMA_AUTOMATICO}` }],
      note: [{ text: `Criterio "normal" respaldado por flujo validado. Consentimiento ${consentimiento.id}.`, time: ahora() }],
    };
    ponerExt(com, EXT.ORIGEN, "ia");
    ponerExt(com, EXT.VERIFICACION_IDENTIDAD, identidad);
    ctx.repo.guardar(com);
    ctx.auditoria.registrar(
      "C",
      `Resultado normal comunicado a ${nombreDe(candidato.paciente)} por ${canal[candidato.id] ?? "llamada"} con identidad verificada y consentimiento`,
      com,
      proposito
    );
    candidato.alComunicar?.();
  }

  if (!candidatos.length) return <Tarjeta><p>{sinCandidatos ?? "Sin resultados normales pendientes de comunicar."}</p></Tarjeta>;

  return (
    <>
      {candidatos.map((candidato) => {
        const tieneConsentimiento = Boolean(tieneConsentimientoActivo(ctx, candidato.paciente.id));
        return (
          <Tarjeta key={candidato.id} borradorIA>
            <div className="fila separada">
              <span><strong>{candidato.etiqueta}</strong> · {nombreDe(candidato.paciente)}</span>
              <Insignia tipo="ia">Candidato a comunicación automática</Insignia>
            </div>
            {tieneConsentimiento ? (
              <div className="fila" style={{ marginTop: "0.3rem" }}>
                <label style={{ margin: 0 }}>Canal consentido</label>
                <select
                  style={{ width: "auto" }}
                  value={canal[candidato.id] ?? "llamada"}
                  onChange={(e) => setCanal({ ...canal, [candidato.id]: e.target.value })}
                >
                  <option value="llamada">Llamada (agente IA)</option>
                  <option value="email">Email</option>
                  <option value="whatsapp">WhatsApp</option>
                </select>
                <button className="primario" onClick={() => comunicar(candidato)}>Verificar identidad y comunicar</button>
              </div>
            ) : (
              <p><Insignia tipo="alerta">Bloqueado</Insignia> Sin consentimiento activo de comunicación de resultados: no se comunica (RGPD).</p>
            )}
            <p className="nota-pie">
              Solo resultados cuyo criterio "normal" respalda el flujo clínico validado. Identidad y consentimiento
              verificados antes de enviar; el paciente ve en el propio mensaje que le atiende un sistema automático
              (AI Act art. 50).
            </p>
          </Tarjeta>
        );
      })}
    </>
  );
}
