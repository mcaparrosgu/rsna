# RSNA — Núcleo FHIR con extensiones de IA por rol

Prototipo de arquitectura de historia clínica unificada que integra
inteligencia artificial como auxiliar clínico, construido sobre el estándar
**FHIR** (Fast Healthcare Interoperability Resources).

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
sobre el cuidado del paciente.

## Estructura del proyecto

- `ARQUITECTURA.md` — diseño técnico del núcleo FHIR y las extensiones
- `DECISIONES.md` — decisiones de diseño tomadas y su justificación
- `GAPS.md` — huecos o limitaciones conocidas del prototipo
- `BACKLOG_EXTENSIONS.md` — extensiones futuras planeadas por rol
- `supervision-normativas/SUPERVISION_NORMATIVA.md` — supervisión respecto a
  normativa sanitaria aplicable

## Estado del proyecto

Prototipo en desarrollo. Datos 100 % ficticios — sin recursos de terceros,
funciona sin conexión a internet una vez cargado.

## Sobre este proyecto

RSNA es un proyecto personal que explora cómo la IA puede integrarse de forma segura y
útil en flujos de trabajo clínicos reales.
