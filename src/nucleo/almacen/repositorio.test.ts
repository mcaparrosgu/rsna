import { describe, it, expect, beforeEach } from "vitest";
import { Repositorio } from "./repositorio";
import type { Patient, Observation } from "../fhir/tipos";

// En jsdom (y en Node) `indexedDB` no está definido, así que el repositorio
// cae automáticamente a su reserva en memoria (D-3). Eso hace estas pruebas
// deterministas sin necesitar un polyfill de IndexedDB.
describe("Repositorio FHIR (nucleo/almacen/repositorio.ts)", () => {
  let repo: Repositorio;

  beforeEach(async () => {
    repo = new Repositorio();
    await repo.iniciar();
  });

  it("arranca vacío cuando no hay datos previos", () => {
    expect(repo.estaVacio).toBe(true);
  });

  it("guarda y lee un recurso por tipo + id", () => {
    const paciente: Patient = { resourceType: "Patient", id: "p1", name: [{ text: "Ana" }] };
    repo.guardar(paciente);
    const leido = repo.leer<Patient>("Patient", "p1");
    expect(leido?.id).toBe("p1");
    expect(leido?.name?.[0].text).toBe("Ana");
  });

  it("leer() de un recurso inexistente devuelve undefined (no lanza)", () => {
    expect(repo.leer<Patient>("Patient", "no-existe")).toBeUndefined();
  });

  it("guardar() añade meta.lastUpdated y actualiza en sitio (upsert por clave tipo/id)", () => {
    const p: Patient = { resourceType: "Patient", id: "p1" };
    const guardado1 = repo.guardar(p);
    expect(guardado1.meta?.lastUpdated).toBeTruthy();

    repo.guardar<Patient>({ ...p, name: [{ text: "Actualizado" }] });
    expect(repo.contar("Patient")).toBe(1); // no duplica: mismo tipo/id
    expect(repo.leer<Patient>("Patient", "p1")?.name?.[0].text).toBe("Actualizado");
  });

  it("buscar() filtra por tipo y no mezcla otros tipos de recurso", () => {
    repo.guardar<Patient>({ resourceType: "Patient", id: "p1" });
    repo.guardar<Patient>({ resourceType: "Patient", id: "p2" });
    repo.guardar<Observation>({
      resourceType: "Observation", id: "o1", status: "final",
      code: { text: "Peso" }, subject: { reference: "Patient/p1" },
    });
    expect(repo.buscar<Patient>("Patient")).toHaveLength(2);
    expect(repo.buscar<Observation>("Observation")).toHaveLength(1);
  });

  it("buscar() aplica el filtro adicional cuando se pasa", () => {
    repo.guardar<Patient>({ resourceType: "Patient", id: "p1", gender: "female" });
    repo.guardar<Patient>({ resourceType: "Patient", id: "p2", gender: "male" });
    const mujeres = repo.buscar<Patient>("Patient", (p) => p.gender === "female");
    expect(mujeres.map((p) => p.id)).toEqual(["p1"]);
  });

  it("buscar() ordena por lastUpdated descendente (más reciente primero)", async () => {
    repo.guardar<Patient>({ resourceType: "Patient", id: "viejo" });
    await new Promise((r) => setTimeout(r, 2));
    repo.guardar<Patient>({ resourceType: "Patient", id: "nuevo" });
    const resultado = repo.buscar<Patient>("Patient");
    expect(resultado[0].id).toBe("nuevo");
    expect(resultado[1].id).toBe("viejo");
  });

  it("contar() cuenta solo el tipo pedido", () => {
    repo.guardar<Patient>({ resourceType: "Patient", id: "p1" });
    repo.guardar<Patient>({ resourceType: "Patient", id: "p2" });
    expect(repo.contar("Patient")).toBe(2);
    expect(repo.contar("Observation")).toBe(0);
  });

  it("suscribirse() avisa a los oyentes en cada guardado tras iniciar()", () => {
    let avisos = 0;
    const cancelar = repo.suscribirse(() => { avisos += 1; });
    repo.guardar<Patient>({ resourceType: "Patient", id: "p1" });
    repo.guardar<Patient>({ resourceType: "Patient", id: "p2" });
    expect(avisos).toBe(2);
    cancelar();
    repo.guardar<Patient>({ resourceType: "Patient", id: "p3" });
    expect(avisos).toBe(2); // ya no está suscrito
  });

  it("no avisa a los oyentes con guardados ocurridos ANTES de iniciar() (evita redibujos prematuros)", async () => {
    const repoSinIniciar = new Repositorio();
    let avisos = 0;
    repoSinIniciar.suscribirse(() => { avisos += 1; });
    // guardar() antes de iniciar() no debe avisar (this.listo === false)
    repoSinIniciar.guardar<Patient>({ resourceType: "Patient", id: "temprano" });
    expect(avisos).toBe(0);
  });

  it("vaciar() borra todos los recursos y vuelve a estaVacio=true", async () => {
    repo.guardar<Patient>({ resourceType: "Patient", id: "p1" });
    expect(repo.estaVacio).toBe(false);
    await repo.vaciar();
    expect(repo.estaVacio).toBe(true);
    expect(repo.buscar<Patient>("Patient")).toHaveLength(0);
  });

  it("integridad: el recurso leído conserva exactamente los campos guardados (no se corrompe al persistir)", () => {
    const obs: Observation = {
      resourceType: "Observation", id: "o1", status: "final",
      code: { coding: [{ system: "http://loinc.org", code: "29463-7" }], text: "Peso corporal" },
      subject: { reference: "Patient/p1" },
      valueQuantity: { value: 82.5, unit: "kg" },
    };
    repo.guardar(obs);
    const leido = repo.leer<Observation>("Observation", "o1");
    expect(leido?.valueQuantity).toEqual({ value: 82.5, unit: "kg" });
    expect(leido?.code.coding?.[0].code).toBe("29463-7");
  });
});
