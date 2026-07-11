/**
 * EXTENSIÓN 3 · Panel "Retorno de informes" (A-13-4 · nudo D-4 del mapa:
 * "el informe del especialista llega tarde, incompleto o no llega").
 *
 * Cierra el ciclo de la derivación:
 * 1. Se registra el informe del especialista como DocumentReference vinculado
 *    a la derivación. La EXTRACCIÓN AUTOMÁTICA desde el HIS del hospital es la
 *    capacidad de núcleo N-8 (integración legacy), aún no construida: aquí la
 *    recepción se registra a mano y así se declara (DECISIONES D-23) — el
 *    circuito interno (informe → vínculo → aviso → cierre auditado) sí es real.
 * 2. Se avisa al MÉDICO con una Task trazable ("informe recibido") para que lo
 *    lea antes de la visita de seguimiento — la parte del nudo D-4 que sí se
 *    puede resolver sin N-8.
 * 3. La derivación pasa a completada y la fase a "informe recibido".
 */
import { useState } from "react";
import type { ContextoExtension } from "../../nucleo/extensiones/tipos";
import { Insignia, Seccion, Tarjeta, useCambiosRepositorio } from "../../nucleo/ui/componentes";
import type { DocumentReference, ServiceRequest, Task } from "../../nucleo/fhir/tipos";
import { EXT } from "../../nucleo/fhir/tipos";
import { ahora, fechaCorta, nuevoId, ponerExt, refDe } from "../../nucleo/fhir/utilidades";
import { seguimientoDe } from "./PanelTramitacion";

export function crearPanelRetorno(ctx: ContextoExtension) {
  return function PanelRetorno() {
    useCambiosRepositorio(ctx.repo);
    const [textos, setTextos] = useState<Record<string, string>>({});

    const esDerivacion = (s: ServiceRequest) => !s.category?.some((c) => c.text === "peticion-prueba");
    // Candidatas a recibir informe: atendidas (o citadas, por si el informe llega directo).
    const atendidas = ctx.repo.buscar<ServiceRequest>("ServiceRequest", (s) => {
      if (!esDerivacion(s) || s.status !== "active") return false;
      const fase = seguimientoDe(ctx, s)?.businessStatus?.text;
      return fase === "atendida" || fase === "paciente citado";
    });
    const cerradas = ctx.repo.buscar<ServiceRequest>("ServiceRequest", (s) => esDerivacion(s) && s.status === "completed");

    function registrarInforme(sr: ServiceRequest) {
      const texto = textos[sr.id]?.trim();
      if (!texto) return;
      const informe: DocumentReference = {
        resourceType: "DocumentReference",
        id: nuevoId("inf"),
        status: "current",
        docStatus: "final", // lo firmó el especialista en el hospital; aquí solo se registra
        type: { text: "Informe de especialista" },
        subject: sr.subject,
        date: ahora(),
        author: [{ display: `Especialista de ${sr.code?.text ?? "destino"} (hospital de referencia)` }],
        description: `Informe de retorno · ${sr.code?.text}`,
        content: [{ attachment: { contentType: "text/plain", data: btoa(unescape(encodeURIComponent(texto))), title: "informe-especialista.txt" } }],
      };
      ponerExt(informe, EXT.ORIGEN, "humano");
      ctx.repo.guardar(informe);

      sr.status = "completed";
      sr.supportingInfo = [...(sr.supportingInfo ?? []), refDe("DocumentReference", informe.id, "Informe de especialista")];
      ctx.repo.guardar(sr);

      const seguimiento = seguimientoDe(ctx, sr);
      if (seguimiento) {
        seguimiento.status = "completed";
        seguimiento.businessStatus = { text: "informe recibido" };
        ctx.repo.guardar(seguimiento);
      }

      // Aviso trazable al médico: el informe está, léelo antes del seguimiento (nudo D-4).
      const aviso: Task = {
        resourceType: "Task",
        id: nuevoId("tarea"),
        status: "requested",
        intent: "order",
        priority: "routine",
        description: `Informe de ${sr.code?.text} recibido para ${sr.subject.display} — revisar antes de la visita de seguimiento`,
        for: sr.subject,
        owner: { display: "medico-familia" },
        focus: refDe("DocumentReference", informe.id),
        authoredOn: ahora(),
      };
      ctx.repo.guardar(aviso);
      ctx.auditoria.registrar("C", `Informe de especialista registrado y médico avisado: ${sr.subject.display} → ${sr.code?.text}`, informe, "retorno-informe");
      ctx.eventos.publicar("derivacion.informe", sr.id);
      setTextos({ ...textos, [sr.id]: "" });
    }

    return (
      <>
        <Seccion titulo={`A la espera de informe (${atendidas.length})`}>
          {atendidas.length === 0 && (
            <Tarjeta><p>Sin derivaciones a la espera de informe. Avanza fases en «Tramitación» hasta «atendida».</p></Tarjeta>
          )}
          {atendidas.map((sr) => (
            <Tarjeta key={sr.id}>
              <div className="fila separada">
                <h3>{sr.subject.display} → {sr.code?.text}</h3>
                <Insignia tipo="aviso">Fase: {seguimientoDe(ctx, sr)?.businessStatus?.text}</Insignia>
              </div>
              <label>Informe del especialista (recepción manual — la extracción automática es N-8, ver DECISIONES D-23)</label>
              <textarea
                style={{ minHeight: 90 }}
                value={textos[sr.id] ?? ""}
                onChange={(e) => setTextos({ ...textos, [sr.id]: e.target.value })}
                placeholder={"Ejemplo: Valorado en consulta de " + (sr.code?.text ?? "especialidad") + ". Juicio clínico… Plan: seguimiento en AP con…"}
              />
              <div className="fila" style={{ marginTop: "0.4rem" }}>
                <button className="primario" disabled={!textos[sr.id]?.trim()} onClick={() => registrarInforme(sr)}>
                  Registrar informe, cerrar ciclo y avisar al médico
                </button>
              </div>
            </Tarjeta>
          ))}
        </Seccion>

        <Seccion titulo={`Ciclos cerrados con informe (${cerradas.length})`}>
          {cerradas.length === 0 && <Tarjeta><p>Aún no hay ciclos cerrados.</p></Tarjeta>}
          {cerradas.map((sr) => (
            <Tarjeta key={sr.id}>
              <Insignia tipo="firmado">Cerrada · informe recibido</Insignia> <strong>{sr.subject.display} → {sr.code?.text}</strong>{" "}
              <small>firmada {fechaCorta(sr.authoredOn)} · el médico tiene el aviso en su bandeja</small>
            </Tarjeta>
          ))}
        </Seccion>
      </>
    );
  };
}
