# Propuestas pendientes de revisión (sesión autónoma 19-jul-2026)

> Nada de lo que sigue está aplicado. Son los textos exactos que propongo
> añadir a GAPS.md / DECISIONES.md si los apruebas, con su porqué. Nacen del
> diseño del Ítem 5 (`DISENO_ITEM5_PANEL_INDICADORES.md`).

---

## P-1 · Nueva decisión D-38 — La decisión humana viaja también en el AuditEvent

**Texto propuesto para DECISIONES.md:**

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
tocar los ~15 puntos de firma que ya escriben `EXT.DECISION_HUMANA`.

---

## P-2 · Nuevo gap G-27 — El bloqueo por consentimiento no deja rastro auditable

**Texto propuesto para GAPS.md:**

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

**Texto propuesto para DECISIONES.md:**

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

**Texto propuesto para GAPS.md:**

> **G-28.** `AuditEvent.entity.description` lleva texto libre con nombres de
> pacientes (p. ej. "Resultado normal comunicado a {nombre}…"). Cualquier
> rol con lectura de auditoría lee información clínica identificable por la
> puerta del log (minimización, RGPD). No bloquea el Ítem 5 (su panel filtra
> campos), pero es un gap propio: la identificación debería viajar solo en
> `entity.what` (referencia), no en la descripción legible.

---

## P-5 · Umbral de honestidad estadística: fijo n<5 (no configurable)

No pide texto en GAPS/DECISIONES todavía (vive en el diseño), pero es una
decisión de las que quieres ver antes de que se aplique: propongo umbral
FIJO n<5, único, constante con nombre en el núcleo, y que cualquier futura
excepción por indicador exija su propia entrada en DECISIONES.md. El
razonamiento completo está en `DISENO_ITEM5_PANEL_INDICADORES.md` §1.1.
