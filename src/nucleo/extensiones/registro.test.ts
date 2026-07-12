import { describe, it, expect } from "vitest";
import { cargarExtensionesDeRol, manifiestosDisponibles } from "./registro";
import type { ContextoExtension } from "./tipos";
import type { RolRSNA } from "../fhir/tipos";
import { Repositorio } from "../almacen/repositorio";
import { Autenticacion, USUARIOS_DEMO } from "../auth/auth";
import { Auditoria } from "../auditoria/auditoria";
import { BusDeEventos } from "../eventos/bus";
import { pasarelaIA } from "../ia/pasarela";
// Mismo módulo singleton que usa registro.ts internamente (import.meta.glob
// resuelve al mismo fichero): mutar este objeto simula que a una extensión
// real le falte una capacidad del núcleo, sin tocar el registro en sí.
import { manifiesto as manifiestoMedico } from "../../extensiones/medico-familia/manifest";

async function construirCtx(rol: RolRSNA): Promise<ContextoExtension> {
  const repo = new Repositorio();
  await repo.iniciar();
  const auth = new Autenticacion();
  const usuario = USUARIOS_DEMO.find((u) => u.rol === rol);
  // "paciente" no tiene usuario de demo (rol futuro, sin extensión propia —
  // ver BACKLOG_EXTENSIONES N-1): construimos la sesión a mano para probar
  // igualmente que el registro no monta nada para ese rol.
  const sesion = usuario
    ? auth.entrar(usuario.practitionerId, usuario.pin)
    : { practitionerId: "pac-1", nombre: "Paciente demo", rol, scopes: [], inicio: new Date().toISOString() };
  const auditoria = new Auditoria(repo, auth);
  const eventos = new BusDeEventos();
  return { repo, auth, sesion, auditoria, eventos, ia: pasarelaIA };
}

describe("Registro de extensiones (nucleo/extensiones/registro.ts)", () => {
  it("manifiestosDisponibles() descubre los manifiestos reales del repositorio (import.meta.glob)", () => {
    const ids = manifiestosDisponibles().map((m) => m.id);
    expect(ids).toEqual(expect.arrayContaining([
      "medico-familia", "enfermeria", "derivaciones-ap", "enfermeria-hospitalaria",
    ]));
  });

  it("solo se montan las extensiones cuyo rol coincide con la sesión (medico-familia)", async () => {
    const ctx = await construirCtx("medico-familia");
    const resultado = await cargarExtensionesDeRol("medico-familia", ctx);
    expect(resultado.cargadas.map((m) => m.id)).toEqual(["medico-familia"]);
    expect(resultado.errores).toEqual([]);
    expect(resultado.paneles.length).toBeGreaterThan(0);
    // Ningún panel de otras extensiones se coló.
    expect(resultado.paneles.some((p) => p.id === "rpm")).toBe(false);
  });

  it("solo se montan las extensiones cuyo rol coincide con la sesión (enfermeria)", async () => {
    const ctx = await construirCtx("enfermeria");
    const resultado = await cargarExtensionesDeRol("enfermeria", ctx);
    expect(resultado.cargadas.map((m) => m.id)).toEqual(["enfermeria"]);
  });

  it("un rol sin extensiones (paciente) no monta nada y no falla", async () => {
    const ctx = await construirCtx("paciente");
    const resultado = await cargarExtensionesDeRol("paciente", ctx);
    expect(resultado.cargadas).toEqual([]);
    expect(resultado.paneles).toEqual([]);
    expect(resultado.errores).toEqual([]);
  });

  it("registra un AuditEvent 'E' por cada extensión cargada", async () => {
    const ctx = await construirCtx("medico-familia");
    await cargarExtensionesDeRol("medico-familia", ctx);
    const eventos = ctx.repo.buscar("AuditEvent");
    expect(eventos.some((e: any) => e.action === "E" && e.entity?.[0]?.description?.includes("medico-familia"))).toBe(true);
  });

  it("si a una extensión le faltan capacidades del núcleo, falla EXPLÍCITAMENTE (no en silencio): no se monta y queda en 'errores'", async () => {
    const capacidadesOriginales = manifiestoMedico.capacidadesNucleo;
    // @ts-expect-error -- forzamos una capacidad inexistente para probar el fallo explícito
    manifiestoMedico.capacidadesNucleo = [...capacidadesOriginales, "capacidad-inventada-que-no-existe"];
    try {
      const ctx = await construirCtx("medico-familia");
      const resultado = await cargarExtensionesDeRol("medico-familia", ctx);
      expect(resultado.cargadas).toEqual([]); // no se montó
      expect(resultado.paneles).toEqual([]); // ni sus paneles
      expect(resultado.errores).toHaveLength(1);
      expect(resultado.errores[0]).toMatchObject({ id: "medico-familia" });
      expect(resultado.errores[0].motivo).toContain("capacidad-inventada-que-no-existe");
    } finally {
      manifiestoMedico.capacidadesNucleo = capacidadesOriginales; // no contaminar otros tests
    }
  });

  it("dos extensiones cargadas para roles distintos no se pisan: paneles y ids son disjuntos", async () => {
    const ctxMedico = await construirCtx("medico-familia");
    const ctxEnfermera = await construirCtx("enfermeria");
    const resultadoMedico = await cargarExtensionesDeRol("medico-familia", ctxMedico);
    const resultadoEnfermera = await cargarExtensionesDeRol("enfermeria", ctxEnfermera);

    const idsMedico = new Set(resultadoMedico.paneles.map((p) => p.id));
    const idsEnfermera = new Set(resultadoEnfermera.paneles.map((p) => p.id));
    const interseccion = [...idsMedico].filter((id) => idsEnfermera.has(id));
    // 'inicio' y 'auditoria' son paneles compartidos del núcleo (mismo id por
    // diseño, cada uno con su propio ctx): el resto de paneles de extensión no debe coincidir.
    const interseccionSinCompartidos = interseccion.filter((id) => id !== "inicio" && id !== "auditoria");
    expect(interseccionSinCompartidos).toEqual([]);
  });
});
