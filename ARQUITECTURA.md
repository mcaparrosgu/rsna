# ARQUITECTURA — Troncal de RSNA

**Fuentes:** Mapa Maestro RSNA (única fuente de oportunidades) + *Extensiones IA CAP* (diseño funcional fusionado) + § NORMATIVA del mapa.
**Regla de oro heredada del diseño funcional:** la IA nunca decide ni ejecuta sola. Genera borradores, sugerencias o priorizaciones que el profesional revisa, corrige y **firma**. El troncal está construido para que esa regla sea *estructural*, no una buena intención: ninguna acción clínica pasa a estado definitivo sin una firma de un usuario humano con rol autorizado, y todo queda auditado.

---

## 0. Idea general en una frase

RSNA es **un núcleo pequeño** (datos FHIR + autenticación por rol + carga de extensiones + auditoría) sobre el que se enchufan **extensiones por rol de usuario** (médico de familia, enfermería, y en el futuro los ~40 roles del Mapa Maestro). Al iniciar sesión con un rol, el programa carga **solo** las extensiones de ese rol.

```
┌─────────────────────────────────────────────────────┐
│                    EXTENSIONES                      │
│  ┌──────────────┐ ┌────────────┐ ┌───────────────┐  │
│  │ Médico de    │ │ Enfermería │ │ (futuras:     │  │
│  │ familia      │ │ (RPM       │ │ admisión,     │  │
│  │ A-06-1/2/3/5 │ │ A-03-4)    │ │ matrona...)   │  │
│  └──────┬───────┘ └─────┬──────┘ └───────┬───────┘  │
├─────────┴───────────────┴────────────────┴──────────┤
│                      NÚCLEO                          │
│  Modelo de datos FHIR · Repositorio · Autenticación  │
│  por rol · Registro de extensiones · Bus de eventos  │
│  · Auditoría (AuditEvent) · Componentes de interfaz  │
└──────────────────────────────────────────────────────┘
```

---

## 1. Modelo de datos núcleo (compatible con HL7 FHIR)

### Por qué FHIR
La § NORMATIVA del Mapa Maestro lo fija: *"no hay HCE única entre 17+ CCAA → diseñar con HL7 FHIR desde el origen; el 80% del reto técnico es integrar con el legacy"*. FHIR (Fast Healthcare Interoperability Resources, versión R4) es el estándar abierto de HL7: define "recursos" (Patient, Observation…) como objetos JSON con campos estandarizados. Si RSNA habla FHIR desde el día 1, conectarlo mañana con eCAP, OMI-AP o Millennium es un problema de *traducción*, no de *rediseño*.

### Qué es "compatible" aquí
No implementamos todo FHIR R4 (son 145+ recursos). Implementamos un **subconjunto tipado en TypeScript** de los recursos que las dos extensiones piloto necesitan, respetando nombres de campos, cardinalidades básicas y vocabularios de FHIR, de modo que cualquier objeto que RSNA guarda **es un JSON FHIR válido en sus campos usados**. Ampliar = añadir recursos, nunca romper los existentes.

### Recursos del núcleo y para qué los usa cada extensión

| Recurso FHIR | Qué representa | Quién lo usa |
|---|---|---|
| `Patient` | El paciente | Todas |
| `Practitioner` + `PractitionerRole` | El profesional y su **rol** (la clave del sistema de extensiones y de la autenticación) | Núcleo (auth) |
| `Encounter` | La visita/consulta (presencial, teléfono, domicilio) | Ext. 1 (scribe, briefing), Ext. 2 (respuesta a alerta) |
| `Observation` | Un dato medido: peso, tensión, glucosa, FC, SpO₂… | Ext. 2 (RPM, las 3 vías de entrada), Ext. 1 (briefing) |
| `Condition` | Un problema/diagnóstico activo | Ext. 1 (briefing, CDSS) |
| `MedicationRequest` | Una prescripción | Ext. 1 (CDSS/interacciones, revisión +2 años) |
| `ServiceRequest` | La **derivación** (volante estructurado, con `priority`) | Ext. 1 (A-06-5) |
| `Appointment` | Una cita agendada | Ext. 1 (programación de visitas), Ext. 2 (respuesta a alerta) |
| `Task` | Una tarea trazable enrutada a otro rol; también la **alerta RPM pendiente de validar** | Ext. 1 (reenvío de peticiones), Ext. 2 (gestión de alertas) |
| `DocumentReference` | Un documento generado (borrador de nota, informe, justificante) con estado `preliminary` → `final` al firmar | Ext. 1 (scribe, informes) |
| `DetectedIssue` | Un problema detectado por la IA (interacción medicamentosa, valor fuera de rango) — **siempre sugerencia, nunca acción** | Ext. 1 (CDSS), Ext. 2 (alertas) |
| `Communication` | Una comunicación al paciente (resultado normal por llamada/email/WhatsApp) con registro de consentimiento y verificación de identidad | Ext. 1 (f.5), Ext. 2 (f.3) |
| `Consent` | Consentimiento del paciente (grabación de la consulta, canal de comunicación) | Núcleo — condición previa del scribe y de las comunicaciones |
| `Flag` | Aviso persistente en cabecera (alergias, accesibilidad — preparado para PARTE VI del mapa) | Núcleo/briefing |
| `AuditEvent` | **Cada acción relevante**: quién, cuándo, sobre qué, con qué resultado; incluye si la sugerencia de la IA fue aceptada, editada o rechazada | Núcleo (transversal, exigido por § NORMATIVA y AI Act art. 12) |

**Convención de estados que implementa la regla de oro:** todo lo que genera la IA nace en estado *borrador* (`draft` / `preliminary` / `requested`) con `extension.rsna-origen = "ia"`. Solo una acción de firma de un usuario autenticado lo pasa a `final`/`active`, y esa transición genera siempre un `AuditEvent`.

---

## 2. Sistema de extensiones/plugins por rol

### Concepto
Una **extensión** es una carpeta autocontenida con:

1. **`manifest.ts`** — su carné de identidad: `id`, `nombre`, `version`, `roles` (qué roles la cargan), `codigosMapa` (trazabilidad con el Mapa Maestro: p. ej. `["A-06-1","A-06-2","A-06-3","A-06-5"]`), `preparadas` (códigos de fase posterior: `["A-06-6"]`), y `capacidadesNucleo` (qué necesita del núcleo — apartado 4).
2. **`index.tsx`** — la función `registrar(ctx)` que recibe el **contexto del núcleo** y devuelve sus paneles de interfaz.

### Cómo se cargan solo las del rol activo
- El registro del núcleo (`nucleo/extensiones/registro.ts`) descubre todos los manifiestos con `import.meta.glob` (utilidad de Vite que convierte cada carpeta de extensión en un **módulo de carga diferida**: el navegador no descarga su código hasta que se pide).
- Tras la autenticación, el núcleo filtra los manifiestos cuyo `roles` incluye el rol del usuario y **solo entonces** importa dinámicamente su `index.tsx`. Un médico de familia jamás descarga el código de enfermería, y viceversa. Esto también reduce superficie de ataque y de error: menos código cargado = menos que auditar por sesión.
- Las extensiones **no se importan entre sí**. Si necesitan cooperar (p. ej. el médico enruta una tarea a enfermería), lo hacen a través de datos del núcleo (`Task`) y del bus de eventos — nunca por dependencia directa. Así, quitar o añadir una extensión nunca rompe otra.

### Contexto que el núcleo entrega a cada extensión (`ContextoExtension`)
- `repo` — repositorio de recursos FHIR (leer/guardar/buscar/suscribirse).
- `auth` — sesión actual: usuario, rol, permisos (`scopes` estilo SMART on FHIR).
- `auditoria` — `registrar(accion, recurso, detalle)`; las transiciones borrador→firmado la llaman obligatoriamente.
- `eventos` — bus publicar/suscribir (p. ej. `derivacion.creada`, `alerta.validada`).
- `ia` — pasarela única a los motores de IA (apartado 3.4): las extensiones **no llaman a modelos directamente**, piden al núcleo. Un solo punto de control = un solo punto de auditoría y de cumplimiento.

---

## 3. Una base de código para escritorio y móvil: **PWA (Vite + React + TypeScript)**

### Decisión: PWA. Por qué (y por qué no las alternativas)

| Criterio decisivo en sanidad pública | PWA | Electron + Capacitor | Flutter/React Native |
|---|---|---|---|
| Los PC de los CAP están **bloqueados por TIC**: instalar un .exe requiere un proceso administrativo largo; abrir una URL, no | ✅ solo navegador | ❌ instalación en cada equipo | ❌ instalación |
| **Una** base de código y **un** despliegue (actualizar = publicar; crítico para parches de seguridad y para una desarrolladora sola) | ✅ | ❌ 3 empaquetados (win/mac + iOS + Android) | ❌ tiendas de apps |
| El mapa exige del lado paciente/profesional móvil sin fricción (§ NORMATIVA: *"cualquier herramienta que añada un paso al flujo saturado fracasará"*) | ✅ instalable desde el navegador (manifest) | 🟡 | 🟡 |
| FHIR es JSON sobre HTTP → tecnología web nativa | ✅ | ✅ | 🟡 |
| Micrófono (scribe A-06-1), cámara, notificaciones | ✅ APIs web estándar (`MediaDevices`, `Notification`) | ✅ | ✅ |
| Datos que no salen del entorno seguro (§ NORMATIVA: *on-premise*) | ✅ se sirve desde el servidor del centro | ✅ | 🟡 |
| Peso y complejidad para un prototipo de una persona | ✅ mínimo | ❌ ~200 MB + 2 toolchains | ❌ otro lenguaje/toolchain |

**Riesgo asumido y mitigación:** si algún día hace falta una capacidad realmente nativa (p. ej. Bluetooth de glucómetros que no exponga Web Bluetooth), **Capacitor puede envolver esta misma PWA sin reescribirla** — es una capa de empaquetado, no otra base de código. Queda documentado como vía de escape, no como punto de partida.

### Escritorio vs. móvil en la práctica
- **Misma app, diseño adaptable**: el shell del núcleo tiene dos disposiciones (panel lateral en pantallas anchas, pestañas inferiores en estrechas). Cada extensión declara sus paneles y el shell los coloca.
- Coherente con el Mapa Maestro: el núcleo del médico es **escritorio** ("el peso está en la consulta = escritorio", AP-6) y el RPM de enfermería es **escritorio (panel de alertas) + móvil (lado paciente)** (AP-3). El lado paciente no se construye en esta sesión (ver DECISIONES.md, D-7), pero la misma PWA con un rol `paciente` es la vía natural.

### 3.4 Dónde vive "la IA" en esta arquitectura
El prototipo de esta sesión usa **motores locales deterministas** (reglas, plantillas, umbrales clínicos abiertos) detrás de la pasarela `ctx.ia`. Cuando llegue la fase de conectar modelos reales (LLM para el scribe, ML para priorización), **solo se cambia la implementación de la pasarela**, no las extensiones. Esto respeta § NORMATIVA (on-premise / federated learning: la pasarela es el único punto por donde podrían salir datos, así que es el único punto que hay que asegurar).

---

## 4. Qué necesita cada extensión del núcleo (contrato de capacidades)

Cada manifiesto declara `capacidadesNucleo`; el núcleo valida al cargar que puede dárselas (si no, la extensión no se monta y se registra el motivo — mejor un fallo explícito que uno silencioso).

### Extensión 1 · Médico de familia (A-06-1 + A-06-2 + A-06-3 + A-06-5; preparada A-06-6)

| Función (doc. *Extensiones IA CAP*) | Capacidades del núcleo que consume |
|---|---|
| Scribe / documentación por voz (A-06-1) | `audio.captura` (micrófono vía API web), `Consent` verificado antes de grabar, `ia.transcribir` + `ia.estructurarNota`, `DocumentReference` en `preliminary`, firma → `final` + `AuditEvent` |
| Briefing preconsulta (A-06-2) | `repo.buscar` sobre `Condition`, `MedicationRequest`, `Observation`, `Encounter`, `Flag`; agregador de "ficha de 5 puntos" |
| CDSS (A-06-3) | `ia.evaluarReglas` (formato de tarjetas CDS Hooks), `DetectedIssue`, seguridad de medicación sobre `MedicationRequest` |
| Derivaciones inteligentes (A-06-5, f.1) | `ServiceRequest` + `priority`, motor de priorización sugerida, firma del médico, estado visible, re-priorización **solo** con autorización → `AuditEvent` |
| Programación de visitas (f.2) | `Appointment` + agenda, editable después |
| Informes/trámites (f.3) | plantillas → `DocumentReference` con confirmación de datos dudosos |
| Reenvío a otros roles (f.4) | `Task` con destinatario por rol + bus de eventos |
| Comunicación de resultados normales (f.5) | `Communication` + verificación de identidad + `Consent` de canal |
| Transversales (HC unificada, interacciones, revisión +2 años) | briefing + `ia.evaluarReglas` + consulta de `MedicationRequest.authoredOn` |
| **Preparada** A-06-6 (teleconsulta) | punto de anclaje declarado en el manifiesto, sin código |

### Extensión 2 · Enfermería (A-03-4; preparadas B-05-3, C-7, E-02-1)

| Función | Capacidades del núcleo |
|---|---|
| Monitorización remota multicanal (f.1) | `Observation` con `device`/canal de origen (wearable / llamada-IA / manual), `repo.suscribirse` |
| Gestión de alertas (f.2) | `ia.evaluarUmbrales` (rangos por paciente), `DetectedIssue` → `Task` para validación humana, `Appointment`/`Encounter` al decidir intervención, aviso al paciente (`Communication`), todo con `AuditEvent` |
| Comunicación de resultados normales en crónicos (f.3) | mismo circuito `Communication` + `Consent` que Ext. 1 (capacidad **compartida del núcleo**, no duplicada) |
| **Preparadas** B-05-3, C-7, E-02-1 | anclajes declarados en el manifiesto |

---

## 5. Estructura del repositorio

```
rsna/
├── ARQUITECTURA.md · DECISIONES.md · GAPS.md · BACKLOG_EXTENSIONES.md
├── supervision-normativas/SUPERVISION_NORMATIVA.md
├── index.html · package.json · tsconfig.json · vite.config.ts
├── public/manifest.webmanifest · public/sw.js        ← lo que hace "instalable" la PWA
└── src/
    ├── main.tsx · App.tsx · estilos.css
    ├── nucleo/
    │   ├── fhir/tipos.ts · fhir/utilidades.ts        ← modelo de datos (apartado 1)
    │   ├── almacen/repositorio.ts · almacen/semilla.ts
    │   ├── auth/auth.ts                              ← roles y sesión (apartado 2)
    │   ├── auditoria/auditoria.ts
    │   ├── eventos/bus.ts
    │   ├── ia/pasarela.ts                            ← única puerta a motores de IA
    │   ├── extensiones/tipos.ts · extensiones/registro.ts
    │   └── ui/                                        ← shell + componentes compartidos
    └── extensiones/
        ├── medico-familia/  (manifest, scribe, briefing, cdss, derivaciones, agenda, informes, tareas, comunicaciones)
        └── enfermeria/      (manifest, rpm: entrada multicanal, panel, alertas)
```
