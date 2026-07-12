# TESTS.md — tests automatizados del troncal RSNA

Framework: **Vitest** (el proyecto ya usa Vite) + **@testing-library/react** +
`jsdom` para los tests de circuito completo que necesitan montar componentes
reales y simular clics/escritura de usuario.

**Regla seguida:** los tests ejercitan el código de producción tal cual está
escrito (los mismos componentes `crearPanelXxx(ctx)` que monta el registro de
extensiones), no reimplementaciones paralelas de la lógica. Así un test en
verde certifica que el circuito real (no una copia) cumple la regla de oro.

---

## Cómo ejecutar los tests

Desde la carpeta `rsna/` del repositorio:

```bash
npm install        # primera vez / tras cambios de dependencias
npm test            # ejecuta toda la suite una vez (vitest run)
npm run test:watch  # modo interactivo, re-ejecuta al guardar
npm run test:coverage  # ejecuta con cobertura (v8) y genera informe HTML en coverage/
```

No hace falta ningún servicio externo: el repositorio FHIR cae automáticamente
a su reserva en memoria (D-3) porque `indexedDB` no existe en `jsdom`/Node, así
que los tests son deterministas y no tocan disco ni red (salvo la carga en
memoria del catálogo CIE-10 empaquetado, que es un fichero local del propio
repo).

---

## Estructura de los tests

No existía ninguna convención previa de tests en el proyecto, así que se ha
optado por **co-localizar** cada test junto al código que prueba (coherente
con la organización actual: cada módulo del núcleo y cada extensión ya vive
en su propia carpeta autocontenida):

```
src/nucleo/almacen/repositorio.test.ts
src/nucleo/auth/auth.test.ts
src/nucleo/extensiones/registro.test.ts
src/extensiones/medico-familia/circuito.test.tsx
src/extensiones/enfermeria/circuito.test.tsx
src/extensiones/derivaciones-ap/circuito.test.tsx
src/extensiones/enfermeria-hospitalaria/circuito.test.tsx
src/extensiones/medicina-interna/circuito.test.tsx
```

Más la configuración: `vitest.config.ts` (separada de `vite.config.ts`, que
queda intacto para el build de producción) y `tests/setup.ts` (carga
`@testing-library/jest-dom`).

---

## Qué se cubre, por módulo

### Núcleo — `nucleo/almacen/repositorio.ts` (`repositorio.test.ts`, 12 tests)
- Alta y lectura por `tipo/id`; `leer()` de un recurso inexistente no lanza.
- `guardar()` hace *upsert* (no duplica), añade `meta.lastUpdated`.
- `buscar()` filtra por tipo, aplica el filtro adicional, y ordena por
  `lastUpdated` descendente.
- `contar()` por tipo.
- `suscribirse()` avisa a los oyentes en cada guardado **después** de
  `iniciar()`, y deja de avisar tras cancelar la suscripción.
- Los guardados ocurridos **antes** de `iniciar()` no disparan aviso (evita
  redibujos prematuros del shell).
- `vaciar()` (botón de reinicio de demo, D-22) borra todo.
- Integridad: un recurso complejo (con `coding`, `valueQuantity`) se lee
  exactamente igual a como se guardó.

**No cubierto:** la rama de persistencia real en `IndexedDB` (el `try/catch`
de `bd.transaction(...).put(...)` y la carga desde `abrirBD()` con IndexedDB
disponible) — en jsdom/Node `indexedDB` es `undefined`, así que solo se
ejercita la reserva en memoria. Es la mitad del repositorio que un navegador
real sí usaría.

### Núcleo — `nucleo/extensiones/registro.ts` (`registro.test.ts`, 7 tests)
- `manifiestosDisponibles()` descubre los manifiestos reales (5 extensiones) vía
  `import.meta.glob`.
- **Solo se montan las extensiones cuyo rol coincide con la sesión**: probado
  para `medico-familia` y `enfermeria` (cada una monta únicamente sus propios
  paneles).
- Un rol sin extensión (`paciente`) no monta nada y no falla.
- Se registra un `AuditEvent` de acción `E` por cada extensión cargada.
- **Fallo explícito, no silencioso**: se muta temporalmente
  `capacidadesNucleo` del manifiesto real de médico de familia para incluir
  una capacidad inventada; se comprueba que la extensión NO se monta, no
  aparecen sus paneles, y el motivo concreto queda en `resultado.errores`
  (se restaura el manifiesto original en `finally` para no contaminar otros
  tests).
- **Dos extensiones no se pisan entre sí**: se cargan `medico-familia` y
  `enfermeria` con contextos distintos y se comprueba que los ids de sus
  paneles son disjuntos (salvo los paneles compartidos del núcleo, `inicio` y
  `auditoria`, que son la misma pieza reutilizada a propósito).

**No cubierto:** el caso de dos extensiones reales que declaren el **mismo**
rol (hoy no ocurre en el catálogo: cada extensión tiene un rol exclusivo), así
que el test de "no colisión" se apoya en roles distintos, no en dos
extensiones compitiendo por el mismo rol.

### Núcleo — `nucleo/auth/auth.ts` (`auth.test.ts`, 10 tests)
- Sin sesión antes de `entrar()`.
- Entrada válida crea sesión con el rol correcto del usuario demo.
- PIN incorrecto y `practitionerId` inexistente lanzan y **no** crean sesión.
- `salir()` limpia la sesión.
- La sesión expone exactamente el rol del usuario autenticado (no otro).
- `puede()` se basa en los `scopes` de la sesión activa (comprobado con
  permisos concedidos y denegados dentro del mismo rol).
- `puede()` es `false` sin sesión.
- `puede()` distingue entre roles (enfermería no ve `MedicationRequest`,
  medicina de familia sí).
- Cada usuario de demo tiene scopes no vacíos.

**No cubierto:** no hay generación/expiración de tokens ni límite de intentos
de PIN (la autenticación es simulada por diseño, D-4 — no hay nada de eso que
probar todavía).

### Auditoría (`nucleo/auditoria/auditoria.ts`)
No tiene fichero de test propio, pero queda **cubierta indirectamente y de
forma extensiva** por los cuatro tests de circuito de extensión (cada uno
comprueba explícitamente la forma del `AuditEvent`: `agent` con `who`/`name`
del rol correcto, `entity.what` apuntando al recurso correcto,
`purposeOfEvent`, y `recorded`) y por `registro.test.ts` (evento `E` al cargar
una extensión).

---

## Las extensiones — tests de circuito completo

Cada test monta el componente **real** que exporta `crearPanelXxx(ctx)` (el
mismo que usa `nucleo/extensiones/registro.ts` al cargar la extensión), con un
`ContextoExtension` construido con las piezas reales del núcleo
(`Repositorio`, `Autenticacion` con la sesión del rol correcto, `Auditoria`,
`BusDeEventos`, `pasarelaIA`), y usa `@testing-library/user-event` para hacer
clic/escribir como lo haría el profesional. Todos verifican explícitamente:

1. **Sin firma humana, la sugerencia de IA nunca queda en estado definitivo**
   (regla estructural del diseño: se comprueba el estado justo después de que
   la IA sugiere, antes de cualquier acción humana).
2. **Cada acción que toca al paciente deja un `AuditEvent` coherente**: quién
   (`agent[0].name`/`who.reference`, con el rol correcto), cuándo
   (`recorded`), qué recurso (`entity[0].what.reference`) y qué acción
   (`action` C/R/U/D/E + `purposeOfEvent`).

### 1 · Médico de familia — derivación (A-06-5) — `circuito.test.tsx`, 3 tests
Circuito: dato de entrada (formulario de derivación) → sugerencia IA
(`priorizarDerivacion`, con el "porqué" explicable) → el médico marca
criterios clínicos (edición humana, cambia la prioridad sugerida) → firma
(`intent` `proposal→order`, `status` `draft→active`) → dos motores de IA
encadenados en la firma (`redactarVolante` genera el volante enriquecido) →
dos `AuditEvent` (creación del borrador + firma).
También cubre: descartar un borrador nunca lo deja firmado; re-priorización en
lista de espera exige motivo obligatorio y queda auditada.

**No cubierto de esta extensión:** el scribe (`PanelConsulta`, ver más abajo,
huecos transversales), briefing preconsulta, CDSS de interacciones
medicamentosas, programación de visitas, documentos/justificantes, gestión.

### 2 · Enfermería AP — alerta RPM (A-03-4) — `circuito.test.tsx`, 3 tests
Circuito: dato de entrada (Observation de peso recibida por un canal
etiquetado) → sugerencia IA (`evaluarObservacion`, regla de ganancia de peso
en IC) → `Task`/`DetectedIssue` nacen como **propuesta** (`intent: proposal`,
sin `decision-humana`) → enfermería valida y decide la intervención → firma
(`decision-humana: aceptada`, `Task` completada, cita programada, aviso al
paciente) → `AuditEvent` en generación y en validación.
También cubre: descartar una alerta también exige decisión explícita y queda
auditado; una entrada dentro de rango no genera ninguna alerta.

**No cubierto de esta extensión:** la cartera de crónicos (tabla de solo
lectura), la comunicación de resultados normales a crónicos estables
(`NormalesCronicos`, incluido el bloqueo por falta de consentimiento), el
panel de tareas compartido (`PanelTareas.tsx`).

### 3 · AP-13 Tramitación de derivaciones — `circuito.test.tsx`, 2 tests
Aquí el "dato de entrada" es la derivación **ya firmada por el médico**
(sembrada directamente, ya que ese primer tramo lo cubre el test de la
extensión 1); lo propio de AP-13 es: sugerencia IA (`revisarCalidadVolante`,
determinista y explicable) → administración avanza fases una a una (acción
humana autorizada, nunca automática) → cierre del ciclo con
`PanelRetorno.tsx` (registro del informe del especialista, "firma" de
administración que completa la derivación y avisa al médico vía `Task`) →
`AuditEvent` en cada avance de fase y en el cierre.
Segundo test, regla estructural: un volante con calidad insuficiente (falta la
prioridad firmada) **nunca avanza solo** — exige que administración lo
devuelva explícitamente al médico antes de poder completarse, y queda
auditado.

**No cubierto de esta extensión:** el caso "no presentado" (`noPresentado()`
en `PanelTramitacion.tsx`), la sección de derivaciones ya cerradas en
`PanelRetorno.tsx`.

### 4 · Enfermería hospitalaria — NEWS2 (H-3/B-03-2) — `circuito.test.tsx`, 3 tests
Circuito: dato de entrada (constantes registradas en la cama) → sugerencia IA
(`calcularNEWS2`, puntuación agregada) → nace como propuesta (`Task`
`intent: proposal`, `DetectedIssue` `preliminary`, sin `decision-humana`) → la
cama refleja visualmente la banda (`.cama.news-alta`) → enfermería valida y
decide la intervención → firma (`decision-humana: aceptada`, `Task`
completada) → `AuditEvent` en generación y en validación.
También cubre: constantes en banda baja no generan alerta; descartar una
alerta exige decisión explícita y queda auditada.

**No cubierto de esta extensión:** el panel de relevo de turno
(`PanelRelevo.tsx`, 0% cobertura — briefing de turno vía `Task`), el scribe de
notas de enfermería de planta (comparte componente con el hueco transversal
de abajo).

### 5 · Medicina interna — informe de alta y riesgo (H-5/B-05) — `circuito.test.tsx`, 4 tests
Un test de unidad de la escala nueva del núcleo y tres de circuito:
- **`estimarRiesgoIngreso` (B-05-3, índice LACE — G-20):** determinista y
  explicable; comprueba las tres bandas oficiales (bajo/moderado/alto) con
  puntuaciones exactas calculadas a mano, que cada componente L/A/C/E deja su
  "porqué", y que el componente E respeta el tope de 4 puntos del índice.
- **Circuito del alta (B-05-1):** episodio sembrado (ingreso urgente de 8 días,
  IC + ERC, 2 urgencias previas) → borrador IA `preliminary` con origen `ia`,
  estructura RD 1093/2010, diagnósticos CIE-10, medicación y riesgo LACE
  embebido → edición humana (`decision-humana: editada`, D-16) → firma →
  `final` + `Encounter → finished` con `period.end` (cama liberada) + `Task`
  "informe-alta" a medicina de familia con prioridad `urgent` (riesgo alto) →
  `AuditEvent` en los cuatro pasos (generación, firma, cierre, aviso).
- **Regla de oro:** descartar el borrador no deja nada en la historia (ni
  documento `current`, ni `Task`, y el ingreso sigue abierto) y queda auditado.
- **Dashboard (B-05-2):** la pantalla única agrega problemas CIE-10,
  medicación y el riesgo con su porqué desplegable.

**No cubierto de esta extensión:** la selección de paciente en los paneles
(los tests corren con un único ingreso sembrado) y los estados de planta vacía.

---

## Huecos conocidos (para no dar falsa sensación de seguridad)

- **El Scribe compartido del núcleo (`nucleo/ui/Scribe.tsx`, ~0.7% cobertura)
  no tiene test de circuito propio.** Es la pieza más compleja del repo
  (consentimiento → Web Speech API → borrador SOAP → curador de códigos
  CIE-10 → firma → doble confirmación al descartar) y la usan dos extensiones
  (médico de familia A-06-1 y enfermería hospitalaria B-03-1). Probarla con
  RTL exige mockear `window.SpeechRecognition`/`webkitSpeechRecognition`
  (ausente en jsdom) y esperar la carga asíncrona del catálogo CIE-10
  (~4,7 MB). El test de la extensión 1 sí ejercita `proponerAccion` de forma
  indirecta a través del flujo de derivaciones, pero **no** el circuito
  completo del propio scribe (transcripción → nota → firma). Es el hueco más
  importante de esta ronda de tests.
- **`nucleo/almacen/semilla.ts` (0%)** no se prueba: son datos ficticios de
  demo, no lógica de negocio — bajo riesgo, pero si se reestructura puede
  romper otros paneles sin que ningún test lo note.
- **`nucleo/terminologia/cie10.ts` (~20%)**: solo se ejercita indirectamente
  (`sugerirDesdeTexto` a través de `estructurarNota`, en el test de la
  extensión 1 vía `proponerAccion`... en realidad ni eso, ver punto anterior).
  El motor de búsqueda/índice invertido (`buscarCIE10`, sinónimos,
  compatibilidad léxica) no tiene test propio.
- **`nucleo/ia/pasarela.ts`**: los motores usados por los circuitos
  (`priorizarDerivacion`, `evaluarObservacion`, `calcularNEWS2`,
  `revisarCalidadVolante`, `redactarVolante`, `estimarRiesgoIngreso`,
  `redactarInformeAlta`) están cubiertos por los tests de
  circuito, pero solo en los casos concretos que disparan esos circuitos.
  `evaluarMedicacion` (CDSS de interacciones y revisión +2 años) y
  `estructurarNota` (scribe) **no tienen ningún test**, ni de sus reglas
  individuales ni de sus casos límite.
- **Paneles de solo-lectura o trámites sin regla de "firma IA"** (briefing,
  historial, medicación, documentos/justificantes, gestión, cartera de
  crónicos, panel de relevo, panel de tareas) están fuera de alcance de esta
  ronda: el encargo pedía el circuito completo IA→firma→auditoría, y estos
  paneles no generan sugerencias de IA que requieran firma (son lectura o
  trámite humano directo).
- **`nucleo/ui/PanelInicio.tsx`, `PanelAuditoria.tsx`, `tema.ts`** (paneles de
  interfaz transversales) no tienen test: son agregadores de lectura sobre
  datos ya cubiertos por otros tests, y `tema.ts` es preferencia visual sin
  lógica clínica.
- **Persistencia real en IndexedDB** no se prueba (ver hueco del repositorio
  más arriba): todos los tests corren contra la reserva en memoria.
- **No hay tests end-to-end de un navegador real** (Playwright/Cypress): todo
  corre en `jsdom`, que no implementa `SpeechRecognition`, `IndexedDB` real,
  ni el comportamiento exacto de foco/scroll de un navegador. Los tests de
  circuito prueban la lógica y el DOM renderizado, no la experiencia visual
  real.

## Cobertura numérica (informe de Vitest/v8, `npm run test:coverage`)

Cifras de la ejecución de referencia previa a la Ext. 5 (40 tests, 7
ficheros); la suite actual es de **44 tests en 8 ficheros**, todos en verde —
regenerar la tabla con `npm run test:coverage` tras cada extensión nueva:

| Ámbito | % Statements |
|---|---|
| Global (todo `src/nucleo` + `src/extensiones`) | 35.78% |
| `nucleo/auth/auth.ts` | 100% |
| `nucleo/auditoria/auditoria.ts` | 100% |
| `nucleo/fhir/tipos.ts` + `utilidades.ts` | 96.66% |
| `nucleo/extensiones/registro.ts` | 92.85% |
| `extensiones/derivaciones-ap/` (conjunto) | 83.46% |
| `extensiones/enfermeria/` (conjunto) | 81.95% |
| `nucleo/ia/pasarela.ts` | 65.38% |
| `nucleo/almacen/repositorio.ts` | 69.31% |
| `extensiones/enfermeria-hospitalaria/` (conjunto) | 45.54% |
| `extensiones/medico-familia/` (conjunto) | 23.43% |
| `nucleo/terminologia/cie10.ts` | 20.49% |
| `nucleo/ui/` (conjunto, incl. Scribe.tsx) | 6.12% |
| `nucleo/almacen/semilla.ts` | 0% |

La cobertura global (~36%) es baja **a propósito de dónde mira**: el encargo
pedía el repositorio, el registro de extensiones, la autenticación y el
circuito completo de las 4 extensiones — no el 100% de la interfaz. Los
módulos pedidos explícitamente (`auth`, `repositorio`, `registro`,
`auditoria`, y los cuatro circuitos IA→firma) tienen cobertura alta a muy
alta; los paneles de solo-lectura/trámite y el Scribe son los huecos
conocidos de arriba, no una regresión.

---

## Cambios en código de producción

**Ninguno.** No hizo falta modificar ningún fichero de `src/` para hacerlo
testeable: todos los paneles ya se exportan como `crearPanelXxx(ctx)` con
inyección de dependencias vía `ContextoExtension` (fue una decisión de diseño
previa del propio proyecto, no de esta ronda de tests), así que los tests
construyen su propio `ctx` con instancias reales del núcleo y montan el
componente real sin ningún cambio en la lógica de producción.

Cambios fuera de `src/` (herramienta de tests, no lógica):
- `package.json`: scripts `test`/`test:watch`/`test:coverage` y
  `devDependencies` de Vitest/Testing Library/jsdom.
- `vitest.config.ts` (nuevo): configuración de Vitest, reutiliza el plugin de
  React de `vite.config.ts` (que queda intacto).
- `tests/setup.ts` (nuevo): carga `@testing-library/jest-dom`.

## Añadido en la Ext. 6 (especialista, H-6)

`src/extensiones/especialista/circuito.test.tsx` (3 tests, suite total 47/47):
- **Pasarela** `compilarDossierInterconsulta` (B-06-5/C-10): el dossier agrega
  lo registrado (CIE-10, medicación, constantes) y la prioridad sugerida es
  explicable (riesgo LACE alto → urgente con su porqué; sin señales → ordinaria).
- **Lista abierta de especialidades** (G-22): el texto libre se normaliza
  ("Cirugía Torácica" → "cirugia-toracica") y enruta igual que el catálogo.
- **Circuito completo de la interconsulta** (G-21, D-34) con dos sesiones
  reales: la cardióloga crea (dossier IA adjunto, prioridad firmada) →
  Task «pendiente» en la cola de traumatología → el traumatólogo firma la
  respuesta → «respondida» → la solicitante cierra → «cerrada» +
  `ServiceRequest completed` + hilo archivado como `DocumentReference final`
  en la HC del paciente + un `AuditEvent` por cada transición.
