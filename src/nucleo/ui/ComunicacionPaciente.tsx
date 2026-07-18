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
 */
import { useState } from "react";
import type { ContextoExtension } from "../extensiones/tipos";
import { Insignia, Tarjeta } from "./componentes";
import type { Communication, Consent, Patient } from "../fhir/tipos";
import { EXT } from "../fhir/tipos";
import { ahora, nombreDe, nuevoId, ponerExt, refDe } from "../fhir/utilidades";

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
