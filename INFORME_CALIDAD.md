# Informe de calidad — RSNA (núcleo + 4 extensiones)

> Revisión estática del repositorio en el commit actual (`1dc404f`), tras las Extensiones 3 (AP-13) y 4 (H-3) y las mejoras de la etapa adicional. Alcance: **núcleo**, **Médico de familia** (Ext. 1), **Enfermería AP** (Ext. 2), **Derivación AP-13** (Ext. 3) y **Enfermería hospitalaria** (Ext. 4). No se ha construido nada nuevo: es solo diagnóstico. La build pasa `tsc --noEmit` sin errores.
>
> Semáforo global: modelo FHIR **consistente**, auditoría **con buena cobertura y dos huecos concretos**, varios GAPS **ya maduros para consolidarse**, y la capa normativa con **pendientes localizables por función**.

---

## 1. Consistencia del modelo FHIR entre extensiones

### 1.1 Lo que está bien

**Un único vocabulario de recursos.** Las cuatro extensiones escriben sobre el mismo conjunto de recursos tipados en `nucleo/fhir/tipos.ts` y nadie define tipos paralelos. Reparto observado:

| Recurso | Médico familia | Enfermería AP | AP-13 | Enf. hospitalaria |
|---|:--:|:--:|:--:|:--:|
| DocumentReference | ✔ (4) | | ✔ (1) | ✔ (1) |
| ServiceRequest | ✔ (3) | | (lee) | |
| Task | ✔ (2) | ✔ (1) | ✔ (3) | ✔ (2) |
| DetectedIssue | ✔ (1) | ✔ (1) | | ✔ (1) |
| Communication | ✔ (1) | ✔ (2) | | |
| Appointment | ✔ (1) | ✔ (1) | | |
| Observation | | ✔ (1) | | ✔ (3) |

**Las cinco extensiones de datos (`EXT.*`) tienen semántica única y estable.** `ORIGEN` y `DECISION_HUMANA` se usan de forma idéntica en las cuatro extensiones (mismo par ia/humano y aceptada/editada/rechazada). `CANAL` aparece en los tres sitios donde hay origen de dato (RPM, planta, semilla) con el mismo diccionario. No hay colisiones ni relecturas con significado distinto.

**Referencias íntegras.** Todas las `Reference` del código de extensiones siguen el patrón `Tipo/id` (verificado: no hay ni una referencia manual fuera de ese formato), y se construyen/leen siempre por las mismas utilidades (`ref`, `refDe`, `idDeReferencia`). Esto es lo que permite que AP-13 lea un `ServiceRequest` firmado por el médico sin acoplarse a su código.

**Reutilización real de campos estándar, no inventados.** Las piezas nuevas se montaron sobre campos FHIR legítimos: `Task.businessStatus` para las fases de la derivación (G-17), `Task.restriction.period.end` como fecha límite de tarea (G-16), `Location` + `Encounter.location` para camas (G-18), `ServiceRequest.category` para separar derivación de petición de prueba. Ninguna extensión metió un campo ad-hoc donde el estándar ya ofrecía uno.

**Ciclo borrador→firma coherente.** El par `docStatus: preliminary → final` (más `intent: proposal → order` en ServiceRequest) es el mismo mecanismo en scribe, informes, justificantes, volante de derivación y briefing de turno. La regla "nada entra en la historia sin firma" se sostiene transversalmente.

### 1.2 Inconsistencias detectadas (menores, pero conviene cerrarlas)

**(a) `Task.code.text` es un discriminador informal sin fuente única.** Los tipos de tarea se distinguen por una cadena literal: `alerta-rpm`, `alerta-news2`, `aviso-cdss`, `relevo-turno`, `seguimiento-derivacion`, `tarea-personal`. Cada productor la escribe a mano y cada consumidor la compara a mano (`t.code?.text === "alerta-rpm"`, `!== "tarea-personal"`, etc.). Funciona hoy porque las cadenas coinciden, pero es frágil: un typo no lo detecta el compilador, y las bandejas de tareas ya arrastran cadenas de exclusión que crecen cada vez que aparece un tipo nuevo (`PanelGestion` excluye tres códigos, `PanelInicio` filtra por uno…). **Riesgo real:** cuando la Ext. 5 añada un código de tarea, tendrá que acordarse de tocar los filtros de exclusión de las bandejas de las extensiones anteriores, o esas tareas se colarán donde no deben. Recomendación: mover estas cadenas a una constante compartida tipada (un `CODIGOS_TAREA` en el núcleo, como ya se hizo con `EXT`), de modo que productores y consumidores compartan una única fuente y el filtrado sea por pertenencia declarada, no por lista de exclusiones.

**(b) Estado de "descarte de borrador" no unificado.** Para tirar un borrador, cada panel usa un `status` distinto: `revoked` (derivación), `superseded` (justificante, briefing), `on-hold` (derivación devuelta por calidad en AP-13). Cada uno es válido en su recurso, pero como no hay un criterio común, las consultas de "borradores vivos" tienen que conocer el estado exacto que usa cada panel. Hoy es correcto porque cada lista filtra por `docStatus === "preliminary" && status === "current"`, pero es una convención implícita, no documentada en un solo sitio.

**(c) `VERIFICACION_IDENTIDAD` se escribe siempre con el valor fijo `"dni-verificado"`** en los dos puntos que comunican al paciente (médico y enfermería). Es una simulación declarada (D-8), pero al estar duplicada en dos archivos, el día que exista verificación real habrá que cambiarla en dos sitios — lo cual enlaza con el punto 3.1.

**(d) `Encounter.class` se codifica con literales de string** (`"IMP"`, `"AMB"`, `"VR"`) sin un enum central. Coincide con los códigos oficiales de FHIR (v3-ActCode), pero un enum los blindaría igual que se hizo con los roles.

**Veredicto sección 1:** el modelo es consistente y las extensiones nuevas no lo han degradado. Las cuatro inconsistencias son de "vocabulario informal en `.text`", ninguna rompe datos; (a) es la única que crecerá con cada extensión futura y merece consolidarse antes de la Ext. 5.

---

## 2. Cobertura de auditoría (AUD) en las acciones de IA que tocan al paciente

Metodología: se cruzó cada punto que marca `EXT.ORIGEN = "ia"` (una acción cuyo origen es la IA y que produce o modifica un recurso del paciente) con la existencia de un `AuditEvent` que la cubra. Hay **16 puntos ORIGEN=ia** y **~40 llamadas a `auditoria.registrar`** en total.

### 2.1 Acciones de IA que tocan al paciente y SÍ quedan auditadas

| Acción de IA | Dónde | AuditEvent |
|---|---|---|
| Borrador de nota generado / firmado / descartado (scribe, ambas ext.) | `Scribe.tsx` | ✔ C/U/D con `documentacion-asistida` |
| Propuesta de aviso CDSS respondida (mantener/retirar/crónico) | `PanelConsulta.tsx` | ✔ U `seguridad-medicacion` |
| Retirada de medicación tras aviso | `PanelConsulta.tsx` | ✔ U `seguridad-medicacion` |
| Volante enriquecido IA + derivación firmada | `PanelDerivaciones.tsx` | ✔ U `priorizacion-derivacion` |
| Re-priorización de lista | `PanelDerivaciones.tsx` | ✔ U `repriorizacion-lista-espera` |
| Alerta RPM generada / validada / descartada | `PanelRPM.tsx` | ✔ C/U `monitorizacion-remota` |
| Comunicación de resultado normal (crónicos, enfermería) | `PanelRPM.tsx` | ✔ C `comunicacion-resultados-normales` |
| Comunicación de resultado normal (médico, f.5) | `PanelGestion.tsx` | ✔ C `comunicacion-resultados-normales` |
| Alerta NEWS2 generada / validada / descartada | `PanelPlanta.tsx` | ✔ C/U `deteccion-deterioro` |
| Registro de constantes → NEWS2 | `PanelPlanta.tsx` | ✔ C `constantes-planta` |
| Briefing de turno IA generado / firmado | `PanelRelevo.tsx` | ✔ C/U `relevo-turno` |
| Devolución de derivación por calidad / no-show / retorno de informe | `PanelTramitacion.tsx`, `PanelRetorno.tsx` | ✔ U/C `tramitacion-derivacion`, `retorno-informe` |

La disciplina central se cumple: **toda decisión humana sobre una propuesta de IA** (aceptar/editar/rechazar, validar/descartar) genera un `AuditEvent` con agente, entidad y propósito. Esto es exactamente lo que exige el AI Act art. 14 y lo que la capa normativa señala como el indicador nº 1.

### 2.2 Huecos de cobertura (concretos)

**HUECO AUD-1 — Las cuatro propuestas del scribe comparten un solo AuditEvent genérico.** En `proponerAccion` (`PanelConsulta.tsx`), cuando el scribe detecta acciones en la conversación, se crean hasta cuatro recursos distintos con `ORIGEN=ia` — un `ServiceRequest` (derivación), un `Appointment` (cita), un `DocumentReference` (justificante) y/o un `Task` (a otro rol) — pero **se emite un único `registrar("C", "Propuesta creada desde scribe: …")` al final**, sin referenciar el recurso concreto (`sobre` va `undefined`). Consecuencia: si el scribe genera en una misma consulta una derivación y una cita, la auditoría registra "se crearon propuestas" pero **no queda un AuditEvent enlazado a cada recurso**. Para el resto del sistema, cada recurso IA tiene su AuditEvent con `entity.what`; estas cuatro son la excepción. **Impacto:** medio — son borradores que luego, al firmarse, sí generan su propio AuditEvent enlazado; pero la trazabilidad del *momento de creación por IA* de cada propuesta individual se pierde. Recomendación: un `registrar("C", …, recurso, "accion-detectada-en-consulta")` por recurso creado.

**HUECO AUD-2 — El `Appointment` propuesto por IA no tiene AuditEvent propio en el momento de creación.** Derivado del anterior: la rama "cita" de `proponerAccion` hace `guardar(ap)` con `ORIGEN=ia` y queda cubierta solo por el registro genérico. Igual para la rama "documento" (justificante detectado). Misma recomendación que AUD-1.

**HUECO AUD-3 — Acciones humanas sobre recursos, sin propósito normativo etiquetado.** Varias llamadas correctas a `registrar` omiten el 4º argumento (`proposito`): confirmación de cita (`PanelGestion`), creación de borrador de derivación/petición/justificante, descartes de borrador, completar tarea. No es un fallo de cobertura (el evento existe), pero sin `purposeOfEvent` esos eventos no se agrupan por función en una exportación normativa. Como los tres indicadores de la capa de supervisión se calculan agrupando por propósito, conviene que **toda** acción sobre un recurso del paciente lleve propósito, aunque sea `"gestion-administrativa"`.

**Observación positiva:** no se encontró ninguna acción de IA que **intervenga sin registro alguno**. Los huecos son de *granularidad* y *etiquetado*, no de acciones silenciosas. El "cero acciones autónomas sin AuditEvent" se sostiene.

### 2.3 Nota sobre inmutabilidad

Todos los `AuditEvent` se escriben con el mismo `repo.guardar` que el resto de recursos, es decir, **son técnicamente modificables/borrables** como cualquier otro registro de IndexedDB. La propia capa normativa ya lo marca como pendiente ("sellado/inmutabilidad de logs"). Se reitera aquí porque es el punto que un auditor externo mirará primero: hoy la auditoría es *completa* pero no *a prueba de manipulación*.

---

## 3. Huecos de GAPS.md que ya deberían resolverse porque varias extensiones los comparten

El criterio aquí no es "¿está bien documentado el GAP?" (lo está), sino "¿ya lo usan tantas extensiones que mantenerlo como implementación repetida es deuda técnica?".

**GAP-COMPARTIDO A — Comunicación al paciente con doble llave (consentimiento + identidad).** Es el caso más claro. La lógica de "buscar Consent activo del canal → verificar identidad → crear `Communication` → auditar" está **duplicada casi literalmente** en `PanelGestion.tsx` (médico, f.5) y `PanelRPM.tsx` (enfermería AP, f.3). Ambas:
- buscan el mismo `Consent` con categoría `comunicacion-resultados`,
- ponen el mismo `VERIFICACION_IDENTIDAD = "dni-verificado"` fijo,
- construyen un `Communication` con la misma forma,
- y la capa normativa las trata como **el mismo patrón de riesgo** (secciones 1.B y 1.D, donde 1.D "hereda todo 1.B").

Que dos extensiones implementen por separado el circuito que el análisis normativo considera *una sola función de alto riesgo* es precisamente lo que no debe pasar: el día que se añada el aviso legal "le atiende un sistema automático" (art. 50, pendiente en 4), o la verificación de identidad real, habrá que tocarlo en dos sitios y podrían divergir. **Recomendación: extraer un `nucleo/pasarela` o `nucleo/ui/ComunicacionPaciente` compartido** (igual que se hizo con el scribe en la etapa adicional), que centralice consentimiento+identidad+registro+auditoría. Esto convierte el GAP en una única superficie que la capa normativa puede certificar una vez.

**GAP-COMPARTIDO B — El circuito "alerta clínica → Task → validación humana" está triplicado.** RPM (`alerta-rpm`), NEWS2 de planta (`alerta-news2`) y, en menor grado, el aviso CDSS, repiten el mismo patrón: DetectedIssue + Task con `ORIGEN=ia`, botones validar/descartar simétricos, `DECISION_HUMANA` + AuditEvent. Es el patrón estrella del proyecto ("la IA propone, el profesional valida") y hoy vive copiado en tres paneles. No es urgente como A (no hay riesgo de divergencia normativa inmediata), pero es candidato natural a un componente compartido `AlertaValidable` que garantice que los dos caminos siguen costando lo mismo (requisito de art. 14 que hoy depende de que cada panel lo reimplemente bien). Relacionado con GAPS G-8/G-9, ya cubiertos conceptualmente.

**GAP-COMPARTIDO C — G-2 (scribe) ya se consolidó; conviene cerrar formalmente su GAP.** El scribe se extrajo al núcleo en la etapa adicional y ahora lo usan Ext. 1 y Ext. 4 desde `nucleo/ui/Scribe.tsx`. GAPS.md sigue citándolo como si viviera en `PanelConsulta.tsx` (fila G-2, columna de ubicación). **Es documentación desactualizada, no deuda de código:** conviene actualizar la referencia de G-2 a su ubicación real del núcleo, para que quede constancia de que dejó de ser código de una extensión.

**GAP-COMPARTIDO D — G-4 (NEWS2) ya es transversal y su nota lo refleja, pero el `code.text` de sus alertas no.** El motor NEWS2 se reutiliza bien (Ext. 2 por métrica, Ext. 4 agregado) y GAPS.md ya lo anota. Sin embargo, las alertas que produce llevan códigos distintos (`alerta-rpm` vs `alerta-news2`) que ningún sitio unifica: es el mismo fenómeno del punto 1.2(a). Cuando se consolide el patrón B, conviene que ambas compartan taxonomía de código.

**Los GAPS que NO deben tocarse todavía** (correctamente aislados en una sola extensión o declarados como demo): G-1, G-5, G-6, G-11 (motores deterministas de una función), G-13, G-14, G-15, G-16, G-17, G-18 (cada uno anclado a su extensión). Forzar su generalización ahora sería sobre-ingeniería.

---

## 4. Funciones de `supervision-normativas/` sin implementar y dónde son más urgentes

La capa normativa distingue "lo que el diseño ya incorpora" de "lo pendiente para producción". Aquí se listan **solo los pendientes**, ordenados por urgencia operativa y con la extensión donde más apremian. El calendario del propio documento marca el **2 de agosto de 2026** (mayoría de obligaciones de alto riesgo) como fecha que condiciona cualquier piloto con datos reales — es el mes siguiente a esta revisión.

### 4.1 Urgencia ALTA — tocan funciones de alto riesgo y son requisito legal, no mejora

**(N1) Aviso explícito "le atiende un sistema automático" (AI Act art. 50).** No implementado en ningún canal. **Más urgente en:** Ext. 1 f.5 y Ext. 2 f.3 (las dos comunicaciones automáticas al paciente). Es obligación de transparencia directa y de coste bajo (una línea en el guion del `Communication`). Debería entrar antes que cualquier piloto. Enlaza con GAP-COMPARTIDO A: si se centraliza la comunicación, este aviso se añade una vez.

**(N2) Verificación de identidad real del paciente.** Hoy es el literal fijo `"dni-verificado"` (D-8). **Más urgente en:** las mismas dos funciones de comunicación (1.B/1.D). Comunicar categoría especial (RGPD art. 9) a la persona equivocada es la brecha que el propio documento pone primera. Depende de la pregunta 1 de DECISIONES (identidad del paciente), aún abierta.

**(N3) Medición y exposición de los tres indicadores de supervisión.** El documento afirma que "el dato ya se recoge" (los AuditEvent existen), pero **no hay ninguna vista que calcule** la tasa aceptada/editada/rechazada, la tasa de bloqueo por consentimiento, ni la tasa de descarte de alertas. Sin esa vista, el art. 14 ("supervisión efectiva") no es demostrable ante un inspector aunque el dato esté en la base. **Más urgente en:** el CDSS (Ext. 1, riesgo de *automation bias* si se acepta todo sin editar) y las alertas RPM/NEWS2 (Ext. 2 y 4, fatiga de alarmas). Requiere además cerrar HUECO AUD-3 (etiquetar todo con propósito) para poder agrupar. Es el pendiente de mayor relación valor/coste: los datos ya están, falta el panel que los lea.

### 4.2 Urgencia MEDIA — condicionan el piloto pero admiten definición previa

**(N4) Política escrita de retención del audio del scribe.** El documento pide "el audio no se conserva tras generar el borrador (política pendiente de fijar por escrito)". En el código, la transcripción se descarta bien (con doble confirmación), pero **no hay una política ni un borrado explícito del audio** como artefacto. **Más urgente en:** Ext. 1 y Ext. 4 (ambas usan el scribe). Es definición + una garantía técnica de borrado, no un gran desarrollo.

**(N5) Gestión de la fatiga de alarmas / recalibración de umbrales.** Pendiente citado en 1.C. Ninguna extensión mide su tasa de descarte ni recalibra. **Más urgente en:** Ext. 4 (planta), donde el volumen de constantes y el NEWS2 continuo (cuando llegue N-5/N-8) dispararán alertas; y Ext. 2 (RPM domiciliaria). Se solapa con N3: el mismo panel de indicadores da la señal para recalibrar.

**(N6) Distinción "sin datos" vs "estable" en la interfaz.** El documento lo pide para RPM (1.C) y para crónicos estables (1.D: "cuántos días sin datos invalidan el estable"). Hoy la ausencia de dato no se distingue visualmente de "todo en rango". **Más urgente en:** Ext. 2 (crónicos estables, donde "estable" es un juicio longitudinal) y el panel de camas de Ext. 4 (una cama sin constantes recientes no debería verse igual que una en banda baja). Parcialmente mitigado en Ext. 4 (el panel ya lista los parámetros que faltan), pero no como estado explícito.

**(N7) Ventana mínima de datos recientes para "crónico estable".** Requisito (iii) de 1.D, explícitamente no implementado ("las dos primeras ya están; la tercera queda pendiente de definir con enfermería"). **Urgente solo en:** Ext. 2 f.3. Es una regla de negocio a acordar, no código complejo.

### 4.3 Urgencia ESTRUCTURAL — no bloquean una demo, sí un despliegue real

Estos son los pendientes "de producción" que la sección 0 (marco común) lista y que **no dependen de una extensión concreta** sino del proyecto: DPIA por función, DPD designado, base legal por tratamiento, inmutabilidad/retención de logs (ver 2.3), calificación SaMD formal función a función, documentación técnica del Anexo IV del AI Act, cifrado en reposo/tránsito y despliegue on-premise. Se registran aquí para trazabilidad, pero su dueño es la organización, no el código. La **calificación SaMD** es la que antes hay que resolver para las funciones 1.A (priorización), 1.C (RPM) y el CDSS (A-06-3), porque de ella depende si esas tres funciones pueden siquiera pilotarse tras el 2 de agosto.

### 4.4 Resumen de urgencia por extensión

| Extensión | Pendientes normativos más urgentes |
|---|---|
| **Ext. 1 · Médico familia** | N1 (aviso IA) y N2 (identidad) en f.5; N3 (indicadores) en CDSS; SaMD del CDSS y de la priorización |
| **Ext. 2 · Enfermería AP** | N1 + N2 en f.3; N6 + N7 (definir "estable"); N5 (fatiga de alarmas) |
| **Ext. 3 · AP-13** | La de menor carga normativa nueva: coopera con recursos ya firmados. Pendiente: que el retorno de informe (N-8) no reintroduzca datos sin trazar |
| **Ext. 4 · Enf. hospitalaria** | N4 (retención de audio del scribe); N5 + N6 (fatiga y "sin datos" en el panel de camas); depende de N-5/N-8 para NEWS2 continuo |

---

## Conclusión

El repositorio está **sano y coherente** tras cuatro extensiones: un solo modelo FHIR, referencias íntegras, ciclo firma transversal y auditoría presente en toda acción de IA. Los tres focos de trabajo, por orden de retorno:

1. **Consolidar lo que ya es transversal** (no esperar a la Ext. 5): comunicación al paciente (GAP-A, además desbloquea N1+N2), taxonomía de `Task.code` (1.2a), y de paso cerrar los huecos de granularidad de auditoría AUD-1/2/3.
2. **Hacer visible la supervisión** (N3): el dato existe, falta el panel de indicadores; es requisito del art. 14 y hoy no es demostrable.
3. **Resolver identidad y aviso de IA** (N1/N2) antes de cualquier contacto con datos reales, con el 2 de agosto de 2026 como fecha límite de fondo.

Nada de lo anterior es un defecto que rompa el sistema actual; son la diferencia entre un prototipo que valida el circuito (lo que es hoy, con éxito) y un producto que puede pilotarse con pacientes reales.
