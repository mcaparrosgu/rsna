/**
 * EXTENSIÓN calidad · Test de circuito del panel de indicadores (Ítem 5).
 *
 * Tres cosas que el diseño exige verificar explícitamente (además del
 * cálculo, ya cubierto en nucleo/indicadores/indicadores.test.ts):
 *   1. Control de acceso por rol: SOLO "calidad" monta esta extensión.
 *   2. Filtrado de campos: el panel NUNCA renderiza entity.description ni
 *      entity.what.display, aunque el AuditEvent los lleve (G-28).
 *   3. Honestidad estadística: n<5 no muestra porcentaje; los dos ceros
 *      distintos (§1.3) tienen textos distintos.
 */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { Repositorio } from "../../nucleo/almacen/repositorio";
import { Autenticacion, USUARIOS_DEMO } from "../../nucleo/auth/auth";
import { Auditoria } from "../../nucleo/auditoria/auditoria";
import { BusDeEventos } from "../../nucleo/eventos/bus";
import { pasarelaIA } from "../../nucleo/ia/pasarela";
import type { ContextoExtension } from "../../nucleo/extensiones/tipos";
import type { Patient } from "../../nucleo/fhir/tipos";
import { cargarExtensionesDeRol } from "../../nucleo/extensiones/registro";
import { crearPanelIndicadores } from "./PanelIndicadores";

async function construirCtx(rolPractitionerId: string): Promise<{ ctx: ContextoExtension; repo: Repositorio }> {
  const repo = new Repositorio();
  await repo.iniciar();
  const auth = new Autenticacion();
  const usuario = USUARIOS_DEMO.find((u) => u.practitionerId === rolPractitionerId)!;
  const sesion = auth.entrar(usuario.practitionerId, usuario.pin);
  const auditoria = new Auditoria(repo, auth);
  return { ctx: { repo, auth, sesion, auditoria, eventos: new BusDeEventos(), ia: pasarelaIA }, repo };
}

describe("Extensión calidad — control de acceso por rol (D-39)", () => {
  it("SOLO el rol 'calidad' monta el panel de indicadores", async () => {
    const { ctx } = await construirCtx("prof-calidad");
    const resultado = await cargarExtensionesDeRol("calidad", ctx);
    expect(resultado.cargadas.map((m) => m.id)).toEqual(["calidad"]);
    expect(resultado.paneles.some((p) => p.id === "indicadores")).toBe(true);
  });

  it("ningún otro rol (medico-familia) monta el panel de indicadores", async () => {
    const { ctx } = await construirCtx("prof-medica");
    const resultado = await cargarExtensionesDeRol("medico-familia", ctx);
    expect(resultado.cargadas.map((m) => m.id)).not.toContain("calidad");
    expect(resultado.paneles.some((p) => p.id === "indicadores")).toBe(false);
  });

  it("enfermeria tampoco monta el panel de indicadores", async () => {
    const { ctx } = await construirCtx("prof-enfermero");
    const resultado = await cargarExtensionesDeRol("enfermeria", ctx);
    expect(resultado.paneles.some((p) => p.id === "indicadores")).toBe(false);
  });
});

describe("Extensión calidad — filtrado de campos identificables (§3.2/G-28), OBLIGATORIO", () => {
  it("un AuditEvent con nombre de paciente en entity.description NUNCA aparece en el panel renderizado", async () => {
    const { ctx, repo } = await construirCtx("prof-medica");
    const paciente: Patient = { resourceType: "Patient", id: "pac-secreto", name: [{ text: "Herminia Contreras Salduendo" }] };
    repo.guardar(paciente);

    // Evento realista: descripción en texto libre con el nombre del paciente,
    // igual que produce hoy ComunicacionPaciente.tsx / los paneles clínicos.
    ctx.auditoria.registrar(
      "C",
      "Resultado normal comunicado a Herminia Contreras Salduendo por llamada",
      paciente,
      "comunicacion-resultados-normales"
    );

    const PanelIndicadores = crearPanelIndicadores(ctx);
    render(<PanelIndicadores />);

    expect(screen.queryByText(/Herminia/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Contreras Salduendo/i)).not.toBeInTheDocument();
    expect(document.body.textContent).not.toContain("Herminia");
    // Tampoco la referencia estructurada del paciente debe aparecer como texto plano.
    expect(document.body.textContent).not.toContain(`Patient/${paciente.id}`);
  });

  it("el detalle desplegable de una cifra solo muestra id/fecha/acción/propósito, no entity", async () => {
    const { ctx, repo } = await construirCtx("prof-medica");
    const paciente: Patient = { resourceType: "Patient", id: "pac-detalle", name: [{ text: "Nombre No Debe Verse" }] };
    repo.guardar(paciente);
    for (let i = 0; i < 5; i++) {
      const p2: Patient = { resourceType: "Patient", id: `pac-${i}`, name: [{ text: `Nombre No Debe Verse ${i}` }] };
      repo.guardar(p2);
      ctx.auditoria.registrar("E", `Comunicación bloqueada: sin consentimiento (${p2.name?.[0]?.text})`, p2, "comunicacion-resultados-normales", undefined, "4");
    }

    const PanelIndicadores = crearPanelIndicadores(ctx);
    const { container } = render(<PanelIndicadores />);
    const detalles = container.querySelectorAll("details");
    for (const d of Array.from(detalles)) {
      (d as HTMLDetailsElement).open = true;
    }
    expect(document.body.textContent).not.toContain("Nombre No Debe Verse");
  });
});

describe("Extensión calidad — honestidad estadística en el panel renderizado", () => {
  it("con menos de 5 propuestas decididas no se muestra un porcentaje", async () => {
    const { ctx, repo } = await construirCtx("prof-medica");
    for (let i = 0; i < 2; i++) {
      const doc: Patient = { resourceType: "Patient", id: `doc-honestidad-${i}`, name: [{ text: `Paciente ${i}` }] };
      repo.guardar(doc);
      ctx.auditoria.registrar("C", "Borrador de justificante creado", doc, "justificante-asistencia");
      ctx.auditoria.registrar("U", "Justificante firmado", doc, "justificante-asistencia", "aceptada");
    }

    const PanelIndicadores = crearPanelIndicadores(ctx);
    render(<PanelIndicadores />);

    expect(screen.getByText(/muestra insuficiente para un porcentaje/i)).toBeInTheDocument();
  });

  it("caso A y caso B muestran textos distintos (sin actividad vs. sin decisión)", async () => {
    const { ctx, repo } = await construirCtx("prof-medica");
    // Caso B para peticion-prueba: una propuesta creada, ninguna decisión.
    const sr: Patient = { resourceType: "Patient", id: "pp-sin-decidir", name: [{ text: "Paciente Prueba" }] };
    repo.guardar(sr);
    ctx.auditoria.registrar("C", "Borrador de petición de prueba creado", sr, "peticion-prueba");

    const PanelIndicadores = crearPanelIndicadores(ctx);
    render(<PanelIndicadores />);

    // Caso B: hay al menos una propuesta sin decisión con su propio aviso.
    expect(screen.getByText(/sin ninguna decisión humana registrada en este periodo/i)).toBeInTheDocument();
    // Caso A: al menos otra función (p. ej. repriorización) sigue sin actividad.
    expect(screen.getAllByText(/Sin actividad de IA registrada en este periodo/i).length).toBeGreaterThan(0);
  });
});

describe("Extensión calidad — export y detalle auditable", () => {
  it("el panel expone un botón de exportación JSON", async () => {
    const { ctx } = await construirCtx("prof-calidad");
    const PanelIndicadores = crearPanelIndicadores(ctx);
    render(<PanelIndicadores />);
    expect(screen.getByRole("button", { name: /Exportar JSON/i })).toBeInTheDocument();
  });
});

describe("Extensión calidad — notas de limitación conocida (volante enriquecido / CDSS)", () => {
  it("la fila 'priorizacion-derivacion' muestra la nota sobre el volante enriquecido", async () => {
    const { ctx } = await construirCtx("prof-calidad");
    const PanelIndicadores = crearPanelIndicadores(ctx);
    render(<PanelIndicadores />);
    expect(screen.getByText(/refleja solo la decisión sobre la PRIORIDAD sugerida por la IA/i)).toBeInTheDocument();
  });

  it("la fila 'seguridad-medicacion' muestra la nota sobre los avisos CDSS sin evento de creación", async () => {
    const { ctx } = await construirCtx("prof-calidad");
    const PanelIndicadores = crearPanelIndicadores(ctx);
    render(<PanelIndicadores />);
    expect(screen.getByText(/Este indicador todavía no puede medirse de forma fiable/i)).toBeInTheDocument();
  });

  it("una fila sin nota conocida (documentacion-asistida) NO muestra ningún bloque de 'Limitación conocida'", async () => {
    const { ctx } = await construirCtx("prof-calidad");
    const PanelIndicadores = crearPanelIndicadores(ctx);
    const { container } = render(<PanelIndicadores />);

    const filaDocumentacion = screen.getByText("Borradores del scribe / documentos").closest(".tarjeta");
    expect(filaDocumentacion).not.toBeNull();
    expect(filaDocumentacion!.textContent).not.toContain("Limitación conocida");

    // Solo deben existir dos insignias "Limitación conocida" en todo el panel
    // (priorizacion-derivacion y seguridad-medicacion), ninguna más.
    const avisos = Array.from(container.querySelectorAll(".insignia")).filter(
      (el) => el.textContent === "Limitación conocida"
    );
    expect(avisos).toHaveLength(2);
  });
});
