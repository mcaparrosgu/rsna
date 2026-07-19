# Diseño detallado · Ítem 5 — Panel de indicadores de supervisión

> **Estado (actualizado 19-jul-2026, tras revisión conjunta):** las cuatro
> piezas normativas que este diseño requería (D-38, G-27, D-39, G-28) han
> sido **revisadas y aprobadas**, y ya están aplicadas en DECISIONES.md y
> GAPS.md (ver esos archivos para el texto normativo definitivo — este
> documento deja de ser la fuente de verdad de esos textos). El umbral fijo
> n<5 de honestidad estadística (§1.1) también queda aprobado tal cual aquí
> está escrito. **Lo que SIGUE sin construir es el código**: ninguna de las
> cuatro decisiones tiene todavía implementación (el `AuditEvent.registrar`
> no lleva aún el campo de decisión humana, el bloqueo por consentimiento no
> se audita, el rol `calidad` no existe en `auth.ts`, y las descripciones de
> auditoría siguen llevando nombres de pacientes en texto libre) — ver §0 y
> §5 para el porqué esto bloquea a la Tarea 3 (construir el panel de
> verdad).
>
> Parte del diseño de alto nivel ya escrito en
> `supervision-normativas/SUPERVISION_NORMATIVA.md` §3: tres indicadores
> (tasa de decisión humana sobre IA, tasa de bloqueo por consentimiento,
> tasa de descarte de alertas), todos derivables de los `AuditEvent` que el
> sistema ya registra desde AUD-3 (todo evento lleva `purposeOfEvent`).
>
> **Aviso de alcance:** el encargo pedía refinar cuatro puntos, pero el
> mensaje llegó truncado: el punto 3 se cortó a mitad de frase y el punto 4
> no llegó. Los puntos 1 y 2 se desarrollan según lo pedido; el punto 3 se
> completa siguiendo el patrón existente de `SCOPES_POR_ROL`
> (`src/nucleo/auth/auth.ts`), que es el único "patrón ya establecido" de
> permisos en el repo; el §4 (mapa de propósitos) es aportación propia para
> dejar el diseño cerrado — si el punto 4 original era otra cosa, falta por
> incorporar.

---

## 0 · Hallazgo previo que condiciona todo el diseño

Los tres indicadores NO tienen hoy la misma calidad de fuente:

| Indicador | Fuente hoy | ¿Suficiente? |
|---|---|---|
| 1 · Decisión humana sobre IA | `EXT.DECISION_HUMANA` va en el **recurso clínico** (ServiceRequest, Task, DocumentReference…), no en el AuditEvent. El AuditEvent de la firma existe, pero el valor aceptada/editada/rechazada solo aparece, a veces, dentro del texto libre de `entity.description`. | **No** para un rol sin acceso a recursos clínicos (ver §3). Hace falta que la decisión viaje estructurada en el propio AuditEvent (propuesta D-38). |
| 2 · Bloqueo por consentimiento | **No existe fuente.** Cuando falta consentimiento, `ComunicacionPaciente.tsx` no muestra el botón (línea 144) y la doble guarda hace `return` silencioso (línea 88). Ningún AuditEvent registra el bloqueo. | **No.** El indicador es hoy incomputable. Hace falta auditar el bloqueo (propuesta G-27). |
| 3 · Descarte de alertas | Descartar deja `EXT.DECISION_HUMANA="rechazada"` en el Task **y** un AuditEvent con propósito `monitorizacion-remota` (PanelRPM.tsx:164) o `deteccion-deterioro` (PanelPlanta.tsx:256). | Parcial: el AuditEvent existe pero la decisión va en texto libre; misma carencia que el indicador 1, mismo arreglo (D-38). |

Consecuencia honesta: **el panel solo puede contar desde el día en que se
despliegue D-38/G-27**. Los AuditEvent históricos no llevan la decisión de
forma estructurada y no se van a "rellenar hacia atrás". Nota de precisión
(verificado con el texto del art. 12: exige la capacidad técnica de
registro automático durante el ciclo de vida del sistema, pero no impone
literalmente la inmutabilidad de logs pasados — ver D-38 en DECISIONES.md):
la razón de no reescribir es una decisión de diseño propia por integridad
del registro de auditoría (coherente con el espíritu del art. 12 y con el
perfil IHE ATNA de G-8), no una prohibición textual de ese artículo. El
panel debe mostrar la fecha de inicio de la serie, no aparentar que mide
desde siempre.

---

## 1 · Regla de honestidad estadística

### 1.1 Umbral: fijo, n < 5, no configurable

**APROBADO 19-jul-2026: umbral FIJO de n < 5, único para los tres
indicadores, constante con nombre en el núcleo
(`UMBRAL_HONESTIDAD_ESTADISTICA = 5`), sin configuración por indicador.
Cualquier excepción futura por indicador concreto exige su propia entrada en
DECISIONES.md, no un parámetro de configuración.**

Por qué fijo y no configurable:

- Un umbral configurable es un mando que permite "ajustar" la honestidad:
  quien configure el panel podría bajar el umbral a 2 para enseñar un
  porcentaje bonito en una demo, o subirlo a 50 para ocultar una tasa
  incómoda. El propósito del panel es demostrar supervisión efectiva
  (art. 14); un umbral movible convierte el instrumento de confianza en un
  instrumento de presentación.
- La regla fija es explicable en una frase en el propio panel ("con menos de
  5 decisiones no se muestra porcentaje"), igual que cada sugerencia de IA
  lleva su porqué (art. 13, patrón ya establecido en todo el producto).
- Si en el futuro un indicador concreto justifica otro umbral, eso es una
  decisión normativa nueva (entrada en DECISIONES.md con su porqué), no un
  parámetro de configuración. El código lo refleja con UNA constante, no con
  un mapa de umbrales.

### 1.2 Qué se muestra en vez del porcentaje: conteo bruto SIEMPRE

Con n < 5 no se muestra porcentaje, pero **sí el conteo bruto completo**
(numerador y denominador), nunca solo una etiqueta:

> **3 decisiones registradas** (2 aceptadas · 1 editada · 0 rechazadas) —
> muestra insuficiente para un porcentaje (regla: n < 5).

Por qué conteo y no solo etiqueta: "datos insuficientes" a secas oculta
información que sí existe y es auditable (¿insuficientes son 0 o son 4?), y
ocultar un dato verdadero contradice el contrato de cero cálculo oculto (§2).
El porcentaje es lo estadísticamente deshonesto con n pequeño; el conteo
nunca lo es.

### 1.3 Dos ceros distintos, dos textos distintos

Son honestidades diferentes y el panel NO debe mostrar el mismo texto:

| Caso | Condición exacta | Texto y tono | Por qué |
|---|---|---|---|
| **A · Sin actividad de IA** | 0 AuditEvent de propuesta de IA en el periodo para esa función (denominador = 0) | Neutro, gris: «Sin actividad de IA registrada en este periodo para esta función.» Sin porcentaje, sin alarma. | No hay nada que supervisar. No es un fallo de supervisión: es ausencia de la cosa supervisada. |
| **B · Actividad de IA sin decisión humana** | ≥ 1 propuesta de IA en el periodo, pero 0 eventos con decisión humana registrada (denominador > 0, numerador = 0) | Alerta, ámbar: «N propuestas de IA sin ninguna decisión humana registrada en este periodo.» Con la lista de eventos (§2) desplegable. | Esto SÍ es una señal de supervisión rota (art. 14): la IA produce y nadie firma, o la firma no está quedando registrada. Es exactamente lo que el panel existe para detectar. |

Nota de implementación: distinguir A de B exige que el denominador (propuestas
de IA) y el numerador (decisiones) se cuenten por separado, no como una sola
consulta. La forma de datos de §2 ya lo impone.

---

## 2 · Contrato de "cero cálculo oculto"

Toda cifra visible en el panel se construye sobre esta forma de datos, y el
panel NO puede mostrar ningún número que no venga en ella:

```ts
/** Una cifra del panel, con su descomposición completa. Nada se muestra que no se pueda desplegar. */
export interface CifraAuditable {
  /** Qué es, legible: "Interconsultas: prioridad IA aceptada sin editar". */
  etiqueta: string;
  /** Regla de inclusión EN PALABRAS, la misma que implementa el filtro: "AuditEvent con purposeOfEvent='interconsulta', acción C, con decisión humana registrada". */
  regla: string;
  /** Periodo evaluado (ISO-8601, cerrado-abierto). */
  periodo: { desde: string; hasta: string };
  numerador: {
    valor: number;
    /** TODOS los AuditEvent.id que componen el valor. valor === auditEventIds.length SIEMPRE (invariante verificable por test). */
    auditEventIds: string[];
  };
  denominador: {
    valor: number;
    auditEventIds: string[];
  };
  /** Solo presente si denominador.valor >= UMBRAL_HONESTIDAD_ESTADISTICA. Nunca se calcula "aparte": porcentaje = numerador/denominador de ESTA misma estructura. */
  porcentaje?: number;
  /** Cuándo se calculó (el panel recalcula en vivo; esto es para exportación). */
  generadoEn: string;
}
```

Reglas del contrato:

1. **`valor === auditEventIds.length`, siempre.** Es un invariante con test
   propio: no puede existir un conteo cuya lista no cuadre. Si un evento se
   cuenta, su id está; si su id está, se cuenta.
2. **El porcentaje no es un campo independiente**: se deriva de numerador y
   denominador de la misma estructura, en un único punto del código. Prohibido
   calcular un porcentaje en el componente de UI.
3. **Cada cifra del panel es desplegable** (`<details>`): al abrirla se ve la
   `regla` en palabras, el periodo y la lista de `AuditEvent.id` con su
   `recorded` y `purposeOfEvent`. Para el rol calidad, el detalle muestra SOLO
   esos campos del AuditEvent (id, recorded, action, purposeOfEvent) — no
   `entity.description` ni `entity.what`, que hoy contienen nombres de
   pacientes en texto libre (ver §3.2).
4. **Determinismo**: mismo repositorio + mismo periodo ⇒ misma lista de ids,
   en orden estable (por `recorded`, luego id). Auditar el panel = re-ejecutar
   la regla y comparar listas, sin acceso a ningún estado intermedio.
5. **Exportable**: la estructura completa (con las listas de ids) se puede
   descargar como JSON desde el panel — es el formato de entrega a una
   auditoría externa (art. 12: "exportación para auditoría externa", ya
   señalado como pendiente en SUPERVISION_NORMATIVA.md §0).

Dependencia: para que las listas de ids basten de verdad (que un auditor
pueda ir de la cifra al evento y del evento a la decisión), la decisión
humana tiene que estar estructurada EN el AuditEvent — propuesta D-38 en
`PROPUESTAS_PARA_REVISAR.md`. Sin D-38, la "lista de ids" existiría pero el
valor aceptada/editada/rechazada seguiría en texto libre, y el cálculo
volvería a ser opaco (habría que parsear descripciones: eso ES cálculo
oculto).

---

## 3 · Rol calidad/dirección: scopes estilo SMART on FHIR

Sigue el patrón único de permisos que ya existe: `SCOPES_POR_ROL` en
`src/nucleo/auth/auth.ts` (forma `user/Recurso.permisos`, D-4: la forma es la
del estándar SMART on FHIR aunque la sesión sea simulada).

### 3.1 Scopes propuestos

```ts
// Ítem 5: agregados sí, recurso clínico individual no.
calidad: [
  "user/AuditEvent.r",
],
```

Eso es todo. Comparado con cualquier otro rol, `calidad` es el más estrecho
del sistema, y es deliberado:

- **`user/AuditEvent.r`** — la única materia prima del panel. Solo lectura:
  el rol calidad no crea ni modifica nada (sus propias visitas al panel las
  audita el sistema, no él).
- **Sin `user/Patient.r`** — el panel no muestra pacientes; los agregados no
  lo necesitan. Es la traducción a scopes de "agregados sí, recurso clínico
  individual no": si el código del panel intentara leer un Patient, el
  chequeo `auth.puede("Patient","r")` lo negaría. La restricción es
  estructural, no de cortesía.
- **Sin acceso a Task/ServiceRequest/DocumentReference/etc.** — misma razón.
  Consecuencia deliberada: el indicador 1 NO puede calcularse leyendo
  `EXT.DECISION_HUMANA` de los recursos clínicos (que es donde vive hoy);
  tiene que salir del AuditEvent. El scope estrecho fuerza el diseño limpio
  (D-38) en vez de permitir el atajo.

Usuario demo (mismo patrón que el resto de `USUARIOS_DEMO`): un perfil
"calidad/dirección" con PIN propio, montado como extensión nueva por el
registro de extensiones igual que los demás roles.

### 3.2 Fuga conocida que el scope NO resuelve (y cómo se contiene)

`AuditEvent.entity.description` y `agent`/`entity.what.display` contienen hoy
texto libre con nombres de pacientes (p. ej. «Resultado normal comunicado a
{nombre}…»). Dar `user/AuditEvent.r` al rol calidad le daría, de facto,
lectura de información clínica por la puerta del log.

Contención en dos capas:

1. **Ahora (capa de panel):** el panel de calidad solo renderiza los campos
   seguros del AuditEvent (id, recorded, action, outcome, purposeOfEvent) —
   regla 3 del contrato §2. Es contención de interfaz, no de permiso, y el
   diseño lo declara honestamente como tal.
2. **Después (capa de datos, propuesta):** dejar de usar `description` como
   portador de datos clínicos identificables — los nombres de paciente en el
   texto libre del log son un problema por sí mismos (minimización, RGPD),
   no solo para este rol. Queda como propuesta de gap (G-28) porque toca a
   todos los productores de AuditEvent, no a este panel.

### 3.3 Qué ve el rol (resumen funcional)

- Los tres indicadores agregados, por función (`purposeOfEvent`) y globales,
  con periodo seleccionable.
- Cada cifra desplegable según el contrato §2 (ids de eventos, regla,
  periodo).
- El estado A/B de §1.3 por función.
- Exportación JSON de las `CifraAuditable` del periodo.
- **Nada más**: sin lista de pacientes, sin acceso a paneles clínicos, sin
  drill-down del evento al recurso clínico (ese salto queda para los roles
  clínicos, que ya ven sus recursos, o para una auditoría formal con base
  legal propia).

---

## 4 · Mapa `purposeOfEvent` → indicador

> Aportación propia (el punto 4 del encargo no llegó — ver aviso de
> cabecera). Usa exclusivamente la lista verificada de valores existentes;
> no inventa grupos nuevos: cada valor literal se asigna, y los que no
> alimentan ningún indicador quedan excluidos EXPLÍCITAMENTE con su porqué,
> para que la exclusión también sea auditable.

### 4.1 Indicador 1 · Tasa de decisión humana sobre IA (por función)

Propósitos donde la IA propone y un humano firma (todos usan ya
`EXT.DECISION_HUMANA` en el recurso; con D-38 la decisión irá también en el
evento):

| `purposeOfEvent` | Qué propone la IA |
|---|---|
| `priorizacion-derivacion` | Prioridad de derivación sugerida |
| `repriorizacion-lista-espera` | Cambio de prioridad en lista (siempre motivado) |
| `documentacion-asistida` | Borradores del scribe / documentos |
| `peticion-prueba` | Petición de prueba propuesta en consulta |
| `justificante-asistencia` | Justificante generado |
| `seguridad-medicacion` | Avisos de seguridad de medicación (CDSS) |
| `accion-detectada-en-consulta` | Acciones detectadas por el scribe |
| `alta-hospitalaria` | Borrador de informe de alta + riesgo LACE |
| `relevo-turno` | Borrador de relevo de enfermería |
| `interconsulta` | Dossier + prioridad sugerida de interconsulta |
| `monitorizacion-remota` | Alertas RPM (validar/descartar) |
| `deteccion-deterioro` | Alertas NEWS2 (validar/descartar) |

Numerador/denominador por función: denominador = eventos de creación de
propuesta IA; numerador = eventos con decisión humana registrada, desglosado
aceptada/editada/rechazada. La lectura de riesgo es la ya descrita en
SUPERVISION_NORMATIVA.md §3: "aceptada sin editar" ≈ 100 % ⇒ sospecha de
automation bias.

### 4.2 Indicador 2 · Tasa de bloqueo por consentimiento

- `comunicacion-resultados-normales` — comunicaciones efectivamente enviadas
  (denominador parcial).
- **Falta el otro sumando**: los bloqueos, que hoy no se auditan (§0). Con
  G-27, el bloqueo registra su propio AuditEvent con el MISMO propósito
  `comunicacion-resultados-normales` y `outcome` distinto de "0" — así el
  indicador es (bloqueadas / candidatas totales) sin inventar un propósito
  nuevo. La propuesta concreta de cuándo se emite (una vez por
  candidato-y-día, no por render) está en `PROPUESTAS_PARA_REVISAR.md`.

### 4.3 Indicador 3 · Tasa de descarte de alertas

Vista especializada del indicador 1 sobre `monitorizacion-remota` y
`deteccion-deterioro`: descartadas (`rechazada`) / total de alertas con
decisión. Es el termómetro de fatiga de alarmas (N5 de INFORME_CALIDAD.md);
se presenta como indicador propio porque su lectura clínica es distinta
(muchas descartadas ⇒ umbrales mal calibrados), aunque comparta fuente con
el indicador 1.

### 4.4 Excluidos explícitamente

| `purposeOfEvent` | Por qué no alimenta ningún indicador |
|---|---|
| `carga-extension` | Evento técnico del sistema (qué extensión se montó); no hay propuesta de IA ni comunicación. |
| `gestion-administrativa` | Tareas administrativas creadas por humanos; sin propuesta de IA que supervisar. |
| `tramitacion-derivacion` | Avance de fases por administración (humano); la parte con IA de ese circuito ya cuenta vía `priorizacion-derivacion`. |
| `retorno-informe` | Registro del retorno del informe (humano). |
| `constantes-planta` | Entrada manual de constantes (humano); la parte IA de planta cuenta vía `deteccion-deterioro`. |

---

## 5 · Encaje y siguientes pasos (si se aprueba)

- **Dónde vive**: extensión nueva `calidad` (rol propio, panel propio),
  mismo patrón de montaje que las seis existentes; el cálculo de
  `CifraAuditable` en el núcleo (`nucleo/indicadores/`), con tests unitarios
  del invariante `valor === ids.length`, del umbral y de los estados A/B.
- **Orden de obras**: D-38 (decisión en el AuditEvent) → G-27 (auditar
  bloqueos) → núcleo de indicadores → extensión/panel. El panel sin D-38 y
  G-27 solo podría mostrar el indicador 3 a medias y ninguno de los otros
  dos con honestidad.
- **Nada de esto está aplicado**: GAPS/DECISIONES intactos; textos exactos
  propuestos en `PROPUESTAS_PARA_REVISAR.md`.
