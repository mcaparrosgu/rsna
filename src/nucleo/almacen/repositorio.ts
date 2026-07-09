/**
 * NÚCLEO · Repositorio de recursos FHIR.
 *
 * Es el "servidor FHIR" del prototipo: guarda, lee, busca y avisa de cambios.
 * Hoy persiste en IndexedDB (base de datos del navegador) con reserva en
 * memoria; mañana la MISMA interfaz puede implementarse contra un servidor
 * FHIR real (HAPI, etc.) sin tocar ninguna extensión. Ese es el punto de
 * sustitución previsto (DECISIONES D-3).
 */
import type { RecursoRSNA, TipoRecurso } from "../fhir/tipos";
import { ahora } from "../fhir/utilidades";

type Oyente = () => void;

const NOMBRE_BD = "rsna";
const ALMACEN = "recursos";

function abrirBD(): Promise<IDBDatabase | null> {
  return new Promise((resolver) => {
    if (typeof indexedDB === "undefined") return resolver(null);
    const peticion = indexedDB.open(NOMBRE_BD, 1);
    peticion.onupgradeneeded = () => {
      const bd = peticion.result;
      if (!bd.objectStoreNames.contains(ALMACEN)) {
        bd.createObjectStore(ALMACEN, { keyPath: "clave" });
      }
    };
    peticion.onsuccess = () => resolver(peticion.result);
    peticion.onerror = () => resolver(null); // sin IndexedDB → solo memoria
  });
}

export class Repositorio {
  /** Copia de trabajo en memoria: clave "Tipo/id" → recurso. */
  private memoria = new Map<string, RecursoRSNA>();
  private bd: IDBDatabase | null = null;
  private oyentes = new Set<Oyente>();
  private listo = false;

  /** Carga lo persistido (si hay) antes de arrancar la interfaz. */
  async iniciar(): Promise<void> {
    this.bd = await abrirBD();
    if (this.bd) {
      const todos = await new Promise<{ clave: string; recurso: RecursoRSNA }[]>((resolver) => {
        const tx = this.bd!.transaction(ALMACEN, "readonly").objectStore(ALMACEN).getAll();
        tx.onsuccess = () => resolver(tx.result ?? []);
        tx.onerror = () => resolver([]);
      });
      for (const fila of todos) this.memoria.set(fila.clave, fila.recurso);
    }
    this.listo = true;
  }

  get estaVacio(): boolean {
    return this.memoria.size === 0;
  }

  /** Guarda (crea o actualiza) un recurso y avisa a los suscriptores. */
  guardar<T extends RecursoRSNA>(recurso: T): T {
    recurso.meta = { ...recurso.meta, lastUpdated: ahora() };
    const clave = `${recurso.resourceType}/${recurso.id}`;
    this.memoria.set(clave, recurso);
    if (this.bd) {
      try {
        this.bd.transaction(ALMACEN, "readwrite").objectStore(ALMACEN).put({ clave, recurso });
      } catch {
        /* si falla la persistencia, la memoria sigue siendo válida en la sesión */
      }
    }
    this.avisar();
    return recurso;
  }

  leer<T extends RecursoRSNA>(tipo: T["resourceType"], id: string): T | undefined {
    return this.memoria.get(`${tipo}/${id}`) as T | undefined;
  }

  /** Búsqueda sencilla: todos los recursos de un tipo que pasen el filtro. */
  buscar<T extends RecursoRSNA>(tipo: T["resourceType"], filtro?: (r: T) => boolean): T[] {
    const resultado: T[] = [];
    for (const [clave, recurso] of this.memoria) {
      if (clave.startsWith(tipo + "/")) {
        const r = recurso as T;
        if (!filtro || filtro(r)) resultado.push(r);
      }
    }
    // Más reciente primero: orden útil por defecto en clínica.
    return resultado.sort((a, b) => (b.meta?.lastUpdated ?? "").localeCompare(a.meta?.lastUpdated ?? ""));
  }

  contar(tipo: TipoRecurso): number {
    let n = 0;
    for (const clave of this.memoria.keys()) if (clave.startsWith(tipo + "/")) n += 1;
    return n;
  }

  /** Las pantallas se suscriben para redibujarse cuando algo cambia. */
  suscribirse(oyente: Oyente): () => void {
    this.oyentes.add(oyente);
    return () => this.oyentes.delete(oyente);
  }

  private avisar(): void {
    if (!this.listo) return;
    for (const o of this.oyentes) o();
  }

  /** Borra TODO (botón de reinicio de la demo). */
  async vaciar(): Promise<void> {
    this.memoria.clear();
    if (this.bd) {
      await new Promise<void>((resolver) => {
        const tx = this.bd!.transaction(ALMACEN, "readwrite").objectStore(ALMACEN).clear();
        tx.onsuccess = () => resolver();
        tx.onerror = () => resolver();
      });
    }
    this.avisar();
  }
}
