/**
 * NÚCLEO · Componentes de interfaz compartidos por todas las extensiones.
 * Pequeños a propósito: la identidad visual vive en estilos.css.
 */
import { useEffect, useState, type ReactNode } from "react";
import type { Repositorio } from "../almacen/repositorio";

/** Insignia de estado. La pareja IA/firmado hace visible la regla de oro. */
export function Insignia({ tipo, children }: { tipo: "ia" | "firmado" | "alerta" | "aviso" | "neutra"; children: ReactNode }) {
  return <span className={`insignia ${tipo}`}>{children}</span>;
}

export function Tarjeta({ borradorIA, children }: { borradorIA?: boolean; children: ReactNode }) {
  return <div className={`tarjeta${borradorIA ? " borrador-ia" : ""}`}>{children}</div>;
}

export function Seccion({ titulo, extra, children }: { titulo: string; extra?: ReactNode; children: ReactNode }) {
  return (
    <section style={{ marginBottom: "1.5rem" }}>
      <div className="fila separada" style={{ marginBottom: "0.5rem" }}>
        <h2>{titulo}</h2>
        {extra}
      </div>
      {children}
    </section>
  );
}

/** Hook: redibuja el componente cuando cambia cualquier recurso del repositorio. */
export function useCambiosRepositorio(repo: Repositorio): number {
  const [version, setVersion] = useState(0);
  useEffect(() => repo.suscribirse(() => setVersion((v) => v + 1)), [repo]);
  return version;
}
