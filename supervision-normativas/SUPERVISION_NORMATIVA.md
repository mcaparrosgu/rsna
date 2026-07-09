# Supervisión normativas — requisitos de supervisión y cumplimiento por función

> Esta es la capa anunciada en la conversación anterior: las funciones **1 y 5 de la Extensión 1** y **2 y 3 de la Extensión 2** son las de mayor riesgo normativo (priorizar el acceso a un servicio y comunicar resultados = probable "alto riesgo" del AI Act, y SaMD si el criterio es clínico). Aquí se desarrolla función a función.
>
> **Aviso honesto:** esto es un análisis de trabajo para diseñar el producto, hecho sobre el § NORMATIVA del Mapa Maestro y el marco normativo del proyecto. No es un dictamen jurídico — antes de tocar datos reales o presentar RSNA a un centro, este documento debe revisarlo un DPD (delegado de protección de datos) y asesoría jurídica especializada. La propia documentación del proyecto avisa: las normas del AI Act están en pleno despliegue, **reverificar antes de invertir**. Fecha crítica citada por el mapa: **2 de agosto de 2026** (mayoría de obligaciones de alto riesgo) — es decir, *el mes que viene* respecto a la fecha de esta sesión.

## 0. Marco común (aplica a todas las funciones)

| Norma | Obligación transversal | Cómo la implementa ya el prototipo | Qué falta para producción |
|---|---|---|---|
| **RGPD art. 9 + LOPDGDD** | Datos de salud = categoría especial: base legal explícita, minimización, DPIA obligatoria si hay perfilado | Consentimientos modelados como recurso `Consent`; las funciones se **bloquean** sin consentimiento activo (scribe y comunicaciones lo demuestran) | DPIA formal por función; registro de actividades de tratamiento; DPD designado; base legal por tratamiento (no todo es consentimiento: la asistencial puede apoyarse en art. 9.2.h) |
| **Ley 41/2002** | La responsabilidad clínica es siempre del profesional; la HC es del paciente | Regla estructural: nada pasa de borrador a definitivo sin firma humana (`docStatus`, `intent`, extensión `decision-humana`) | Procedimiento escrito de asignación de responsabilidad por función; acceso del paciente a su HC (rol paciente, N-1) |
| **AI Act art. 12 (registro)** | Trazabilidad automática de eventos durante el funcionamiento | `AuditEvent` en cada acción relevante, incluida la decisión humana sobre cada propuesta (aceptada/editada/rechazada) | Retención definida, sellado/inmutabilidad de logs, exportación para auditoría externa |
| **AI Act art. 13 (transparencia)** | El desplegador debe poder entender e interpretar la salida | Toda sugerencia lleva su "porqué" y su fuente (tarjetas CDSS, priorización explicada, umbral citado) | Instrucciones de uso formales, límites conocidos del sistema, métricas de rendimiento documentadas |
| **AI Act art. 14 (supervisión humana)** | Supervisión efectiva, con capacidad real de ignorar/revertir la salida | Botones de rechazar/editar en cada propuesta; el rechazo es tan fácil como la aceptación; la re-priorización exige motivo | Formación documentada de los usuarios; medición del "automation bias" (¿% de aceptaciones sin edición? — el dato ya se recoge) |
| **MDR (SaMD)** | Software con finalidad médica (diagnóstico/tratamiento/predicción clínica) = producto sanitario → marcado CE | El prototipo evita reclamar finalidad diagnóstica: motores deterministas con fuentes clínicas abiertas y decisión siempre humana | Calificación formal función a función (ver abajo): si una función "es" SaMD, clase (probable IIa/IIb según regla 11), sistema de gestión de calidad, evaluación clínica |
| **Arquitectura (§ NORMATIVA)** | On-premise / federated; los datos no salen del entorno | PWA sin recursos de terceros (D-11); pasarela `ia` como único punto de salida posible | Despliegue real on-premise; cifrado en reposo/tránsito; gestión de accesos corporativa |

## 1. Funciones de MAYOR riesgo (desarrollo completo)

### 1.A · Ext. 1, función 1 — Derivaciones con priorización automática (A-06-5)

**Por qué es de las más delicadas:** prioriza el **acceso de personas a un servicio público esencial**. Eso apunta directamente al Anexo III del AI Act (sistemas que deciden o influyen materialmente en el acceso a servicios esenciales) → **tratar como alto riesgo** salvo dictamen en contra. Si además el criterio de priorización es clínico (predicción de gravedad), roza la definición de **SaMD** (regla 11 MDR: software que aporta información para decisiones con fines diagnósticos/terapéuticos → clase IIa mínimo).

**Requisitos de supervisión que el diseño ya incorpora y debe mantener SIEMPRE:**
1. La prioridad sugerida **nunca entra en la lista sin firma** del médico (proposal → order solo por acción humana).
2. La sugerencia es **explicable en el punto de decisión**: cada criterio que suma se muestra ("porqué"), no hay puntuación opaca — el contraejemplo documentado en el propio mapa es el sistema del INSS (PV-8-5): opacidad = desconfianza y probable ilegalidad sobrevenida.
3. **Editable a la baja y al alza** con el mismo esfuerzo (sin fricción asimétrica que empuje a aceptar).
4. **Re-priorización solo con autorización + motivo obligatorio + AuditEvent** (ya implementado).
5. Registro permanente de la tasa aceptada/editada/rechazada por profesional y global → indicador de supervisión humana efectiva y de deriva del modelo.

**Pendiente para producción:** DPIA específica (perfilado de pacientes); análisis de **sesgo** (¿la puntuación penaliza indirectamente por edad, código postal, idioma?) con datos representativos; validación clínica de la escala con el hospital receptor; decisión formal SaMD sí/no con asesoría regulatoria; documentación técnica del Anexo IV del AI Act; registro en la base de datos de la UE si se confirma alto riesgo.

### 1.B · Ext. 1, función 5 — Comunicación de resultados normales por agente de IA

**Riesgos propios:** (a) comunicar un resultado a la persona equivocada = brecha de categoría especial (RGPD); (b) clasificar como "normal" algo que no lo es = daño clínico → si el criterio "normal" lo decide un algoritmo, es **función SaMD**; (c) interacción persona-máquina: el AI Act exige **transparencia de que se habla con una IA** (obligación de información, art. 50).

**Requisitos que el diseño ya incorpora:**
1. **Doble llave previa:** consentimiento activo del canal (`Consent`) **y** verificación de identidad — sin ambas, el circuito se bloquea (demostrado con el paciente de demo sin consentimiento).
2. El criterio "normal" debe venir **respaldado por el flujo clínico validado** (en el prototipo: la anotación del laboratorio "dentro de rango"), nunca inferido por la IA de comunicación. La IA comunica; **no interpreta**.
3. Registro `Communication` completo (qué, cuándo, canal, consentimiento citado) + AuditEvent.
4. Escalada humana: cualquier duda del paciente fuera del guion → cita/llamada humana, jamás improvisación del agente.

**Pendiente:** identidad real (pregunta 1 de DECISIONES); aviso explícito "le atiende un sistema automático" en el guion del canal de voz; prueba de accesibilidad de los canales (PARTE VI del mapa); política de reintentos y de fallo (si no se localiza al paciente, ¿quién y cuándo lo asume en persona?); DPIA del canal (WhatsApp implica encargado de tratamiento fuera del entorno → puede ser directamente inviable on-premise: valorar SMS/llamada propia).

### 1.C · Ext. 2, función 2 — Gestión de alertas RPM

**Naturaleza:** detección de deterioro con umbrales sobre constantes = **función clínica**. Con umbrales fijos publicados (NEWS2) y validación humana obligatoria se minimiza el riesgo, pero la calificación SaMD es probable en cuanto el sistema *predice* (no solo compara con umbral) — la línea entre "regla" y "modelo" es exactamente donde está anclado B-05-3 (predicción de ingreso), que por eso quedó como fase posterior.

**Requisitos que el diseño ya incorpora:**
1. Ninguna alerta interviene sola: crea `Task` que **enfermería valida** (aceptar → intervención elegida por la profesional; descartar → queda auditado como valorado).
2. Umbral y fuente **visibles en la alerta** (NEWS2 / regla IC / ADA) — explicabilidad en el punto de uso.
3. Los dos caminos (validar y descartar) cuestan lo mismo: sin sesgo de fricción.
4. Aviso al paciente solo tras decisión humana.

**Pendiente:** gestión de la **fatiga de alarmas** (el mapa la documenta: 70-90% de alertas ignoradas si hay exceso — B-05-4/D-10-2): medir tasa de descartes y recalibrar umbrales por paciente con el equipo clínico; plan de contingencia si el canal de datos cae (¿silencio = estable o = sin datos? La interfaz debe distinguirlo); calibración de dispositivos de origen (IoMT con marcado CE propio).

### 1.D · Ext. 2, función 3 — Comunicación automática a crónicos estables

Hereda **todo 1.B** más un riesgo específico: "estable" es un juicio **longitudinal** (tendencia), no un valor puntual. Requisito adicional: la condición de candidato debe exigir (i) últimos datos en rango, (ii) **cero alertas abiertas**, y (iii) ventana mínima de datos recientes — las dos primeras ya están implementadas; la tercera queda pendiente de definir con enfermería (¿cuántos días sin datos invalidan el "estable"?). Periodicidad máxima de comunicaciones automáticas pactada con el paciente (no convertir la tranquilidad en ruido).

## 2. Resto de funciones (clasificación breve)

| Función | Riesgo AI Act (juicio de trabajo) | ¿SaMD? | Claves de supervisión |
|---|---|---|---|
| Scribe A-06-1 | Limitado/medio (no decide acceso ni diagnóstico) | Probablemente no, si solo documenta; **sí** si sugiere diagnóstico/códigos con finalidad clínica → mantener los códigos CIE como "sugerencia a revisar" y medir ediciones | Consentimiento de grabación previo (implementado); el audio no se conserva tras generar el borrador (política pendiente de fijar por escrito); firma con decisión registrada |
| Briefing A-06-2 | Limitado (agrega, no infiere) | No | Riesgo real: **omisión** (que falte algo de la HC). Aviso permanente "no sustituye la HC completa" (implementado) |
| CDSS A-06-3 | Alto riesgo probable (apoyo a decisión clínica) | **Sí probable** (regla 11 MDR) cuando pase de reglas demo a motor real | Tarjetas nunca ejecutan; fuente citada; lista declarada como no exhaustiva; en producción: base de conocimiento mantenida y versionada, gestión de calidad |
| Citas f.2 | Mínimo | No | Editable por el paciente; confirmación humana implementada |
| Documentos f.3 | Limitado | No | Confirmación obligatoria del dato dudoso antes de firmar (implementado) |
| Tareas f.4 | Mínimo | No | Trazabilidad Task + auditoría (implementado) |
| Visitas evitables f.6 | Limitado→medio (puede reducir acceso presencial si se aplica mal) | No | Solo sugerencia al médico; nunca cancela ni deniega visitas; medir falsos positivos |
| RPM entrada f.1 (Ext. 2) | Limitado (captura de datos) | Dispositivos de origen: CE propio | Canal etiquetado por dato (implementado); calidad del dato de origen pendiente |

## 3. Los tres indicadores que RSNA ya puede medir desde el día 1

1. **Tasa de decisión humana** por función (aceptada / editada / rechazada) — sale de los `AuditEvent` existentes. Si la tasa de "aceptada sin editar" se acerca a 100%, sospecha de *automation bias*: la supervisión humana ha dejado de ser efectiva (art. 14).
2. **Tasa de bloqueo por consentimiento/identidad** — cuántas comunicaciones no salieron por falta de base legal (prueba de que las guardas funcionan).
3. **Tasa de descarte de alertas RPM** — el termómetro de la fatiga de alarmas y de la calibración de umbrales.

## 4. Calendario que condiciona el proyecto (del propio mapa)

- Feb 2025: prohibiciones + alfabetización IA (ya en vigor).
- Ago 2025: obligaciones GPAI (ya en vigor).
- Feb 2026: guías de clasificación de alto riesgo (ya publicadas → **verificar la clasificación de 1.A y 1.C contra esas guías antes de nada**).
- **2 Ago 2026: mayoría de obligaciones de alto riesgo** — cualquier piloto con datos reales posterior a esa fecha debe nacer ya conforme.
