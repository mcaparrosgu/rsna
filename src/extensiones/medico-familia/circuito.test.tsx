/**
 * EXTENSIÓN 1 · Médico de familia — test de circuito completo.
 *
 * dato de entrada → sugerencia de la pasarela IA → validación/edición humana
 * → firma (rol medico-familia) → AuditEvent.
 *
 * Circuito elegido: DERIVACIÓN (A-06-5). Es el más representativo porque
 * pasa por dos motores de IA encadenados (priorizarDerivacion + redactarVolante)
 * y dos AuditEvent (creación del borrador + firma), ambos con decisión humana
 * explícita registrada (EXT.DECISION_HUMANA).
 */
import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Repositorio } from "../../nucleo/almacen/repositorio";
import { Autenticacion, USUARIOS_DEMO } from "../../nucleo/auth/auth";
import { Auditoria } from "../../nucleo/auditoria/auditoria";
import { BusDeEventos } from "../../nucleo/eventos/bus";
import { pasarelaIA } from "../../nucleo/ia/pasarela";
import type { ContextoExtension } from "../../nucleo/extensiones/tipos";
import type { ServiceRequest, AuditEvent, DocumentReference, Patient } from "../../nucleo/fhir/tipos";
import { EXT } from "../../nucleo/fhir/tipos";
import { leerExt } from "../../nucleo/fhir/utilidades";
import { crearPanelDerivaciones } from "./PanelDerivaciones";

async function construirCtx(): Promise<ContextoExtension> {
  const repo = new Repositorio();
  await repo.iniciar();
  const auth = new Autenticacion();
  const medica = USUARIOS_DEMO.find((u) => u.rol === "medico-familia")!;
  const sesion = auth.entrar(medica.practitionerId, medica.pin);
  const auditoria = new Auditoria(repo, auth);
  const eventos = new BusDeEventos();
  return { repo, auth, sesion, auditoria, eventos, ia: pasarelaIA };
}

function sembrarPaciente(repo: Repositorio) {
  const paciente: Patient = {
    resourceType: "Patient", id: "pac-test",
    name: [{ text: "Paciente de Prueba" }],
    birthDate: "1970-01-01", // <75 años: no añade el criterio de edad a la priorización (evita interferir en el test)
  };
  repo.guardar(paciente);
  return paciente;
}

describe("Extensión Médico de familia — circuito completo (derivación, A-06-5)", () => {
  let ctx: ContextoExtension;

  beforeEach(async () => {
    ctx = await construirCtx();
    sembrarPaciente(ctx.repo);
  });

  it("dato → sugerencia IA → edición humana → firma → AuditEvent, con priorización explicable", async () => {
    const usuario = userEvent.setup();
    const PanelDerivaciones = crearPanelDerivaciones(ctx);
    render(<PanelDerivaciones />);

    // 1) DATO DE ENTRADA: el médico crea el borrador de derivación.
    await usuario.type(screen.getByPlaceholderText("Traumatología, Cardiología…"), "Traumatología");
    await usuario.type(
      screen.getByPlaceholderText("Lumbalgia de 3 semanas sin respuesta a…"),
      "Sospecha de malignidad, dolor incapacitante"
    );
    await usuario.click(screen.getByRole("button", { name: "Crear borrador de volante" }));

    // El borrador nace SIN firmar (intent proposal / status draft).
    let borradores = ctx.repo.buscar<ServiceRequest>("ServiceRequest", (s) => s.status === "draft");
    expect(borradores).toHaveLength(1);
    expect(borradores[0].intent).toBe("proposal");
    expect(leerExt(borradores[0], EXT.DECISION_HUMANA)).toBeUndefined(); // sin decisión humana todavía

    // 2) SUGERENCIA DE LA IA: la tarjeta de borrador muestra la prioridad sugerida
    // y el "porqué" (pasarelaIA.priorizarDerivacion), explicable (AI Act art. 13).
    expect(screen.getByText(/Prioridad sugerida:/)).toBeInTheDocument();

    // 3) VALIDACIÓN/EDICIÓN HUMANA: el médico marca criterios clínicos que
    // CAMBIAN la prioridad sugerida por el motor determinista.
    await usuario.click(screen.getByLabelText("Sospecha de malignidad"));
    await usuario.click(screen.getByLabelText("Dolor incapacitante"));
    // sospechaMaligna(+3) + dolorIncapacitante(+1) = 4 puntos → "asap" (P2 · Preferente)
    expect(await screen.findByText(/Sospecha de malignidad declarada \(\+3\)/)).toBeInTheDocument();
    expect(screen.getAllByText(/P2 · Preferente/).length).toBeGreaterThan(0);

    // Regla estructural: SIN firma, la propuesta sigue sin ser definitiva.
    borradores = ctx.repo.buscar<ServiceRequest>("ServiceRequest", (s) => s.status === "draft");
    expect(borradores).toHaveLength(1);
    expect(ctx.repo.buscar<ServiceRequest>("ServiceRequest", (s) => s.status === "active")).toHaveLength(0);

    // 4) FIRMA por un usuario con rol autorizado (medico-familia, sesión activa).
    await usuario.click(screen.getByRole("button", { name: "✓ Firmar y enviar derivación" }));

    // Tras la firma: intent proposal → order, status draft → active.
    const firmadas = ctx.repo.buscar<ServiceRequest>("ServiceRequest", (s) => s.status === "active");
    expect(firmadas).toHaveLength(1);
    const sr = firmadas[0];
    expect(sr.intent).toBe("order");
    expect(sr.priority).toBe("asap");
    // La decisión humana queda registrada: como se editaron los criterios
    // (mantuvo la prioridad sugerida sin volver a tocar el selector), cuenta "aceptada".
    expect(leerExt(sr, EXT.DECISION_HUMANA)).toBe("aceptada");

    // El volante ENRIQUECIDO (redactarVolante, 2º motor de IA) se genera y
    // adjunta como DocumentReference FINAL en el mismo acto de firma.
    const volanteRef = sr.supportingInfo?.[0]?.reference;
    expect(volanteRef).toMatch(/^DocumentReference\//);
    const volante = ctx.repo.leer<DocumentReference>("DocumentReference", volanteRef!.split("/")[1]);
    expect(volante?.docStatus).toBe("final");

    // 5) REGISTRO EN AuditEvent: coherente (quién, cuándo, qué recurso, qué acción).
    const auditorias = ctx.repo.buscar<AuditEvent>("AuditEvent");
    const auditoriaFirma = auditorias.find((a) => a.entity?.[0]?.description?.includes("Derivación firmada"));
    expect(auditoriaFirma).toBeDefined();
    expect(auditoriaFirma!.action).toBe("U");
    expect(auditoriaFirma!.agent[0].name).toContain("medico-familia"); // QUIÉN (rol autorizado)
    expect(auditoriaFirma!.agent[0].who?.reference).toBe(`Practitioner/${ctx.sesion.practitionerId}`);
    expect(auditoriaFirma!.recorded).toBeTruthy(); // CUÁNDO
    expect(auditoriaFirma!.entity?.[0].what?.reference).toBe(`ServiceRequest/${sr.id}`); // QUÉ RECURSO
    expect(auditoriaFirma!.purposeOfEvent?.[0].text).toBe("priorizacion-derivacion"); // QUÉ ACCIÓN

    // También hubo auditoría en la CREACIÓN del borrador (paso 1).
    expect(auditorias.some((a) => a.entity?.[0]?.description?.includes("Borrador de derivación creado"))).toBe(true);
  });

  it("regla estructural: descartar un borrador NUNCA lo deja en estado firmado/activo", async () => {
    const usuario = userEvent.setup();
    const PanelDerivaciones = crearPanelDerivaciones(ctx);
    const { rerender } = render(<PanelDerivaciones />);

    await usuario.type(screen.getByPlaceholderText("Traumatología, Cardiología…"), "Dermatología");
    await usuario.click(screen.getByRole("button", { name: "Crear borrador de volante" }));
    rerender(<PanelDerivaciones />);

    await usuario.click(await screen.findByRole("button", { name: "Descartar" }));

    expect(ctx.repo.buscar<ServiceRequest>("ServiceRequest", (s) => s.status === "active")).toHaveLength(0);
    expect(ctx.repo.buscar<ServiceRequest>("ServiceRequest", (s) => s.status === "revoked")).toHaveLength(1);
  });

  it("re-priorización en lista de espera exige motivo y queda auditada (autorización explícita)", async () => {
    const usuario = userEvent.setup();
    const PanelDerivaciones = crearPanelDerivaciones(ctx);
    const { rerender } = render(<PanelDerivaciones />);

    await usuario.type(screen.getByPlaceholderText("Traumatología, Cardiología…"), "Neurología");
    await usuario.click(screen.getByRole("button", { name: "Crear borrador de volante" }));
    rerender(<PanelDerivaciones />);
    await usuario.click(await screen.findByRole("button", { name: "✓ Firmar y enviar derivación" }));
    rerender(<PanelDerivaciones />);

    const sr = ctx.repo.buscar<ServiceRequest>("ServiceRequest", (s) => s.status === "active")[0];
    const tarjetaEnLista = screen.getByText(/Neurología/).closest(".tarjeta") as HTMLElement;
    await usuario.click(within(tarjetaEnLista).getByRole("button", { name: /re-priorizar/ }));

    // Botón deshabilitado sin motivo: la re-priorización exige justificación humana.
    const botonAutorizar = screen.getByRole("button", { name: "✓ Autorizar re-priorización" });
    expect(botonAutorizar).toBeDisabled();

    await usuario.type(screen.getByPlaceholderText(/Motivo clínico del cambio/), "El paciente ha empeorado bruscamente");
    expect(botonAutorizar).toBeEnabled();
    await usuario.click(botonAutorizar);

    const auditorias = ctx.repo.buscar<AuditEvent>("AuditEvent");
    expect(
      auditorias.some((a) => a.entity?.[0]?.what?.reference === `ServiceRequest/${sr.id}` && a.entity[0].description?.includes("Re-priorización autorizada"))
    ).toBe(true);
  });
});
