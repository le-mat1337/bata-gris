# Pruebas y utilidades

El contrato vigente es `voice.v1`. Usar `check-voice.mjs`, `check-voice-browser.mjs`, `check-voice-context-browser.mjs`, `check-voice-provider.mjs`, `check-voice-worker.mjs`, `generate-voice-contracts.mjs` y `supabase/tests/voice_*.sql`. Instrucciones y requisitos en [consulta por voz](../docs/ux/VOICE_CONSULTATION.md).

`serve-voice-worker.mjs` configura el worker local. `reset-voice-local.mjs --confirm-fictitious` elimina datos clínicos ficticios locales y conserva las cuentas; no es una prueba ni debe ejecutarse sobre datos que se quieran conservar.

Los scripts UX, guided, single-record, continuidad y e2e-audio anteriores son artefactos históricos: usan contratos/endpoints retirados y no deben ejecutarse para verificar el circuito nuevo. Se conservan como evidencia de las etapas anteriores. Las utilidades de cuentas, pacientes y métricas requieren evaluar sus fixtures antes de reutilizarlas; no representan retrocompatibilidad clínica.

La prueba `check-voice-context-browser.mjs` usa producción en localhost:3121 y fixtures propios. Conserva consultas existentes y no pausa el worker compartido.

## Verificación visual

`check-consultation-progress.mjs` comprueba los estados de progreso y la ficha unificada: edición de nombre/nacimiento, foco, despliegue móvil, nombre largo, contraste y ausencia de duplicados. Usa el mismo servidor local y fixtures propios. `PROGRESS_OUTPUT=docs/ux/evidence/unified-patient-card` conserva la evidencia de esta iteración sin sobrescribir capturas anteriores.

`visual-test-server.mjs` sirve la compilación de producción en localhost:3121 usando exclusivamente el Supabase local. `check-visual-colors.mjs` crea y elimina sus fixtures propios, recorre las pantallas, captura anchos de 1440/1024/390/320 y verifica contraste con axe-core y cálculo de paleta/superficies. `VISUAL_OUTPUT=docs/ux/evidence/indigo` permite conservar evidencia por iteración. `VISUAL_STAGE=before` permite registrar la referencia antes de cambiar el código; el valor predeterminado es `after`.

Las filas administrativas ajenas al fixture se ocultan únicamente en el DOM de las capturas de administración. La prueba no modifica esas cuentas. Para conservar evidencias históricas del flujo por voz, usar `VOICE_CONTEXT_OUTPUT=docs/ux/evidence/visual-colors/voice node scripts/check-voice-context-browser.mjs`.

## Comparación de paletas

Con `visual-test-server.mjs` activo, `node scripts/preview-color-directions.mjs` genera una [galería A/B/C y referencia actual](../docs/ux/evidence/color-directions/index.html) sobre Inicio y Consulta, en escritorio y móvil. Usa las páginas reales con CSS temporal y fixtures propios locales. No modifica los estilos del producto. Instrucciones, referencias y límites en [la evidencia de esta iteración](../docs/ux/evidence/color-directions/README.md).
