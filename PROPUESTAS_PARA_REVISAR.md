# Propuestas de la sesión autónoma 19-jul-2026 — revisadas contigo el mismo día

> **Las cinco han sido revisadas contigo en persona el 19-jul-2026.**
> P-1/P-2/P-3/P-4 quedaron aprobadas (con una corrección en P-1: la cita del
> art. 12 del AI Act era más precisa de lo que el artículo dice realmente —
> corregida antes de aplicar) y ya están aplicadas en DECISIONES.md (D-38,
> D-39) y GAPS.md (G-27, G-28) con la redacción definitiva — ese es ahora el
> texto de referencia, no el borrador de abajo. P-5 quedó aprobada y
> aplicada en `DISENO_ITEM5_PANEL_INDICADORES.md`. Este archivo se conserva
> como registro de qué se propuso y qué matices pediste, no como fuente de
> verdad normativa.
>
> **Importante — aprobar el texto no es aplicar el código:** D-38, G-27,
> D-39 y G-28 describen decisiones ya escritas en los documentos normativos,
> pero NINGUNA tiene todavía implementación (ver
> `DISENO_ITEM5_PANEL_INDICADORES.md` §0 y §5, y el informe de esta sesión).

---

## P-1 · Nueva decisión D-38 — La decisión humana viaja también en el AuditEvent

**Estado: APROBADA CON CORRECCIÓN, aplicada en DECISIONES.md.** Pediste
verificar la cita del art. 12 antes de darla por firme: comprobado (WebFetch
sobre el texto del reglamento) que el art. 12 exige la capacidad técnica de
registro automático durante el ciclo de vida del sistema, pero **no dice
literalmente** que los logs no puedan reescribirse — eso lo tenía yo como un
hecho más firme de lo que es. El texto aplicado en DECISIONES.md ya no
atribuye la no-reescritura al artículo; la presenta como decisión de diseño
propia (coherente con su espíritu y con IHE ATNA, G-8), y lo dice
explícitamente. El borrador original que envié es el que sigue debajo, sin
tocar, para que veas el antes/después:

**Texto que propuse originalmente (con la imprecisión, sin corregir):**

> **D-38.** En el momento de la firma, además de `EXT.DECISION_HUMANA` en el
> recurso clínico (D-16, sin cambios), el AuditEvent de esa firma lleva la
> misma extensión `EXT.DECISION_HUMANA` ('aceptada' | 'editada' | 'rechazada')
> sobre el propio evento. Motivo: el panel de indicadores (Ítem 5) debe poder
> calcular la tasa de decisión humana leyendo SOLO AuditEvent (el rol
> calidad no tiene scope sobre recursos clínicos), y hoy el valor solo
> existe en el recurso o en texto libre del evento. Sin efecto retroactivo:
> los eventos anteriores no se reescriben (AI Act art. 12); la serie del
> panel empieza en la fecha de despliegue.

**Por qué es normativa y no técnica:** cambia el contenido del registro de
auditoría, que es materia del art. 12 y de D-16.

**Coste:** pequeño — un parámetro opcional en `Auditoria.registrar(...)` y
tocar los ~15 puntos de firma que ya escriben `EXT.DECISION_HUMANA`. **Este
coste sigue sin pagarse: el texto normativo está aprobado, el código no está
escrito todavía.**

---

## P-2 · Nuevo gap G-27 — El bloqueo por consentimiento no deja rastro auditable

**Estado: APROBADA con cadencia fijada, aplicada en GAPS.md.** Confirmaste
la cadencia "candidato-y-día" que dejaba abierta como recomendación; el
texto aplicado en GAPS.md ya la fija como parte de la solución, no como
pregunta. Sin implementar todavía (solo el gap está registrado).

**Texto que propuse originalmente:**

> **G-27.** Cuando una comunicación automática se bloquea por falta de
> consentimiento activo, el sistema no registra ningún AuditEvent: el botón
> no se muestra (`nucleo/ui/ComunicacionPaciente.tsx`) y la doble guarda
> devuelve en silencio. El indicador 2 del panel de supervisión ("tasa de
> bloqueo por consentimiento", SUPERVISION_NORMATIVA.md §3) es incomputable:
> la prueba de que las guardas funcionan no existe como dato. Propuesta: al
> componer la lista de candidatos, registrar UN AuditEvent por
> candidato-y-día bloqueado (idempotente: no por render), con propósito
> `comunicacion-resultados-normales` y `outcome` ≠ "0", de modo que enviadas
> y bloqueadas compartan propósito y se distingan por outcome.

**Decisión abierta que te dejo a ti:** la cadencia "una vez por
candidato-y-día" es mi recomendación (evita el spam por render y a la vez
mide días de bloqueo persistente); la alternativa "solo la primera vez" mide
menos pero ensucia menos el log.

---

## P-3 · Nueva decisión D-39 — Rol `calidad` con el scope más estrecho del sistema

**Estado: APROBADA CON REDACCIÓN CORREGIDA, aplicada en DECISIONES.md.**
Señalaste que mi borrador escondía en una nota al margen ("ver G-28
propuesto") que la garantía "agregados sí, clínico no" depende hoy del
filtrado de interfaz, no del scope, mientras G-28 no se resuelva. El texto
aplicado en DECISIONES.md lo dice en el cuerpo normativo, con tu frase casi
literal: mientras G-28 no se cierre, la ausencia de acceso a datos clínicos
identificables "debe tratarse como brecha activa, no como detalle de
implementación".

**Texto que propuse originalmente (con la carencia sin señalar):**

> **D-39.** Rol nuevo `calidad` (calidad/dirección) para el panel de
> indicadores (Ítem 5). Scopes SMART on FHIR (patrón D-4):
> `["user/AuditEvent.r"]` — solo lectura de auditoría, sin acceso a ningún
> recurso clínico ni a Patient. "Agregados sí, recurso clínico individual
> no" se impone por permiso estructural, no por cortesía de interfaz. El
> panel además renderiza solo los campos no identificables del AuditEvent
> (id, recorded, action, outcome, purposeOfEvent) porque las descripciones
> de los eventos contienen hoy nombres de pacientes (ver G-28 propuesto).

---

## P-4 · Nuevo gap G-28 — Datos identificables en el texto libre de los AuditEvent

**Estado: APROBADA tal cual, aplicada en GAPS.md**, con la referencia
cruzada a D-39 que pediste (D-39 ahora depende explícitamente de este gap).

**Texto que propuse originalmente:**

> **G-28.** `AuditEvent.entity.description` lleva texto libre con nombres de
> pacientes (p. ej. "Resultado normal comunicado a {nombre}…"). Cualquier
> rol con lectura de auditoría lee información clínica identificable por la
> puerta del log (minimización, RGPD). No bloquea el Ítem 5 (su panel filtra
> campos), pero es un gap propio: la identificación debería viajar solo en
> `entity.what` (referencia), no en la descripción legible.

---

## P-5 · Umbral de honestidad estadística: fijo n<5 (no configurable)

**Estado: APROBADA tal cual, aplicada en `DISENO_ITEM5_PANEL_INDICADORES.md`
§1.1** (marcada ahí como aprobada, no ya como propuesta). Umbral FIJO n<5,
único, constante con nombre en el núcleo, y cualquier futura excepción por
indicador exige su propia entrada en DECISIONES.md — no se ha tocado
GAPS.md/DECISIONES.md para esto porque no lo pediste.
