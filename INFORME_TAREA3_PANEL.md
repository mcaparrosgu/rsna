# Informe · Tarea 3 — Panel visual del Ítem 5 (indicadores de supervisión)

**Rama:** `feature/panel-indicadores-item5` (desde `main`, sin fusionar — pendiente de tu revisión).
**Base:** D-38/G-27/D-39, ya integrados en `main` en esta misma sesión (ver `INFORME_SESION_CLAUDE_CODE.md` y `INFORME_PIEZAS_D38_G27_D39.md`).
**Diseño seguido:** `DISENO_ITEM5_PANEL_INDICADORES.md` completo.

## Qué se construyó

### 1. Núcleo de cálculo — [src/nucleo/indicadores/indicadores.ts](src/nucleo/indicadores/indicadores.ts)

Funciones puras sobre `AuditEvent[]`, sin dependencia de React ni del repositorio directamente (el panel les pasa `ctx.repo.buscar<AuditEvent>("AuditEvent")`), consistente con que el rol `calidad` no tiene scope sobre ningún otro recurso.

- [`UMBRAL_HONESTIDAD_ESTADISTICA = 5`](src/nucleo/indicadores/indicadores.ts:22) — constante única, tal como fija §1.1 del diseño.
- [`CifraAuditable`](src/nucleo/indicadores/indicadores.ts:30) — el contrato §2 exacto (numerador/denominador con `valor`+`auditEventIds`, invariante `valor === ids.length` garantizado por construcción en el único punto que las crea).
- [`estadoCifra()`](src/nucleo/indicadores/indicadores.ts:45) — distingue los tres estados: `sin-actividad` (caso A, §1.3), `sin-decision` (caso B), `con-datos`.
- [`calcularIndicador1()`](src/nucleo/indicadores/indicadores.ts:143) — tasa de decisión humana, por los 12 `purposeOfEvent` de §4.1 (lista en [línea 90](src/nucleo/indicadores/indicadores.ts:90)), con desglose aceptada/editada/rechazada.
- [`calcularIndicador2()`](src/nucleo/indicadores/indicadores.ts:192) — bloqueo por consentimiento (G-27): `outcome="4"` (bloqueadas) / `outcome∈{"0","4"}` (candidatas).
- [`calcularIndicador3()`](src/nucleo/indicadores/indicadores.ts:226) — descarte de alertas por tipo (RPM/NEWS2): `rechazada` / decididas (no sobre el total de propuestas, a diferencia del indicador 1 — §4.3).
- [`PROPOSITOS_EXCLUIDOS_INDICADOR_1`](src/nucleo/indicadores/indicadores.ts:107) — la tabla §4.4 tal cual, mostrada también en el panel para que la exclusión sea auditable.

### 2. Extensión `calidad` — [src/extensiones/calidad/](src/extensiones/calidad/)

- [`manifest.ts`](src/extensiones/calidad/manifest.ts) — `roles: ["calidad"]` únicamente; `capacidadesNucleo: ["repo"]` (panel de solo lectura, no necesita `auth`/`auditoria`/`eventos`/`ia`).
- [`index.tsx`](src/extensiones/calidad/index.tsx) — un único panel montado, `"indicadores"`.
- [`PanelIndicadores.tsx`](src/extensiones/calidad/PanelIndicadores.tsx) — el componente visual: selector de periodo (por defecto, último año), aviso del primer `AuditEvent` del sistema (§0), los tres indicadores, tabla de propósitos excluidos, y exportación JSON ([`exportarJSON`, línea 62](src/extensiones/calidad/PanelIndicadores.tsx:62)).

**Filtrado de campos (obligatorio, verificado con prueba manual en navegador y con test):** el único punto que pinta filas de `AuditEvent` es [`TablaEventos`, línea 202](src/extensiones/calidad/PanelIndicadores.tsx:202) — lee exclusivamente `id`, `recorded`, `action`, `purposeOfEvent`. Nunca toca `entity.description` ni `entity.what.display`. La regla está en el comentario de cabecera del fichero para que cualquier cambio futuro tenga que pasar por ahí a propósito.

### 3. Tests

- [`indicadores.test.ts`](src/nucleo/indicadores/indicadores.test.ts) — 17 tests: invariante `valor===ids.length`, cobertura exacta de los 12 propósitos, casos A y B, umbral n<5 (con y sin porcentaje), desglose siempre visible, filtrado de recursos acompañantes (interconsulta), periodo cerrado-abierto.
- [`PanelIndicadores.test.tsx`](src/extensiones/calidad/PanelIndicadores.test.tsx) — 8 tests: control de acceso por rol (solo `calidad` monta el panel; `medico-familia`/`enfermeria` no), filtrado de campos (un nombre de paciente en `entity.description` nunca aparece en el HTML renderizado, tampoco la referencia `Patient/id` como texto plano), honestidad estadística en el DOM real, botón de exportación.

**Build:** verde (`npm run build`). **Tests:** 100/100 en verde — confirmado con `npx vitest run --no-file-parallelism` (ver nota de fiabilidad abajo).

**Verificación manual en navegador:** entré como `calidad` (Ainara Muro / PIN 8888) — el panel es el único disponible para ese rol (sin "Inicio" ni "Auditoría" genérica, que sí muestran `entity.description`). Con el repositorio vacío de actividad reciente, todos los indicadores mostraron correctamente "Sin actividad de IA registrada". Firmé una derivación real como `medico-familia` y, al volver a `calidad`, el indicador 1 (`Prioridad de derivación sugerida`) pasó a `1 de 1 — muestra insuficiente para un porcentaje (regla: n < 5)` con el desglose `1 aceptada(s)`, y el detalle desplegable mostró exactamente los dos `AuditEvent.id` (creación y firma) con fecha/acción/propósito — ningún dato de paciente en pantalla.

## Decisiones técnicas propias (no especificadas en el diseño aprobado)

### 1. Filtrado de recursos "acompañantes" en el denominador del indicador 1

El diseño dice "denominador = eventos de creación de propuesta IA" sin más detalle. Al implementarlo encontré que varios propósitos comparten `AuditEvent` de recursos **acompañantes** creados en el mismo acto que la propuesta real pero que **nunca** llevan decisión:

- `interconsulta`: la `Task` de seguimiento y el `DocumentReference` de archivo al cerrar comparten `purposeOfEvent="interconsulta"` con el `ServiceRequest` (que sí lleva la decisión) — ver `PanelEspecialista.tsx` líneas 174 y 295-305.
- `alta-hospitalaria`: el `Task` de aviso a medicina de familia (`PanelAlta.tsx:138`) comparte propósito con el borrador de informe (que sí decide).
- `relevo-turno`: el `Task` de relevo creado por la propia enfermera (humano, no IA) comparte propósito con el borrador de briefing generado por IA.

Contar todas las creaciones ("C") sin distinguir habría inflado el denominador con recursos que **nunca** iban a decidirse, mostrando una tasa de decisión artificialmente baja (p. ej. 33% en vez de 100% en una interconsulta totalmente decidida).

**Solución aplicada** ([indicadores.ts:143-190](src/nucleo/indicadores/indicadores.ts:143)): para cada propósito y periodo, el tipo de recurso que "decide" se **deriva de los propios datos** (el `resourceType` de `entity.what` en los eventos que ya llevan `DECISION_HUMANA`), no de una tabla hardcodeada. El denominador cuenta solo creaciones sin `entity.what` o cuyo tipo esté en ese conjunto derivado. Es una regla dinámica pero perfectamente auditable en palabras (está documentada en el propio código y en el campo `regla` de cada `CifraAuditable`).

**Limitación conocida y aceptada, no oculta:** si en el periodo consultado un propósito **todavía no tiene ninguna decisión registrada**, no hay forma de distinguir un acompañante de una propuesta real solo con `AuditEvent` — en ese caso se cuentan todas las creaciones. Cubierto por un test explícito (`indicadores.test.ts`, "sin ninguna decisión todavía... cuenta TODAS las creaciones").

### 2. `seguridad-medicacion` no puede computar denominador hoy (limitación de instrumentación, no del panel)

Los avisos CDSS (`PanelConsulta.tsx`, `TarjetasCDSS`) se calculan **en vivo** (`ctx.ia.evaluarMedicacion`) y nunca se persisten como `AuditEvent` de creación — solo la **respuesta** del profesional se audita (acción `U`). Por tanto, para este propósito el indicador 1 mostrará siempre denominador 0 (caso A, "sin actividad"), aunque sí haya respuestas registradas como decisión en otros conteos si alguna vez decidiera aparecer. No lo he "arreglado" leyendo `DetectedIssue` directamente porque el rol `calidad` no tiene scope sobre ese recurso (D-39) — hacerlo rompería la garantía estructural que motiva todo el diseño. Es un gap real de instrumentación, no del panel; candidato a una pieza futura si se decide auditar la generación del aviso, no solo la respuesta.

### 3. Periodo por defecto

El diseño no fija un periodo por defecto (solo exige que sea "seleccionable" y que se muestre honestamente la fecha del primer evento, §0). Elegí **último año hasta mañana** para que la demo muestre toda la actividad sembrada sin que haya que adivinar el rango; el aviso del primer `AuditEvent` del sistema es independiente del selector y siempre visible.

### 4. Export JSON

El contrato (§2, regla 5) solo dice "descargable como JSON". Implementé un botón que genera `{ periodo, generadoEn, indicador1, indicador2, indicador3 }` completo (con las listas de ids) vía `Blob` + descarga nativa del navegador — sin librerías nuevas.

## Fuera de alcance, confirmado (requisito 6 de tu encargo)

- **G-23** (revisión hospitalaria de prioridad de derivación): diseñado, sin implementar, anotado en `GAPS.md` (fila G-23) y en `BACKLOG_EXTENSIONES.md` (fila AP-13). No lo toqué.
- **G-28** (datos identificables en `entity.description`): diseñado, sin implementar, anotado en `GAPS.md` (fila G-28). El panel lo **contiene** en la capa de interfaz (filtrado de campos, este informe §"Qué se construyó") tal como el propio diseño anticipa en §3.2 — no lo resuelve en la capa de datos, que sigue pendiente y fuera de esta tarea.
- **Exportación regulatoria formal** (art. 12, "exportación para auditoría externa"): la encontré anotada como pendiente en `supervision-normativas/SUPERVISION_NORMATIVA.md` §0 (marco común), no en `GAPS.md`/`BACKLOG_EXTENSIONES.md` — **te lo señalo porque no está exactamente donde tu mensaje decía que debía estar**; no he añadido una fila nueva a `GAPS.md` por mi cuenta. El botón de exportación JSON de este panel cubre una parte práctica (los datos agregados con sus ids son descargables), pero no es la "exportación regulatoria formal" (formato certificado, firma, etc.) que ese documento deja pendiente.
- **Alertas automáticas** (notificación proactiva cuando un indicador cruza un umbral): no encontré ninguna entrada específica con ese nombre en `GAPS.md`/`BACKLOG_EXTENSIONES.md`/`SUPERVISION_NORMATIVA.md`. Si te referías a algo concreto que ya estaba anotado en otro sitio, dímelo — no he añadido nada al respecto por mi cuenta, y el panel actual es puramente de consulta (sin push ni email).

## Nota de fiabilidad de la suite (no es una regresión)

Al correr la suite completa en paralelo (modo por defecto de Vitest), varios tests **que no toqué** (`derivaciones-ap`, `enfermeria-hospitalaria`, `especialista`, `medico-familia`, `medicina-interna`, `registro.test.ts`) dieron *timeout* de forma intermitente — mismo patrón de "timeouts puntuales por carga de la máquina" ya documentado en el commit de D-38. Lo confirmé de dos formas:
1. Cada test fallido, ejecutado en aislado, pasa en 1-4s (muy por debajo del límite de 5s).
2. La suite completa con `npx vitest run --no-file-parallelism` (sin contención entre archivos) da **100/100 en verde**, incluidos mis 25 tests nuevos (17 + 8).

## Archivo:línea de cada pieza (resumen)

| Pieza | Archivo:línea |
|---|---|
| Umbral n<5 | [indicadores.ts:22](src/nucleo/indicadores/indicadores.ts:22) |
| Contrato `CifraAuditable` | [indicadores.ts:30](src/nucleo/indicadores/indicadores.ts:30) |
| Estados A/B/con-datos | [indicadores.ts:45](src/nucleo/indicadores/indicadores.ts:45) |
| Indicador 1 (+ filtrado de acompañantes) | [indicadores.ts:143](src/nucleo/indicadores/indicadores.ts:143) |
| Indicador 2 | [indicadores.ts:192](src/nucleo/indicadores/indicadores.ts:192) |
| Indicador 3 | [indicadores.ts:226](src/nucleo/indicadores/indicadores.ts:226) |
| Manifiesto (rol calidad únicamente) | [manifest.ts:8](src/extensiones/calidad/manifest.ts) |
| Filtrado de campos (obligatorio) | [PanelIndicadores.tsx:202](src/extensiones/calidad/PanelIndicadores.tsx:202) |
| Exportación JSON | [PanelIndicadores.tsx:62](src/extensiones/calidad/PanelIndicadores.tsx:62) |
| Tests del núcleo (17) | [indicadores.test.ts](src/nucleo/indicadores/indicadores.test.ts) |
| Tests del panel (8) | [PanelIndicadores.test.tsx](src/extensiones/calidad/PanelIndicadores.test.tsx) |

## Commits de esta tarea (en orden, ninguno fusionado a `main`)

1. `f21df6f` — Núcleo de indicadores.
2. `e4f5188` — Extensión calidad (estructura del panel).
3. `78fffb4` — Tests del panel (acceso, filtrado, honestidad).

Rama `feature/panel-indicadores-item5`, esperando tu revisión antes de fusionar.
