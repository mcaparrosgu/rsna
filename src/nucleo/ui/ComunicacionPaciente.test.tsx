/**
 * NÚCLEO · ComunicacionPaciente — test de circuito (GAP-A, D-36).
 *
 * Circuito extraído de medico-familia/PanelGestion.tsx (f.5) y
 * enfermeria/PanelRPM.tsx (f.3): candidato con consentimiento → verificación
 * de identidad → Communication con el aviso del art. 50 del AI Act → auditoría
 * con el propósito que declara la extensión llamante. Bloqueo sin consentimiento.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Repositorio } from "../almacen/repositorio";
import { Autenticacion, USUARIOS_DEMO } from "../auth/auth";
import { Auditoria } from "../auditoria/auditoria";
import { BusDeEventos } from "../eventos/bus";
import { pasarelaIA } from "../ia/pasarela";
import type { ContextoExtension } from "../extensiones/tipos";
import type { AuditEvent, Communication, Consent, Patient } from "../fhir/tipos";
import { EXT } from "../fhir/tipos";
import { leerExt } from "../fhir/utilidades";
import { AVISO_SISTEMA_AUTOMATICO, ComunicacionesPaciente, verificarIdentidad, type CandidatoComunicacion } from "./ComunicacionPaciente";

async function construirCtx(): Promise<ContextoExtension> {
  const repo = new Repositorio();
  await repo.iniciar();
  const auth = new Autenticacion();
  const medica = USUARIOS_DEMO.find((u) => u.rol === "medico-familia")!;
  const sesion = auth.entrar(medica.practitionerId, medica.pin);
  return { repo, auth, sesion, auditoria: new Auditoria(repo, auth), eventos: new BusDeEventos(), ia: pasarelaIA };
}

function sembrarPaciente(repo: Repositorio, id: string): Patient {
  const paciente: Patient = { resourceType: "Patient", id, name: [{ text: "Paciente Comunicación" }] };
  repo.guardar(paciente);
  return paciente;
}

function sembrarConsentimiento(repo: Repositorio, pacienteId: string) {
  repo.guardar<Consent>({
    resourceType: "Consent", id: `consent-${pacienteId}`, status: "active",
    scope: { text: "comunicacion" }, category: [{ text: "comunicacion-resultados" }],
    patient: { reference: `Patient/${pacienteId}` }, provision: { type: "permit" },
  });
}

describe("nucleo/ui/ComunicacionPaciente — circuito compartido (GAP-A)", () => {
  let ctx: ContextoExtension;

  beforeEach(async () => {
    ctx = await construirCtx();
  });

  it("verificarIdentidad: hoy simula éxito (D-8) — único punto de sustitución futuro", () => {
    const p = sembrarPaciente(ctx.repo, "pac-id-1");
    expect(verificarIdentidad(p)).toBe("dni-verificado");
  });

  it("sin Consent activo del canal: bloqueado, no se comunica (RGPD)", () => {
    const p = sembrarPaciente(ctx.repo, "pac-sin-consent");
    const candidatos: CandidatoComunicacion[] = [{ id: p.id, paciente: p, etiqueta: "Peso", mensaje: "Dentro de rango" }];
    render(<ComunicacionesPaciente ctx={ctx} candidatos={candidatos} proposito="comunicacion-resultados-normales" />);

    expect(screen.getByText("Bloqueado", { exact: false })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Verificar identidad y comunicar" })).not.toBeInTheDocument();
    expect(ctx.repo.buscar<Communication>("Communication")).toHaveLength(0);
  });

  it("con Consent activo: crea Communication con el aviso del art. 50 (AI Act), identidad verificada y AuditEvent con el propósito de la extensión llamante", async () => {
    const user = userEvent.setup();
    const p = sembrarPaciente(ctx.repo, "pac-con-consent");
    sembrarConsentimiento(ctx.repo, p.id);
    const candidatos: CandidatoComunicacion[] = [{ id: p.id, paciente: p, etiqueta: "Peso", mensaje: "Tu peso está dentro de rango." }];
    render(<ComunicacionesPaciente ctx={ctx} candidatos={candidatos} proposito="comunicacion-resultados-normales" />);

    await user.click(screen.getByRole("button", { name: "Verificar identidad y comunicar" }));

    const com = ctx.repo.buscar<Communication>("Communication")[0];
    expect(com).toBeDefined();
    expect(com.payload?.[0]?.contentString).toContain("Tu peso está dentro de rango.");
    // Art. 50 AI Act: visible para el paciente en el propio mensaje.
    expect(com.payload?.[0]?.contentString).toContain(AVISO_SISTEMA_AUTOMATICO);
    expect(leerExt(com, EXT.ORIGEN)).toBe("ia");
    expect(leerExt(com, EXT.VERIFICACION_IDENTIDAD)).toBe("dni-verificado");

    const auditorias = ctx.repo.buscar<AuditEvent>("AuditEvent");
    const propia = auditorias.find((a) => a.entity?.[0]?.what?.reference === `Communication/${com.id}`);
    expect(propia).toBeDefined();
    expect(propia!.purposeOfEvent?.[0]?.text).toBe("comunicacion-resultados-normales");
  });

  it("el efecto propio de la extensión (alComunicar) se ejecuta tras guardar la Communication", async () => {
    const user = userEvent.setup();
    const p = sembrarPaciente(ctx.repo, "pac-efecto");
    sembrarConsentimiento(ctx.repo, p.id);
    let ejecutado = false;
    const candidatos: CandidatoComunicacion[] = [{
      id: p.id, paciente: p, etiqueta: "Peso", mensaje: "Dentro de rango",
      alComunicar: () => { ejecutado = true; },
    }];
    render(<ComunicacionesPaciente ctx={ctx} candidatos={candidatos} proposito="comunicacion-resultados-normales" />);

    await user.click(screen.getByRole("button", { name: "Verificar identidad y comunicar" }));
    expect(ejecutado).toBe(true);
  });
});
