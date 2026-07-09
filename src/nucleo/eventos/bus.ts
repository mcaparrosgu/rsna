/**
 * NÚCLEO · Bus de eventos — cómo cooperan las extensiones SIN importarse entre sí.
 * Ejemplo: médico crea Task para enfermería → publica "tarea.creada" →
 * la extensión de enfermería (si está cargada) refresca su bandeja.
 */
type Manejador = (dato?: unknown) => void;

export class BusDeEventos {
  private manejadores = new Map<string, Set<Manejador>>();

  suscribir(evento: string, manejador: Manejador): () => void {
    if (!this.manejadores.has(evento)) this.manejadores.set(evento, new Set());
    this.manejadores.get(evento)!.add(manejador);
    return () => this.manejadores.get(evento)?.delete(manejador);
  }

  publicar(evento: string, dato?: unknown): void {
    this.manejadores.get(evento)?.forEach((m) => m(dato));
  }
}
