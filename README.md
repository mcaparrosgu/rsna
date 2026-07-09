# RSNA — núcleo FHIR con extensiones de IA por rol (prototipo)

**La IA propone; el profesional firma.** Prototipo construido a partir del Mapa Maestro RSNA y del diseño "Extensiones IA CAP".

## Arrancar
```bash
npm install
npm run dev      # abre http://localhost:5173
npm run build    # verifica tipos y construye la PWA
```

## Probar la demo en 3 minutos
1. Entra como **Dra. Laia Vendrell** (médico de familia). Solo se carga su extensión.
2. Pestaña **Consulta**: pega el texto de ejemplo del scribe → "Generar borrador" → edita algo → "Revisar y firmar". Observa cómo las acciones detectadas (derivación, cita, justificante) aparecen como propuestas en **Derivaciones** y **Gestión**.
3. En **Derivaciones**, marca criterios → mira la prioridad sugerida y su porqué → firma el volante → prueba la re-priorización (exige motivo).
4. Cierra sesión y entra como **Enf. Marc Soler**: extensión distinta. En **Monitorización**, registra un peso de 82.5 para Antoni Pujol → salta la alerta (regla IC abierta) → valídala y programa la intervención.
5. Pestaña **Auditoría** (en ambos roles): todo lo anterior está registrado, incluida cada decisión humana sobre cada propuesta de IA.

## Documentos
- `ARQUITECTURA.md` · `DECISIONES.md` · `GAPS.md` · `BACKLOG_EXTENSIONES.md`
- `supervision-normativas/SUPERVISION_NORMATIVA.md`

Datos 100% ficticios. Sin recursos de terceros (funciona sin internet una vez cargada).
