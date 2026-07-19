# BACKLOG_EXTENSIONES.md — el resto del Mapa Maestro sobre el núcleo ya construido

Método del proyecto: **nada se descarta**. Todo rol del Mapa Maestro que no se ha construido en esta sesión queda aquí como extensión futura, con: qué necesitaría del **núcleo ya construido**, qué le **falta al núcleo** (capacidad nueva), complejidad estimada y dependencia con GAPS.md.

**Leyenda de capacidades del núcleo (ya existen):**
`REPO` repositorio FHIR · `AUTH` roles/scopes · `AUD` auditoría · `BUS` eventos · `IA` pasarela · `TASK` tareas entre roles · `COM+CONS` comunicaciones con consentimiento · `OBS-CANAL` observaciones multicanal · `SR+PRIO` derivaciones con priorización · `CITA` agenda · `DOC` documentos borrador→firma · `ISSUE` DetectedIssue · `FLAG` avisos persistentes.

**Capacidades NUEVAS del núcleo que este backlog descubre** (cada una es un hueco de núcleo, no de extensión):
- **N-1 Rol paciente + identidad** (bloqueado por la pregunta 1 de DECISIONES.md; § HUECOS del mapa).
- **N-2 Canales externos reales** (telefonía/SMS/WhatsApp/email) detrás de `COM+CONS`.
- **N-3 ML predictivo real** detrás de la pasarela `IA` (hoy determinista — GAPS G-3/G-4).
- **N-4 Imagen médica** (DICOM/visor; FHIR `ImagingStudy`).
- **N-5 IoT/dispositivos** (sensores de sala, RFID, IoMT de constantes).
- **N-6 Terminología completa** — ✅ **PARCIALMENTE CONSTRUIDA**: servicio de terminología del núcleo (`nucleo/terminologia/`) con el catálogo CIE-10 completo en español (39.877 códigos, fuente abierta MIT; G-11 cerrado). Pendiente: depositar los ficheros oficiales de **CIE-10-ES** (eCIEmaps) en el cargador agnóstico (D-28), y SNOMED CT / LOINC completos.
- **N-7 Accesibilidad estructural** (perfil persistente + salidas en lectura fácil/LSE/lector de pantalla; `FLAG` ya da la mitad).
- **N-8 Integración legacy** (pasarela HL7/FHIR contra eCAP/OMI-AP/HIS — el "80% del reto" según § NORMATIVA).

---

## PARTE I · Atención Primaria (roles no construidos)

| Rol (mapa) | Del núcleo ya construido | Núcleo nuevo | Complejidad | Depende de GAPS |
|---|---|---|---|---|
| AP-1 Limpieza/mantenimiento (A-01-1..3) | AUTH, TASK (ticketing), AUD | N-5 (IoT salas), predicción stock → N-3 | Media | G-9 (Task) |
| AP-2 Administración (A-02-1..) | CITA, TASK, COM+CONS, SR+PRIO (triaje de derivaciones entrantes) | N-2 (voz/chat citación 24/7), N-3 | Alta | G-3, G-9 |
| AP-4 TCAI (A-04-1..3) | OBS-CANAL, TASK, checklists como DOC | N-5 (IoMT constantes, QR muestras) | Media | G-4 |
| AP-5 Matrona (A-05-1..5) | OBS-CANAL (RPM gestantes), DOC (resumen parto), FLAG (VioGén como cribado estructurado), CITA | N-1 (lado gestante), N-3 (cribado DPP) | Media-Alta | G-4, G-8 |
| AP-7 Pediatría (A-07-1..5) | CITA (separación agendas), DOC, TASK, SR+PRIO (escalada CSMIJ) | N-1 (chatbot familias), N-6 (M-CHAT/SNAP como cuestionarios) | Media | G-3, G-5 |
| AP-8 Odontología (A-08-1..4) | SR+PRIO (lista dental), FLAG (anticoagulados: ya cubierto por CDSS G-6) | N-4 (radiología dental) | Alta (por N-4 + MDR) | G-3, G-6 |
| AP-9 Fisioterapia (A-09-1..4) | SR+PRIO (CDSS "fisio primero" = tarjeta G-5), DOC (plan visible) | N-1 (app ejercicios), visión por cámara (nueva, N-4-bis) | Media-Alta | G-5 |
| AP-10 Trabajo social (A-10-1..4) | TASK, DOC (borradores de trámites), ISSUE (cribado) | N-3 (predicción riesgo social — alto riesgo AI Act), interop. servicios sociales (N-8) | Alta | G-5, G-8 |
| AP-11 Psicología/REBEC (A-11-1..4) | SR+PRIO (lista REBEC con riesgo), cuestionarios PHQ-9/GAD-7 como OBS | N-1 (chatbot entre sesiones — máxima cautela normativa), N-3 | Alta | G-3, G-4 |
| AP-12 Farmacéutico AP (A-12-1..4) | CDSS G-6 ampliado, DOC (conciliación al alta), AUD (auditoría de prescripción) | N-6 (base de interacciones completa), N-5 (pillbox) | Media | G-6 |
| ~~AP-13 Proceso de derivación (A-13-1..4)~~ | ✅ **CONSTRUIDA (Ext. 3, `extensiones/derivaciones-ap/`)**: volante enriquecido al firmar (A-13-1), fases de tramitación con revisión de calidad y devolución al médico (A-13-2, GAPS G-17), retorno del informe con aviso al médico (A-13-4). A-13-3 (triaje NLP) parcial: cola por prioridad reutilizando G-3; el NLP real depende de N-3. ⚠ Hueco descubierto 17-jul-2026 (fase pre-backend, ver GAPS.md G-23): el circuito real tiene un segundo paso — el/la jefe/a de servicio del hospital revisa/reajusta la prioridad que asignó el médico de familia al llegar la derivación, confirmado de fuente directa, sin apoyo en el Mapa Maestro. G-23 ya tiene el diseño completo (modelo de datos, permisos, auditoría, pantalla); sin implementar todavía | Pendiente solo N-8 (la recepción del informe es manual — DECISIONES D-23) | — | G-3, G-17, G-23 |

## PARTE II · Hospital por rol

| Rol | Del núcleo | Núcleo nuevo | Complejidad | GAPS |
|---|---|---|---|---|
| H-1 Limpieza/mantenimiento (B-01) | TASK, BUS (aviso sala libre) | N-5 (IoT quirófanos), N-3 (rutas) | Media | G-9 |
| H-2 Admisión/citas (B-02) | CITA, COM+CONS (recordatorios), SR+PRIO (triaje NLP de volantes) | N-2, N-3 (no-show) | Media-Alta | G-3 |
| ~~H-3 Enfermería hospitalaria (B-03)~~ | ✅ **CONSTRUIDA (Ext. 4, `extensiones/enfermeria-hospitalaria/`)**: panel de camas con NEWS2 agregado en tiempo real y alertas validadas por enfermería (B-03-2, G-4 ampliado, G-18), briefing de turno como DOC borrador→firma + relevos vía TASK (B-03-4), notas con el scribe compartido del núcleo (B-03-1 = G-2, cero duplicación). Preparadas: B-03-3 y B-03-5 (dependen de N-5) | Pendiente N-5 (escáner medicación, stocks) y N-8 (monitores del HIS para NEWS2 continuo) | — | G-2, G-4, G-18 |
| H-4 Técnicos/Rx/Lab (B-04) | ISSUE (valores críticos con escalado vía TASK), SR+PRIO (worklist) | N-4 (imagen — MDR/CE), N-8 (LIS/RIS) | Alta | G-3, G-8 |
| ~~H-5 Internista (B-05)~~ | ✅ **CONSTRUIDA (Ext. 5, `extensiones/medicina-interna/`)**: informe de alta borrador→firma con estructura RD 1093/2010 (B-05-1, GAPS G-19, patrón DOC reutilizado — la firma cierra el ingreso, libera la cama y avisa a AP vía TASK, D-32), dashboard de paciente integrado (B-05-2 = briefing A-06-2 ampliado con IPS G-14 + NEWS2 G-4 + riesgo), y **B-05-3 activada**: riesgo de reingreso como función del NÚCLEO (`estimarRiesgoIngreso`, índice LACE — G-20, D-31), retirada del anclaje de la Ext. 2 sin duplicarla. Preparadas: B-05-4 (prescripción contextualizada) y C-10 | Pendiente N-3 (el ML real de 30-60 días sustituirá la escala LACE tras la pasarela) y N-8 | — | G-19, G-20 |
| ~~H-6 Especialistas (B-06)~~ | ✅ **CONSTRUIDA (Ext. 6, `extensiones/especialista/`)**: panel de **interconsultas** (B-06-5/C-10, patrón NHS e-RS A&G — G-21, D-34) con dossier IA + prioridad sugerida explicable, estados pendiente→respondida→cerrada (`Task.businessStatus`), plazos 24/48 h y archivo del hilo en la HC al cerrar — sustituye papel + llamada; **selector de especialidad con lista abierta** (G-22, D-35: rol único "especialista", especialidad en `PractitionerRole.code`); reutiliza SIN duplicar el dashboard (B-06-1 = B-05-2), el informe de alta DOC y el riesgo LACE, promocionados al núcleo (D-33). Preparadas: B-06-2, B-06-3 (N-3) y B-06-4 (checklist preop.) | Pendiente N-3 (predicción de duración) y N-8 | — | G-21, G-22 |
| H-7 Derivaciones entre especialidades (B-07) | SR+PRIO (misma pieza de la Ext. 1 con destinos internos), TASK, portal paciente → N-1 | N-3 (deterioro en espera) | Media | G-3, G-8 |

## PARTE III · Especialidades (D-1..D-13)

Patrón común: la mayoría reutiliza piezas ya construidas (SR+PRIO, OBS-CANAL, DOC, ISSUE) + una capacidad nueva específica. Complejidad dominada por **N-4 (imagen, marcado CE)** y **N-3 (ML)**.

| Grupo | Ejemplos | Del núcleo | Núcleo nuevo | Complejidad |
|---|---|---|---|---|
| Quirúrgicas (D-1, D-2, D-7) | agenda quirúrgica ML, protocolo cadera, RFID implantes, chatbot postop. | CITA, SR+PRIO, TASK, COM+CONS | N-3, N-5, N-1 | Alta |
| Crónicos (D-3, D-4, D-5, D-6) | MCG, ICC domiciliaria (**peso ya cubierto por G-4**), TeleEPOC, EII | OBS-CANAL, ISSUE, alertas Ext. 2 reutilizables | N-5 (sensores reales), N-3 | Media |
| Oncología (D-8) + comités (D-02-2) | preparación comité, PRO entre ciclos, validación quimio | DOC, OBS-CANAL, ISSUE, TASK | N-3, N-4, N-6 | Alta |
| Salud mental (D-9) | agregación historial, app alto riesgo, predicción reingreso | Briefing, TASK, COM+CONS | N-1, N-3 (alto riesgo AI Act) | Alta |
| UCI (D-10) | ocupación, alarmas, sepsis, ventilador | OBS-CANAL, ISSUE | N-3, N-5, N-8 (monitores) | Muy alta (tiempo real) |
| Imagen/patología (D-11, D-12, D-13) | triage worklist, 2ª lectura, hematoma 2 min | SR+PRIO (cola), ISSUE, AUD | **N-4 dominante** + MDR/CE (100-500 k€ según mapa) | Muy alta |

## PARTE IV · Agentes sistémicos (C-1..C-11)

Los orquestadores **no son extensiones de rol**: son servicios del núcleo con paneles por rol. Todos necesitan N-8 (datos del hospital en tiempo real) y casi todos N-3.

| Agente | Sobre lo ya construido | Complejidad | Nota |
|---|---|---|---|
| C-1 Orquestador de diagnóstico | SR+PRIO + BUS + TASK | Alta | Depende de N-8 |
| C-2/C-6 Predictor de alta y flujo/camas | REPO + N-3 | Muy alta | Evidencia ✅ Charité |
| C-3 HC unificada | Es la generalización del briefing G-1 | Alta | N-8 es el 80% |
| C-4 Optimizador global (gemelo digital) | Todo lo anterior | Muy alta | Última fase |
| C-5 Centinela radiológico | ISSUE + N-4 | Muy alta | MDR |
| C-7 Centinela del crónico | **Ya anclado en el manifiesto Ext. 2**; alertas G-4 + N-3 | Media-Alta | Camino natural desde A-03-4 |
| C-8 Asistente de consulta universal | **= A-06-2 ya construido**, generalizado a todas las consultas | Baja-Media | Reutilización directa |
| C-9 Guardián de seguridad del paciente | **= CDSS G-5/G-6 ya construido**, ampliado con N-6 | Media | Reutilización directa |
| C-10 Interconsulta virtual | Anclaje A-06-6 de la Ext. 1 + TASK + DOC | Media | El dossier automático = briefing |
| C-11 Coordinador paciente complejo | C-7 + C-9 + panel 5% alto riesgo | Alta | Compuesto |

## PARTE V · Perfiles de paciente (E-01..E-06) — bloqueados por N-1

Todos los perfiles (agudo, crónico, pluripatológico, oncológico, pediátrico, psiquiátrico) son **el rol `paciente` de la misma PWA** (ya previsto en AUTH) + COM+CONS + OBS-CANAL. Complejidad individual Baja-Media una vez exista N-1; el bloqueo real es la **pregunta 1 de DECISIONES.md (identidad)** y N-2 (canales). E-02-1 (chatbot educativo) ya está anclado en el manifiesto de la Ext. 2. La palanca E-★-5 del mapa obliga además a la **tercera vía SMS/voz/papel** (PV-11-3) — decisión de diseño pendiente.

## PARTE VI · Discapacidad (F-01..F-07) — transversal, no extensión

Se implementa como **capacidad N-7 del núcleo**: perfil de accesibilidad persistente (el recurso `Flag` ya existe; falta el catálogo de necesidades y que TODAS las salidas lo respeten) + generación de formatos accesibles (lectura fácil, compatibilidad con lector de pantalla, LSE bajo demanda vía integración tipo SVIsual). Complejidad Media-Alta, y con la advertencia del mapa: **testear con los propios colectivos o se crea una barrera nueva**. F-07-2 (scribe con salidas accesibles) = G-2 + N-7.

## PARTE VII · Huecos investigados (PV-7..PV-16)

| Perfil/rol | Sobre lo construido | Núcleo nuevo | Complejidad |
|---|---|---|---|
| PVII-1 Gestante | = AP-5 + N-1 (cartilla digital = DOC + REPO compartido) | N-1, N-3 (complicaciones) | Media |
| PVII-2 Paciente en IT | Portal de trazabilidad (patrón B-07-4) sobre TASK/SR | N-1; predicción duración = N-3 | Media |
| PVII-3 Cuidador | App familiar = COM+CONS con rol nuevo "cuidador" (AUTH lo permite) | N-1, N-5 (sensores domicilio) | Media |
| PVII-4 Paliativo | Scribe G-2 en domicilio (móvil ya soportado por la PWA) + TASK de equipo | N-8 (PADES) | Media · **filtro ético previo (lo dice el propio mapa)** |
| PVII-5 Rural/brecha digital | COM+CONS con canal SMS/voz | N-2 obligatorio; diseño de la tercera vía | Media |
| PVII-6 Farmacia hospitalaria | CDSS G-5/G-6 + AUD | N-6, N-3 | Media |
| PVII-7 Anestesiología | Checklist preop (DOC) + resumen preoperatorio (briefing) | N-1 (chatbot preanestésico), N-3 | Media-Alta |
| PVII-8 Urgencias | SR+PRIO adaptado a triaje + ISSUE | N-3 (predicción ingresos), N-8 | Alta |

> **Nota (18-jul-2026, GAPS G-26):** cuando se aborde PVII-8, incorporar el avance/reajuste de prioridad en lista de espera cuando el paciente acude a Urgencias o CAP por empeoramiento de la patología en espera (o relacionada). Depende de que exista primero un vínculo, aunque sea manual, entre el episodio de Urgencias/CAP y el `ServiceRequest` de la derivación original. Reutiliza candidatamente el mecanismo de G-23 (revisión de prioridad receptora, sin implementar todavía). Idea registrada, sin diseño todavía.
| PVII-9 Geriatría | CDSS geriátrico = G-5 con reglas propias | N-3 | Media |
| PVII-10 Formación MIR | Pacientes virtuales = IA conversacional (pasarela) | Hardware RV fuera de alcance de la PWA | Media (virtual) / fuera (RV) |

---

## Lectura estratégica del backlog

1. **Lo más barato ahora** es lo que reutiliza piezas ya construidas: ~~AP-13~~ (✅ construida como Ext. 3), C-8 y C-9 (generalizaciones directas), ~~H-3~~ (✅ construida como Ext. 4), ~~H-5~~ (✅ construida como Ext. 5, con ~~B-05-3~~ activada en el núcleo), C-7/E-02-1 (siguen anclados en el manifiesto de la Ext. 2). ~~H-6~~ (✅ construida como Ext. 6, reutilizando briefing, DOC y riesgo desde el núcleo).
2. **Los tres desbloqueadores** que más extensiones liberan son N-1 (identidad/rol paciente — toda la PARTE V y media PARTE VII), N-8 (integración legacy — todo el hospital) y N-3 (ML real — los predictores). Son inversiones de núcleo, no de extensión.
3. **Lo más caro/regulado** (N-4 imagen con marcado CE, UCI en tiempo real, salud mental predictiva) queda conscientemente al final, como ya apuntaba la § NORMATIVA del mapa.
