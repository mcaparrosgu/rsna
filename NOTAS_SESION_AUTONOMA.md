# Notas de la sesión autónoma · 19-jul-2026

## Candado de contexto

- `pwd`: carpeta de código real (contiene `package.json`; no es otra carpeta ni
  "_ARCHIVO_18-jul-2026"). ✓
- `git remote -v`: `https://github.com/mcaparrosgu/rsna.git`. ✓
- Sin ninguna mención a "ex-libris" en la tarea. ✓

## Incidencia: el encargo de la Tarea 2 llegó TRUNCADO

Tu mensaje se cortó a mitad del punto 3 del Ítem 5 (última frase recibida:
"…propón sus scopes estilo SMART on FHIR (agregados sí, recurso clínico
individual no) siguiendo el patrón ya") y **el punto 4 no llegó**.

Qué he hecho al respecto:

- Puntos 1 y 2: desarrollados según lo pedido.
- Punto 3: completado interpretando "el patrón ya…" como el patrón
  `SCOPES_POR_ROL` de `src/nucleo/auth/auth.ts` (el único patrón de permisos
  establecido en el repo, forma SMART on FHIR según D-4).
- Punto 4: al no conocerlo, he añadido como cuarto bloque del diseño el mapa
  exacto `purposeOfEvent` → indicador usando tu tabla verificada tal cual
  (con los valores excluidos justificados uno a uno), porque la tabla que
  enviaste apunta a ese uso. Está marcado en el documento como aportación
  propia, no como tu punto 4.

**Cuando vuelvas: reenvía el punto 3 completo y el punto 4** para contrastar
con lo escrito en `DISENO_ITEM5_PANEL_INDICADORES.md` y corregir lo que no
coincida.

## Bloqueos

Ninguno. La Tarea 1 quedó resuelta (ver informe) y la Tarea 2 escrita como
propuesta; no ha habido atascos de más de 20-30 minutos.

## Pendiente OBLIGATORIO para cuando se construya el panel visual del Ítem 5 (D-39/G-28)

El rol `calidad` (D-39, implementado en esta sesión — Pieza 3 de
INFORME_PIEZAS_D38_G27_D39.md) tiene el scope más estrecho del sistema
(`user/AuditEvent.r`, nada más), verificado con tests que demuestran que NO
puede leer ningún recurso clínico. **Pero eso NO basta por sí solo para
proteger los datos de pacientes**: `AuditEvent.entity.description` sigue
llevando hoy nombres de pacientes en texto libre (p. ej.
`nucleo/ui/ComunicacionPaciente.tsx`, y ahora también el propio evento de
bloqueo de G-27 en el mismo archivo). Un rol `calidad` con scope de solo
`AuditEvent.r` SÍ puede leer esas descripciones tal cual, porque el scope
solo protege el TIPO de recurso, no el CAMPO dentro de él.

Por tanto: **cuando se construya el panel visual del Ítem 5, es
OBLIGATORIO (no opcional, no "mejora futura") que el panel renderice SOLO
los campos no identificables del AuditEvent** — `id`, `recorded`, `action`,
`outcome`, `purposeOfEvent` — y nunca `entity.description` ni
`entity.what.display` tal cual, tal como quedó dicho en el propio texto
normativo de D-39 (DECISIONES.md): mientras G-28 no se cierre, esa ausencia
de acceso a datos identificables "es responsabilidad del filtrado de
interfaz... y debe tratarse como brecha activa, no como detalle de
implementación". No dar esto por hecho solo porque el scope ya esté
puesto — el scope y el filtrado de campos son dos guardas distintas y
ambas hacen falta.
