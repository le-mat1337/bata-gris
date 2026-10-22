# Pruebas y utilidades

Demo persistente de hospital: `node scripts/seed-hospital-demo.mjs` prepara cuentas y datos locales sin reset; `node scripts/serve-hospital-demo.mjs` sirve la aplicación en localhost:3125 y `npm run voice:worker` habilita el worker local. Credenciales/progreso en `.env.hospital-demo.json` (privado, ignorado por Git). Recorrido y reinicio en [QA de secretaría y turnos](../docs/QA_SECRETARIA_TURNOS.md). `node scripts/check-hospital-demo.mjs` verifica ambas sesiones y el calendario de la demo en modo de solo lectura.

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

### Hospitales, secretaría y turnos

- `node scripts/check-hospitals.mjs`: requiere PostgreSQL local en `127.0.0.1:55322`. Aplica migraciones hospitalarias pendientes dentro de una transacción, ejecuta fixtures SQL y revierte todo. Verifica aislamiento, RPC y RLS, invitaciones de secretaría, snapshots compartidos, correcciones privadas, idempotencia, superposiciones, sobreturnos, reasignación, solicitudes y cierre operativo.
- `node scripts/serve-hospitals-local.mjs`: sirve el build en `127.0.0.1:3125` usando exclusivamente las credenciales de `/tmp/batagris-supabase-status.json`. Requiere build y migraciones aplicadas en local.
- `node scripts/check-calendar-browser.mjs` (también disponible desde `check-hospitals-browser.mjs`): Chromium local, calendario día/semana/mes, columnas por médico, zona horaria, sesiones independientes de médico y secretaría, ficha administrativa, reserva con respuesta perdida y recuperación, carrera real por un hueco, actualización automática, llegada sin turno, atención con documento pendiente y móvil de 390 px. `PLAYWRIGHT_MODULE` permite indicar el módulo instalado. Las capturas de prueba se guardan en `/tmp/calendar-*.png`.

El ensayo de navegador crea un hospital y cuentas ficticias de identificadores aleatorios. Al terminar retira sus reservas y desactiva ese hospital y sus perfiles, conservando los registros clínicos sujetos a restricciones históricas. No usar estos scripts contra una base remota. La prueba no llama a proveedores de IA ni envía mensajes a pacientes.

`node scripts/check-calendar-unit.mjs` verifica límites de fechas, zona horaria, rangos de semana/mes y prioridad visual de bloqueos; requiere Node con soporte de TypeScript nativo.

## Cuidado: CU-01 y CU-02

`node scripts/serve-care-local.mjs build` y `start` usan el Supabase local de `/tmp/batagris-supabase-status.json`, deshabilitan claves pagas y sirven en `127.0.0.1:3125`. Requieren las migraciones de cuidado instaladas; no aplican cambios remotos ni hacen reset.

- `node scripts/check-care-instructions.mjs` (`npm run test:care:instructions`): contratos estrictos, fechas, frecuencia, datos desconocidos, origen de peticiones y validación real JPEG/PNG/PDF.
- `node scripts/generate-care-instruction-contracts.mjs --check`: comprueba el JSON Schema SQL generado desde Zod, sin llamadas de IA.
- `node scripts/check-care-instructions-sql.mjs` (`npm run test:care:instructions:sql`): RPC, RLS, versiones, autoría, permisos de archivos y revocación, con rollback. Rechaza Postgres remoto.
- `node scripts/check-care-instructions-browser.mjs` (`npm run test:care:instructions:browser`): Auth/Postgres/Storage reales, dos hospitales con homónimos y varias cuentas, recorrido revisado, mantenimiento, archivos, conflictos y sondeo. Exige API local 55321 y aplicación loopback. Chromium, Playwright (`PLAYWRIGHT_MODULE`) y axe-core; no conecta proveedores externos.
- `node scripts/capture-care-instructions-prototype.mjs`: recorre el HTML original aislado, conexiones bloqueadas y datos ficticios, anchos 320/390/1440. No toca el backend del prototipo.
- `node scripts/check-care-instructions-visual.mjs` (`npm run test:care:instructions:visual`): usa las fixtures CU-02 y capturas originales para comparar métricas y verificar teclado/foco y galería local. No guarda registros; ejecutar después de la suite integral y la captura del original.

La evidencia CU-02 va a `docs/cuidador/evidence/cu-02/`; credenciales de fixtures únicamente a `/tmp/cu02-fixtures.json` (`0600`). Cada ejecución crea fixtures propias y conserva su historia. Los scripts `check-care-access-browser.mjs` y `check-care-access-regression.mjs` aceptan `CARE_EVIDENCE_OUT` para guardar una nueva regresión sin sobrescribir CU-01; ejecutar en ese orden. [Comandos, resultados y recorrido manual](../docs/cuidador/evidence/cu-02/README.md).

`node scripts/check-care-public.mjs` comprueba ingreso, fuentes y denegación de rutas de cuidado sin sesión contra localhost. Para verificar una publicación autorizada, `node scripts/check-care-public.mjs --cloud` habilita exclusivamente `https://batagris.vercel.app`; no crea cuentas, vínculos, archivos ni registros. Su evidencia va a `docs/cuidador/evidence/cu-02/production/`. `CARE_PUBLIC_OUTPUT` permite otro destino. Las pruebas autenticadas con fixtures siguen limitadas al entorno local.

## Rework UX/UI

Herramientas del [rework integral](../docs/ux/rework/README.md). Todas usan solo Supabase local y datos ficticios; no llaman a proveedores.

- `capture-rework-before.mjs`: relevamiento del lado médico sobre `visual-test-server.mjs` (3121). Crea y elimina sus fixtures; la agenda usa la demo de `seed-hospital-demo.mjs` en solo lectura. `--only=<vista>` recaptura una vista y conserva el resto del registro; `--stage=after` agrega axe.
- `capture-rework-before-care.mjs`: relevamiento del portal de cuidado sobre `serve-care-local.mjs start` (3125). `--fresh` regenera las cuentas ficticias de `fixtures-locales.mjs` y sus datos, escribiendo en la base local.
- `capture-rework-mockups.mjs`: captura las maquetas "después" a 1440 y 390.
- `build-rework-css.mjs`: compila `docs/ux/rework/mockups/_rework.css` (Tailwind del producto más los tokens propuestos).
- `build-rework-index.mjs`: genera `index.html`, `relevamiento.html`, `manifest.json` e `INVENTARIO.md` desde los mockups y las capturas.
- `check-rework-l0.mjs`: verifica en el navegador lo aprobado en L0 (fuente, prioridad, guardado, diagnóstico, confirmaciones con retorno de foco, vocabulario y desborde). Requiere 3121 y 3125; fixtures propios.
- `check-rework-l1.mjs`: verifica el shell, el acceso y el perfil de L1 (encabezado fijo, «Nueva consulta», «Más» en móvil, barra de contexto en la consulta, «volver» al origen, ingreso sin recarga, requisitos de contraseña, perfil sin salir, primer ingreso, cuenta sin perfil, Administración, error al salir y desborde), con axe en las pantallas nuevas. Requiere 3121; crea y elimina sus cuentas `rework-l1-*`.
- `check-rework-l2.mjs`: verifica Inicio y pacientes de L2 (un solo «Nueva consulta», filas con acción de texto, DNI con puntos y búsqueda que los quita, seguimiento en panel, primera vez, vista rápida en panel con foco devuelto, edición en segunda capa, filtros sin resultados, alta completa en una página con resumen de errores, documento repetido y ficha separada confirmada, fecha día/mes/año, ficha sin identificador a la vista, historial filtrable, volver al origen, resúmenes del cuidado con y sin acceso, alta breve sin duplicar pacientes y secretaría), con axe y sin desborde a 390 y 320 px. Requiere 3121; crea y elimina sus cuentas `rework-l2-*` y dos hospitales ficticios.
- `check-rework-l3.mjs`: verifica la consulta de L3 (Consultas con filtros con cantidad, DNI con puntos, «Continuar» o «Ver» y PDF según estado, sin resultados con salida; elegir paciente marca la fila y la consulta se crea solo con «Iniciar consulta con …»; grabación con pasos, consentimiento, privacidad, pausa, interrupción y recuperación; preparación sin barra inventada y «No pudimos preparar el documento»; revisión con índice, «Propuesta de IA» que pasa a «Editado», aviso de la IA, descartados contraídos, tratamiento del médico destacado y motivo del bloqueo en la barra; confirmada con versión, autor y próximo control en día/mes/año; corrección; entregas al cuidado sin identificadores internos; consulta de otro profesional dentro de la app y en solo lectura), con axe y sin desborde a 1440 y 390 px. Simula la propuesta de IA copiando el documento en `voice_sessions.ai_output` del fixture. Requiere 3121; crea y elimina sus cuentas `rework-l3-*` y un hospital ficticio. `--out=<dir>` elige la carpeta de evidencia.
- `check-rework-l4.mjs`: verifica Agenda, Métricas y Administración de L4 (pestañas con teclado, turnos con hora, paciente y estado escrito, columnas y lista de médicos para secretaría, turno con «Qué sigue» y motivo sin información clínica, nuevo turno con fecha día/mes/año y horarios libres como botones, recepción por estado con la acción en la fila, controles con plazo en palabras, horarios y ausencias en pestañas; Métricas sin franja con prioridad, «Cómo se cuenta», Personalizar en panel, registros con paciente y DNI y un aviso sin datos; Administración en secciones con Personal, Uso, Hospitales y Cuidado, `/admin?range=` hacia Uso y 404 para quien no administra), con axe a 1440 y 390 px. Requiere 3121; crea y elimina sus cuentas `rework-l4-*`, un hospital ficticio, turnos de hoy desde las 22:00 (correrlo antes de esa hora) y un control pendiente. `--out=<dir>` elige la carpeta de evidencia.

`check-voice-browser.mjs`, `check-metrics-browser.mjs`, `check-consultation-directory.mjs` y `check-patient-workspace.mjs` aceptan `VOICE_OUTPUT`, `METRICS_OUTPUT`, `DIRECTORY_OUTPUT` y `PATIENT_WORKSPACE_OUTPUT` para no sobrescribir evidencia histórica. Al 21/10/2026 fallan antes de llegar a la interfaz por fixtures o rutas retiradas; ver la [evidencia de L0](../docs/ux/evidence/rework-L0-fundamentos/README.md).
