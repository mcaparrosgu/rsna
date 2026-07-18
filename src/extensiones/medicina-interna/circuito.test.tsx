/**
 * EXTENSIÓN 5 · Medicina interna (H-5, B-05) — test de circuito completo.
 *
 * dato de entrada (episodio: ingreso urgente, comorbilidades CIE-10, urgencias
 * previas) → sugerencia IA (estimarRiesgoIngreso B-05-3 + borrador de informe
 * de alta B-05-1 en `preliminary`) → revisión/edición humana → firma →
 * `final` + Encounter cerrado (cama libre) + Task a primaria + AuditEvent.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Repositorio } from "../../nucleo/almacen/repositorio";
import { Autenticacion, USUARIOS_DEMO } from "../../nucleo/auth/auth";
import { Auditoria } from "../../nucleo/auditoria/auditoria";
import { BusDeEventos } from "../../nucleo/eventos/bus";
import { pasarelaIA } from "../../nucleo/ia/pasarela";
import type { ContextoExtension } from "../../nucleo/extensiones/tipos";
import type { AuditEvent, Condition, DocumentReference, Encounter, Location, MedicationRequest, Patient, Task } from "../../nucleo/fhir/tipos";
import { CODIGOS_TAREA } from "../../nucleo/fhir/tipos";
import { EXT } from "../../nucleo/fhir/tipos";
import { leerExt, ponerExt } from "../../nucleo/fhir/utilidades";
import { crearPanelAlta } from "../../nucleo/ui/hospital/PanelAlta";
import { crearPanelPacientes } from "../../nucleo/ui/hospital/PanelPacientes";

async function construirCtx(): Promise<ContextoExtension> {
  const repo = new Repositorio();
  await repo.iniciar();
  const auth = new Autenticacion();
  const medico = USUARIOS_DEMO.find((u) => u.rol === "medicina-interna")!;
  const sesion = auth.entrar(medico.practitionerId, medico.pin);
  const auditoria = new Auditoria(repo, auth);
  const eventos = new BusDeEventos();
  return { repo, auth, sesion, auditoria, eventos, ia: pasarelaIA };
}

function haceDias(d: number): string {
  return new Date(Date.now() - d * 24 * 3600 * 1000).toISOString();
}

/** Episodio de prueba: pluripatológico, ingreso urgente de 8 días, 2 urgencias previas. */
function sembrarEpisodio(repo: Repositorio) {
  const paciente: Patient = { resourceType: "Patient", id: "pac-mi", name: [{ text: "Ingresado Pluripatológico" }], birthDate: "1948-05-01" };
  repo.guardar(paciente);
  repo.guardar<Location>({ resourceType: "Location", id: "planta-mi", status: "active", name: "Planta MI", physicalType: { text: "wa" } });
  repo.guardar<Location>({ resourceType: "Location", id: "cama-mi1", status: "active", name: "Cama MI1", physicalType: { text: "bd" }, partOf: { reference: "Location/planta-mi" } });
  repo.guardar<Condition>({
    resourceType: "Condition", id: "cond-mi-1", subject: { reference: "Patient/pac-mi" },
    clinicalStatus: { text: "active" },
    code: { coding: [{ system: "http://hl7.org/fhir/sid/icd-10", code: "I50.9" }], text: "Insuficiencia cardíaca" },
  });
  repo.guardar<Condition>({
    resourceType: "Condition", id: "cond-mi-2", subject: { reference: "Patient/pac-mi" },
    clinicalStatus: { text: "active" },
    code: { coding: [{ system: "http://hl7.org/fhir/sid/icd-10", code: "N18.4" }], text: "Enfermedad renal crónica" },
  });
  repo.guardar<MedicationRequest>({
    resourceType: "MedicationRequest", id: "med-mi-1", status: "active",
    medicationCodeableConcept: { text: "Furosemida 40 mg/24 h" },
    subject: { reference: "Patient/pac-mi" }, authoredOn: haceDias(8),
  });
  for (let u = 0; u < 2; u++) {
    repo.guardar<Encounter>({
      resourceType: "Encounter", id: `urg-mi-${u}`, status: "finished",
      class: { code: "EMER", display: "Urgencias" },
      subject: { reference: "Patient/pac-mi" },
      period: { start: haceDias(30 + u * 40), end: haceDias(30 + u * 40) },
    });
  }
  const ingreso: Encounter = {
    resourceType: "Encounter", id: "ing-mi", status: "in-progress",
    class: { code: "IMP", display: "Hospitalización" },
    subject: { reference: "Patient/pac-mi", display: "Ingresado Pluripatológico" },
    period: { start: haceDias(8) },
    reasonCode: [{ text: "Descompensación de insuficiencia cardíaca" }],
    location: [{ location: { reference: "Location/cama-mi1", display: "Cama MI1" } }],
  };
  ponerExt(ingreso, EXT.TIPO_INGRESO, "urgente");
  repo.guardar(ingreso);
  return { paciente, ingreso };
}

describe("Núcleo — estimarRiesgoIngreso (B-05-3, índice LACE, G-20)", () => {
  it("es determinista, explicable y respeta las bandas publicadas del índice", () => {
    // Alto: estancia 8 d (L=5) + urgente (A=3) + IC+ERC (Charlson 3 → C=3) + 2 urgencias (E=2) = 13.
    const alto = pasarelaIA.estimarRiesgoIngreso({ diasEstancia: 8, ingresoUrgente: true, codigosCIEActivos: ["I50.9", "N18.4"], visitasUrgencias6m: 2 });
    expect(alto.puntos).toBe(13);
    expect(alto.banda).toBe("alto");
    expect(alto.porque.length).toBeGreaterThanOrEqual(4); // cada componente lleva su porqué
    expect(alto.fuente).toContain("LACE");

    // Bajo: ingreso programado corto sin comorbilidad ni urgencias previas.
    const bajo = pasarelaIA.estimarRiesgoIngreso({ diasEstancia: 2, ingresoUrgente: false, codigosCIEActivos: [], visitasUrgencias6m: 0 });
    expect(bajo.puntos).toBe(2);
    expect(bajo.banda).toBe("bajo");

    // Moderado: 5-9 puntos.
    const moderado = pasarelaIA.estimarRiesgoIngreso({ diasEstancia: 3, ingresoUrgente: true, codigosCIEActivos: ["E11.9"], visitasUrgencias6m: 0 });
    expect(moderado.puntos).toBe(7);
    expect(moderado.banda).toBe("moderado");

    // El componente E está acotado a 4 (banda oficial del índice).
    const tope = pasarelaIA.estimarRiesgoIngreso({ diasEstancia: 0, ingresoUrgente: false, codigosCIEActivos: [], visitasUrgencias6m: 9 });
    expect(tope.puntos).toBe(4);
  });
});

describe("Extensión Medicina interna — circuito completo (informe de alta, B-05-1)", () => {
  let ctx: ContextoExtension;

  beforeEach(async () => {
    ctx = await construirCtx();
    sembrarEpisodio(ctx.repo);
  });

  it("borrador IA (preliminary, RD 1093/2010 + riesgo LACE) → edición → firma → final + ingreso cerrado + Task a primaria + AuditEvent", async () => {
    const usuario = userEvent.setup();
    const PanelAlta = crearPanelAlta(ctx);
    render(<PanelAlta />);

    // 1) SUGERENCIA IA: el borrador nace en preliminary con origen 'ia' y estructura de alta.
    await usuario.click(screen.getByRole("button", { name: "Generar borrador de informe de alta" }));
    const borrador = ctx.repo.buscar<DocumentReference>("DocumentReference", (d) => d.type?.text === "Informe de alta")[0];
    expect(borrador).toBeDefined();
    expect(borrador.docStatus).toBe("preliminary");
    expect(leerExt(borrador, EXT.ORIGEN)).toBe("ia");
    const texto = decodeURIComponent(escape(atob(borrador.content[0].attachment.data!)));
    expect(texto).toContain("RD 1093/2010");
    expect(texto).toContain("Insuficiencia cardíaca (I50.9)"); // diagnósticos CIE-10 del episodio
    expect(texto).toContain("Furosemida"); // tratamiento al alta
    expect(texto).toMatch(/índice LACE.*13 puntos.*ALTO/); // B-05-3 embebido y explicable

    // 2) REVISIÓN HUMANA: editar el borrador cuenta como decisión 'editada' (D-16).
    const area = document.querySelector("textarea") as HTMLTextAreaElement;
    await usuario.type(area, "\nRecomendación añadida por el internista.");

    // 3) FIRMA: cierra el circuito completo del alta.
    await usuario.click(screen.getByRole("button", { name: /Firmar alta/ }));

    const firmado = ctx.repo.leer<DocumentReference>("DocumentReference", borrador.id)!;
    expect(firmado.docStatus).toBe("final");
    expect(leerExt(firmado, EXT.DECISION_HUMANA)).toBe("editada");
    expect(firmado.author?.[0]?.display).toContain("Molins");

    // El ingreso queda cerrado: la cama se libera en toda la planta (mismo Encounter).
    const ingreso = ctx.repo.leer<Encounter>("Encounter", "ing-mi")!;
    expect(ingreso.status).toBe("finished");
    expect(ingreso.period?.end).toBeTruthy();

    // Aviso trazable a primaria (Task G-9), urgente porque el riesgo era ALTO.
    const aviso = ctx.repo.buscar<Task>("Task", (t) => t.code?.text === CODIGOS_TAREA.INFORME_ALTA)[0];
    expect(aviso).toBeDefined();
    expect(aviso.owner?.display).toBe("medico-familia");
    expect(aviso.priority).toBe("urgent");
    expect(aviso.focus?.reference).toBe(`DocumentReference/${borrador.id}`);

    // 4) AuditEvent coherente en cada paso (generación, firma, cierre, aviso).
    const auditorias = ctx.repo.buscar<AuditEvent>("AuditEvent");
    expect(auditorias.find((a) => a.entity?.[0]?.description?.includes("Borrador de informe de alta generado"))).toBeDefined();
    const firmaAud = auditorias.find((a) => a.entity?.[0]?.description?.includes("Informe de alta firmado"));
    expect(firmaAud).toBeDefined();
    expect(firmaAud!.entity?.[0]?.description).toContain("EDITADO");
    expect(auditorias.find((a) => a.entity?.[0]?.description?.includes("cama liberada"))).toBeDefined();
    expect(auditorias.find((a) => a.entity?.[0]?.description?.includes("enrutado a medicina de familia"))).toBeDefined();
  });

  it("regla de oro: descartar el borrador no deja nada en la historia y queda auditado", async () => {
    const usuario = userEvent.setup();
    const PanelAlta = crearPanelAlta(ctx);
    render(<PanelAlta />);

    await usuario.click(screen.getByRole("button", { name: "Generar borrador de informe de alta" }));
    await usuario.click(screen.getByRole("button", { name: "Descartar" }));

    expect(ctx.repo.buscar<DocumentReference>("DocumentReference", (d) => d.type?.text === "Informe de alta" && d.status === "current")).toHaveLength(0);
    expect(ctx.repo.leer<Encounter>("Encounter", "ing-mi")!.status).toBe("in-progress"); // el ingreso sigue abierto
    expect(ctx.repo.buscar<Task>("Task", (t) => t.code?.text === CODIGOS_TAREA.INFORME_ALTA)).toHaveLength(0);
    expect(ctx.repo.buscar<AuditEvent>("AuditEvent").find((a) => a.entity?.[0]?.description?.includes("descartado"))).toBeDefined();
  });

  it("dashboard B-05-2: agrega problemas, medicación y riesgo con su porqué en una sola pantalla", async () => {
    const PanelPacientes = crearPanelPacientes(ctx);
    render(<PanelPacientes />);

    expect(screen.getByText(/Riesgo de reingreso ALTO · LACE 13/)).toBeInTheDocument();
    expect(screen.getByText(/Insuficiencia cardíaca \(I50\.9\)/)).toBeInTheDocument();
    expect(screen.getByText(/Furosemida 40 mg\/24 h/)).toBeInTheDocument();
    expect(screen.getByText(/¿Por qué este riesgo\?/)).toBeInTheDocument(); // explicabilidad siempre visible
  });
});
