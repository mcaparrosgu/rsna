# Informe · Implementación de D-38, G-27, D-39 (núcleo de datos del Ítem 5)

> Alcance de este informe: **solo el núcleo de datos auditable.** Confirmo
> explícitamente al final que **NO se ha empezado a construir el panel
> visual del Ítem 5** — eso queda pendiente, a la espera de instrucción
> aparte, tal como se pidió.

Rama: `sesion-autonoma-19jul`. `main` sin tocar. Tres commits separados, uno
por pieza: `c887f01` (D-38), `cecb634` (G-27), `8a60816` (D-39).

---

## Pieza 1 — D-38: la decisión humana viaja también en el AuditEvent

**Qué toqué:**

- [src/nucleo/fhir/tipos.ts](src/nucleo/fhir/tipos.ts) — nuevo tipo exportado `DecisionHumana = "aceptada" | "editada" | "rechazada"`, junto a `EXT`.
- [src/nucleo/auditoria/auditoria.ts](src/nucleo/auditoria/auditoria.ts) — `registrar()` gana un 5º parámetro opcional `decisionHumana?: DecisionHumana`; si viene, se escribe `EXT.DECISION_HUMANA` sobre el propio `AuditEvent` (vía `ponerExt`, el mismo helper que ya usa todo el resto del código para recursos clínicos). `auditarCreacionMultiple()` acepta el mismo campo por-entrada.
- 14 puntos de llamada actualizados para propagar el valor exacto que ya escriben en el recurso clínico:
  - [PanelDerivaciones.tsx:220-225](src/extensiones/medico-familia/PanelDerivaciones.tsx:220) (derivación, línea 157 del recurso)
  - [PanelGestion.tsx:45](src/extensiones/medico-familia/PanelGestion.tsx:45) (cita confirmada)
  - [PanelRelevo.tsx:153](src/extensiones/enfermeria-hospitalaria/PanelRelevo.tsx:153) (briefing de turno)
  - [PanelConsulta.tsx:189](src/extensiones/medico-familia/PanelConsulta.tsx:189) (retirada de medicación CDSS)
  - [PanelAlta.tsx:111](src/nucleo/ui/hospital/PanelAlta.tsx:111) (informe de alta)
  - [PanelDocumentos.tsx:113,220,329](src/extensiones/medico-familia/PanelDocumentos.tsx:113) (informe HC, petición de prueba, justificante)
  - [PanelPlanta.tsx:259,268](src/extensiones/enfermeria-hospitalaria/PanelPlanta.tsx:259) (alerta NEWS2 descartada/validada)
  - [Scribe.tsx:155](src/nucleo/ui/Scribe.tsx:155) (nota SOAP)
  - [PanelRPM.tsx:167,202](src/extensiones/enfermeria/PanelRPM.tsx:167) (alerta RPM descartada/validada)
  - [PanelEspecialista.tsx:295-301](src/extensiones/especialista/PanelEspecialista.tsx:295) (interconsulta, vía `auditarCreacionMultiple`, solo en la entrada del ServiceRequest — el Task que la acompaña no lleva decisión)

**El punto 15 que quedó sin tocar, a propósito:** [PanelDerivaciones.tsx:194](src/extensiones/medico-familia/PanelDerivaciones.tsx:194) (`ponerExt(volante, EXT.DECISION_HUMANA, "aceptada")`, el volante enriquecido). No tiene ningún `AuditEvent` propio hoy — el volante viaja dentro del mismo evento de firma de la derivación (`entity.what` = ServiceRequest, no el volante). No había ningún evento existente al que atar el valor sin crear uno nuevo de la nada, y crear eventos nuevos no es lo que D-38 pedía (D-38 es "propagar a los eventos que ya existen"). Lo dejo señalado aquí en vez de en silencio.

**Decisión técnica:** ninguna reseñable más allá de lo normativo — es aditivo puro (parámetro opcional, mismo helper `ponerExt` que el resto del código).

**Confirmación explícita — sin efecto retroactivo:** no he tocado, migrado ni reescrito ningún `AuditEvent` existente. El cambio solo afecta a la construcción de eventos *nuevos* a partir de este commit; el propio texto de D-38 en DECISIONES.md lo exige así y el código no hace nada que lo contradiga (no hay ninguna migración de datos en este cambio, solo código de creación de eventos futuros).

**Test:** [src/nucleo/auditoria/auditoria.test.ts](src/nucleo/auditoria/auditoria.test.ts) (nuevo, 4 casos) — confirma que el `AuditEvent` lleva la decisión legible con `leerExt(evento, EXT.DECISION_HUMANA)` **sin leer el recurso clínico** (que es exactamente lo que el rol `calidad` de D-39 necesita), que el parámetro es opcional sin romper compatibilidad, que las tres decisiones se leen igual, y que `auditarCreacionMultiple` aplica la decisión solo al recurso que la lleva.

---

## Pieza 2 — G-27: auditar el bloqueo por consentimiento

**Qué toqué:**

- [src/nucleo/fhir/tipos.ts](src/nucleo/fhir/tipos.ts) — nueva extensión `EXT.CLAVE_BLOQUEO_COMUNICACION`.
- [src/nucleo/auditoria/auditoria.ts](src/nucleo/auditoria/auditoria.ts) — `registrar()` gana un 6º parámetro opcional `outcome` (por defecto `"0"`, no rompe ninguna llamada existente).
- [src/nucleo/ui/ComunicacionPaciente.tsx](src/nucleo/ui/ComunicacionPaciente.tsx) — nueva función `registrarBloqueosDeHoy()` + un `useEffect` en `ComunicacionesPaciente` que la invoca en cada recomposición de la lista de candidatos.

**Decisión técnica de idempotencia (la que pedías documentar, no dar por obvia):**

Cada evento de bloqueo lleva `EXT.CLAVE_BLOQUEO_COMUNICACION = candidato.id` (el campo que la propia interfaz `CandidatoComunicacion` ya documentaba como "clave de React y de log"). **Decidí NO codificar la fecha dentro de ese valor** — evita depender de un formato de fecha canónico que haya que construir igual al escribir y al leer (fácil fuente de bugs sutiles: zona horaria, formato). En su lugar, antes de registrar se consulta si YA existe un evento con esa clave cuyo `recorded` caiga en el **día natural de hoy** (`esMismoDiaNatural`, comparando `toDateString()`) — reutilicé deliberadamente el mismo criterio de "día natural" que D-19 ya usa en este repo para "el aviso CDSS reaparece al día siguiente" (`esHoy` en `PanelConsulta.tsx`), en vez de inventar un segundo criterio de "día" distinto en el mismo proyecto.

La comprobación se hace consultando el **repositorio** (la fuente de verdad), no la identidad del array de React. Esto es importante porque los llamantes reales (`PanelGestion.tsx`, `PanelRPM.tsx`) recomponen la lista de `candidatos` con `.map`/`.flatMap` en cada render — es decir, un array *nuevo* cada vez. Si la idempotencia dependiera de la identidad del array (p. ej. un `useRef` con los ids ya vistos), un simple cambio de referencia sin cambio de contenido podría, según cómo se implemente, o bien no detectar nada nuevo, o bien duplicar. Anclarla al repositorio hace que la garantía sea correcta pase lo que pase con la memoria del componente entre renders — y es coherente con el resto de la arquitectura (el repositorio ya es "la única fuente de verdad", D-3).

`outcome: "4"` (fallo menor, no éxito): la guarda actuó correctamente — no es un fallo del sistema — pero la comunicación en sí no llegó a producirse. Con el mismo `purposeOfEvent` que la comunicación sí enviada (`comunicacion-resultados-normales`), tal como fija G-27: enviadas y bloqueadas se distinguen por `outcome`, sin inventar un propósito nuevo.

El efecto se dispara en un `useEffect` (no durante el render): escribir en el repositorio es un efecto secundario y React exige que ocurra después de pintar. Esto puede provocar una segunda pasada de render (el `guardar()` notifica a los `useCambiosRepositorio` de los paneles padre, que vuelven a renderizar) — es el mismo patrón de cascada que ya usa el resto de la aplicación cada vez que cualquier acción de usuario llama a `ctx.repo.guardar()`, no algo nuevo introducido aquí; la propia comprobación de idempotencia evita que esa segunda pasada duplique el evento.

**Test:** [src/nucleo/ui/ComunicacionPaciente.test.tsx](src/nucleo/ui/ComunicacionPaciente.test.tsx) (3 casos nuevos, describe `G-27`):
- (a) primer bloqueo del día → un evento con `outcome !== "0"`.
- (b) tres renders seguidos el mismo día, cada uno con una lista **nueva** de candidatos (igual que los llamantes reales) → sigue habiendo solo un evento.
- (c) se retrocede manualmente el `recorded` del evento existente a "ayer" y se vuelve a renderizar → aparece un **segundo** evento con `recorded` de hoy (el bloqueo persiste y sigue siendo medible).

Los 4 tests que ya existían en ese archivo (creados en la sesión del Item 6/D-36) siguen en verde sin ninguna modificación.

---

## Pieza 3 — D-39: rol `calidad` con scope mínimo

**Qué toqué:**

- [src/nucleo/fhir/tipos.ts](src/nucleo/fhir/tipos.ts) — `RolRSNA` gana el valor `"calidad"`.
- [src/nucleo/auth/auth.ts](src/nucleo/auth/auth.ts) — `SCOPES_POR_ROL.calidad = ["user/AuditEvent.r"]` (exactamente eso, nada más); `ETIQUETA_ROL.calidad = "Calidad / Dirección"`; usuario demo nuevo `prof-calidad` / Ainara Muro / PIN `8888`.

**Por qué añadí un usuario demo (no lo pedías explícitamente, pero era necesario):** para poder demostrar la restricción con un test que "lo intente y falle" a través del sistema de permisos **real** (`Autenticacion.entrar()` → `auth.puede()`), hacía falta una sesión real con rol `calidad`, y `Autenticacion` no expone ninguna forma de inyectar una sesión sin pasar por `USUARIOS_DEMO`. Añadir el usuario demo es la única forma de probarlo por la puerta pública, en vez de simular el estado interno.

**Test (demuestra, no afirma):** [src/nucleo/auth/auth.test.ts](src/nucleo/auth/auth.test.ts), bloque `D-39` (4 casos):
- El scope es exactamente `["user/AuditEvent.r"]`.
- **Control positivo:** `auth.puede("AuditEvent", "r")` es `true` (para probar que el scope funciona, no que todo está roto).
- **La prueba pedida:** `auth.puede(...)` se **intenta** sobre `Patient`, `ServiceRequest`, `Task`, `DocumentReference`, `Observation`, `Condition` y `Encounter` con una sesión `calidad` real, y los siete fallan (`false`).
- Tampoco puede escribir su propio recurso: `AuditEvent` con `"c"`, `"u"`, `"d"` también fallan (el scope es solo `.r`).

**Lo que NO hice, a propósito:** no toqué el filtrado de campos identificables (qué campos concretos del `AuditEvent` puede *ver* en pantalla un usuario `calidad` — eso es parte de la construcción visual del panel, tarea posterior). Dejé una nota obligatoria en [NOTAS_SESION_AUTONOMA.md](NOTAS_SESION_AUTONOMA.md) recordando que el scope protege el **tipo** de recurso, no el **campo** `entity.description` dentro de él (que hoy sigue llevando nombres de pacientes en texto libre — G-28, sin resolver) — cuando se construya el panel, filtrar esos campos es obligatorio, no opcional, tal como el propio texto de D-39 en DECISIONES.md ya lo señala.

---

## Estado real (verificado, no asumido)

```
npx vitest run   → Test Files 12 passed (12) · Tests 75 passed (75)
npm run build    → ✓ built in ~2s
```

75 = 68 (final de la sesión anterior) + 4 (auditoria.test.ts, D-38) + 3 (ComunicacionPaciente.test.tsx, G-27) + 4 (auth.test.ts, D-39). `main` no se ha tocado en ningún momento.

Nota de proceso: durante una de las repeticiones de la suite completa, un test aislado (el de circuito de especialista ya arreglado en la Tarea 1) dio timeout una vez por una carga puntual de la máquina en ese momento (confirmado: en ejecución aislada tardó 440ms, igual que después del fix de la Tarea 1); repetido dos veces más con la máquina descargada, quedó estable en verde. No guarda relación con los cambios de esta tarea.

## Confirmación explícita pedida

**No he empezado a construir el panel visual del Ítem 5.** Lo que existe tras esta tarea es exclusivamente el núcleo de datos: el `AuditEvent` puede llevar la decisión humana (D-38), el bloqueo por consentimiento deja rastro (G-27), y existe un rol con permiso de solo lectura sobre auditoría (D-39). No hay ningún componente, ruta, extensión ni manifiesto nuevo que muestre nada de esto en pantalla — el rol `calidad` no tiene ninguna extensión montada todavía (el registro de extensiones filtra por `manifiesto.roles.includes(rol)`, [registro.ts:34](src/nucleo/extensiones/registro.ts:34), y ninguna extensión declara `"calidad"` en su lista de roles). Verificado, no asumido: si el usuario demo `prof-calidad` entra hoy, verá exactamente el mensaje de reserva que `App.tsx` ya tiene para este caso — "Esta sesión no tiene paneles." ([App.tsx:125](src/App.tsx:125)) — nada construido a medias, nada que aparente ser el panel. Eso, y el filtrado de campos que depende de G-28, quedan pendientes de instrucción aparte, tal como se pidió.
