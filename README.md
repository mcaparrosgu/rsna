# RSNA — núcleo FHIR con extensiones de IA por rol (prototipo)

**La IA propone; el profesional firma.** Prototipo construido a partir del Mapa Maestro RSNA y del diseño "Extensiones IA CAP".

## Arrancar
```bash
npm install
npm run dev      # abre http://localhost:5173
npm run build    # verifica tipos y construye la PWA
```

> **Si ya usaste una versión anterior en este navegador**: pulsa «Reiniciar datos de demostración» en la pantalla de entrada para cargar la semilla nueva (planta, agenda, roles).

## Probar la demo (4 roles, ~6 minutos)
1. Entra como **Dra. Laia Vendrell** (médico de familia). Solo se carga su extensión. Elige tu **tema de color** en el pie del menú (se guarda por perfil; «Noche» para turnos con poca luz).
2. **Inicio**: agenda de hoy (paciente, identificador, tipo de visita), calendario interactivo y los dos bloques de tareas con casilla y fecha límite.
3. **Consulta**: con consentimiento verificado la escucha ARRANCA SOLA (desmarcable); pega el texto de ejemplo → «Generar borrador» → prueba «Descartar borrador…» (pide doble confirmación) → firma. En los avisos CDSS prueba las tres respuestas: «Mantener pauta» (reaparece), «Retirar de la prescripción», «Tratamiento crónico» (se silencia, reversible desde la propia consulta y visible en **Medicación**).
4. **Historial clínico**: resumen sintetizado por ámbitos (estructura IPS) y cronología con un color por rol. **Documentos y trámites**: informes, peticiones y el justificante simplificado.
5. En **Derivaciones**, firma un volante («Firmar y enviar derivación»): se adjunta el volante ENRIQUECIDO desde la HC y se abre el hilo de seguimiento.
6. Cierra sesión y entra como **Adm. Sofía Peña** (administración · Ext. 3): en **Tramitación**, revisa la calidad del volante, avanza fases (enviada → confirmada → citada → atendida) y en **Retorno de informes** registra el informe del especialista → el ciclo se cierra y el médico recibe el aviso en su bandeja.
7. Entra como **Enf. Marc Soler** (enfermería AP): en **Monitorización**, registra un peso de 82.5 para Antoni Pujol → salta la alerta (regla IC abierta) → valídala.
8. Entra como **Enf. Aina Bosch** (enfermería hospitalaria · Ext. 4): en **Planta**, mira el NEWS2 de cada cama; registra a Josep (302-A) FR 26, SpO₂ 91 y ACVPU V → banda alta → valida la alerta. En **Relevo de turno**, genera el briefing (borrador→firma) y deja un relevo al turno entrante. En **Notas (scribe)**, la misma pieza de documentación por voz que el médico.
9. Pestaña **Auditoría** (en todos los roles): todo lo anterior está registrado, incluida cada decisión humana sobre cada propuesta de IA.

## Documentos
- `ARQUITECTURA.md` · `DECISIONES.md` · `GAPS.md` · `BACKLOG_EXTENSIONES.md`
- `supervision-normativas/SUPERVISION_NORMATIVA.md`

Datos 100% ficticios. Sin recursos de terceros (funciona sin internet una vez cargada).
