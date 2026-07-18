/**
 * EXTENSIÓN 2 · Bandeja de tareas de enfermería.
 * Recibe las tareas que la Extensión 1 enruta al rol "enfermeria" (función 4 del
 * diseño del médico) SIN dependencia directa entre extensiones: cooperan a través
 * del recurso Task del núcleo y del bus de eventos (ARQUITECTURA §2).
 */
import type { ContextoExtension } from "../../nucleo/extensiones/tipos";
import { Insignia, Seccion, Tarjeta, useCambiosRepositorio } from "../../nucleo/ui/componentes";
import type { Task } from "../../nucleo/fhir/tipos";
import { CODIGOS_TAREA } from "../../nucleo/fhir/tipos";
import { fechaCorta } from "../../nucleo/fhir/utilidades";

export function crearPanelTareasEnfermeria(ctx: ContextoExtension) {
  return function PanelTareas() {
    useCambiosRepositorio(ctx.repo);
    const tareas = ctx.repo.buscar<Task>(
      "Task",
      (t) => t.owner?.display === "enfermeria" && t.code?.text !== CODIGOS_TAREA.ALERTA_RPM && t.code?.text !== CODIGOS_TAREA.TAREA_PERSONAL
    );

    function completar(t: Task) {
      t.status = "completed";
      ctx.repo.guardar(t);
      ctx.auditoria.registrar("U", `Tarea completada por enfermería: ${t.description}`, t, "gestion-administrativa");
      ctx.eventos.publicar("tarea.completada", t.id);
    }

    return (
      <Seccion titulo="Tareas enrutadas a enfermería">
        {tareas.length === 0 && (
          <Tarjeta>
            <p>Sin tareas. Las que el médico enrute a enfermería desde su consulta aparecerán aquí, con el hilo del caso.</p>
          </Tarjeta>
        )}
        {tareas.map((t) => (
          <Tarjeta key={t.id}>
            <div className="fila separada">
              <span><strong>{t.description}</strong> · {t.for?.display} · {fechaCorta(t.authoredOn)}</span>
              {t.status === "completed" ? (
                <Insignia tipo="firmado">Completada</Insignia>
              ) : (
                <button className="primario" onClick={() => completar(t)}>Marcar completada</button>
              )}
            </div>
          </Tarjeta>
        ))}
      </Seccion>
    );
  };
}
