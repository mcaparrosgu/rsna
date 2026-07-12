# RSNA — Núcleo FHIR con extensiones de IA por rol

Prototipo de arquitectura de historia clínica unificada que integra
inteligencia artificial como auxiliar clínico, construido sobre el estándar
**FHIR** (Fast Healthcare Interoperability Resources), a partir del Mapa
Maestro RSNA y del diseño "Extensiones IA CAP".

## ¿Qué problema resuelve?

El personal sanitario dedica una parte significativa de su tiempo a tareas
administrativas: redactar informes, rellenar historiales, transcribir lo
hablado en consulta. RSNA propone un sistema donde la IA actúa como
**auxiliar del profesional**, no como sustituto:

- Escucha la consulta y genera la documentación clínica automáticamente.
- Unifica la historia clínica (HC) en un núcleo común basado en FHIR.
- Se extiende con módulos específicos según el rol profesional (médico,
  enfermería, etc.).
- Incluye seguimiento de pacientes crónicos desde enfermería.

## Principio de diseño: la IA propone, el profesional decide

En todo el sistema, **ninguna decisión clínica la toma la IA de forma
autónoma**. El flujo de trabajo es siempre:

> La IA propone → el profesional revisa → el profesional firma

Esto aplica tanto a la documentación generada como a cualquier sugerencia
sobre el cuidado del paciente. Ningún recurso clínico pasa a estado
definitivo sin la firma de un usuario humano con rol autorizado, y toda
acción queda auditada (`AuditEvent`).

## Arrancar
```bash
npm install
npm run dev      # abre http://localhost:5173
npm run build    # verifica tipos y construye la PWA
npm test         # ejecuta la suite de tests automatizados (Vitest)
```

> **Si ya usaste una versión anterior en este navegador**: pulsa «Reiniciar datos de demostración» en la pantalla de entrada para cargar la semilla nueva (planta, agenda, roles).

## Probar la demo (6 roles, ~10 minutos)
1. Entra como **Dra. Laia Vendrell** (médico de familia). Solo se carga su extensión. Elige tu **tema de color** en el pie del menú (se guarda por perfil; «Noche» para turnos con poca luz).
2. **Inicio**: agenda de hoy (paciente, identificador, tipo de visita), calendario interactivo y los dos bloques de tareas con casilla y fecha límite.
3. **Consulta**: con consentimiento verificado la escucha ARRANCA SOLA (desmarcable); pega el texto de ejemplo → «Generar borrador» → prueba «Descartar borrador…» (pide doble confirmación) → firma. En los avisos CDSS prueba las tres respuestas: «Mantener pauta» (reaparece), «Retirar de la prescripción», «Tratamiento crónico» (se silencia, reversible desde la propia consulta y visible en **Medicación**).
4. **Historial clínico**: resumen sintetizado por ámbitos (estructura IPS) y cronología con un color por rol. **Documentos y trámites**: informes, peticiones y el justificante simplificado.
5. En **Derivaciones**, firma un volante («Firmar y enviar derivación»): se adjunta el volante ENRIQUECIDO desde la HC y se abre el hilo de seguimiento.
6. Cierra sesión y entra como **Adm. Sofía Peña** (administración · Ext. 3): en **Tramitación**, revisa la calidad del volante, avanza fases (enviada → confirmada → citada → atendida) y en **Retorno de informes** registra el informe del especialista → el ciclo se cierra y el médico recibe el aviso en su bandeja.
7. Entra como **Enf. Marc Soler** (enfermería AP): en **Monitorización**, registra un peso de 82.5 para Antoni Pujol → salta la alerta (regla IC abierta) → valídala.
8. Entra como **Enf. Aina Bosch** (enfermería hospitalaria · Ext. 4): en **Planta**, mira el NEWS2 de cada cama; registra a Josep (302-A) FR 26, SpO₂ 91 y ACVPU V → banda alta → valida la alerta. En **Relevo de turno**, genera el briefing (borrador→firma) y deja un relevo al turno entrante. En **Notas (scribe)**, la misma pieza de documentación por voz que el médico.
9. Entra como **Dr. Andreu Molins** (medicina interna · Ext. 5): en **Mis pacientes**, el dashboard integrado de cada ingresado (problemas CIE-10, medicación, constantes con NEWS2 y el **riesgo de reingreso LACE con su porqué desplegable**). En **Altas**, genera el borrador del informe de alta (estructura RD 1093/2010), edítalo y fírmalo: el ingreso se cierra, la cama queda libre (compruébalo volviendo a entrar como Aina Bosch) y medicina de familia recibe el aviso en su bandeja.
10. Entra como **Dr. Julen Etxeberria** (especialista · traumatología · Ext. 6): en **Interconsultas**, su bandeja llega con una interconsulta URGENTE del Dr. Molins (cola priorizada por urgencia y plazo); abre el **dossier automático**, escribe la respuesta y pulsa «Firmar respuesta» → estado «respondida», sin llamada telefónica. Crea una **nueva interconsulta** a cardiología: la IA compila el dossier y sugiere la prioridad con su porqué — la firmas tú. En **Mi especialidad**, la lista es abierta (elige del catálogo o escribe una nueva).
11. Entra como **Dra. Nuria Ferrer** (especialista · cardiología): responde la interconsulta que le acaba de llegar; después, como solicitante de otra ya respondida, pulsa «Dar por resuelta y archivar en la HC» → estado «cerrada» y el hilo completo queda como documento firmado en la historia del paciente. Sus pestañas **Mis pacientes** y **Altas** son las MISMAS pantallas de medicina interna (compartidas desde el núcleo, sin duplicar).
12. Pestaña **Auditoría** (en todos los roles): todo lo anterior está registrado, incluida cada decisión humana sobre cada propuesta de IA.

## Estructura del proyecto

- `ARQUITECTURA.md` — diseño técnico del núcleo FHIR y las extensiones
- `DECISIONES.md` — decisiones de diseño tomadas y su justificación
- `GAPS.md` — huecos o limitaciones conocidas del prototipo
- `BACKLOG_EXTENSIONES.md` — extensiones futuras planeadas por rol
- `TESTS.md` — qué cubre la suite de tests automatizados, cómo ejecutarla y
  huecos conocidos de cobertura
- `supervision-normativas/SUPERVISION_NORMATIVA.md` — supervisión respecto a
  normativa sanitaria aplicable

## Estado del proyecto

Prototipo en desarrollo. Datos 100 % ficticios — sin recursos de terceros,
funciona sin conexión a internet una vez cargado.

## Sobre este proyecto

RSNA es un proyecto personal que explora cómo la IA puede integrarse de forma segura y
útil en flujos de trabajo clínicos reales.
