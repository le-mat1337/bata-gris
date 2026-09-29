# Transición cloud a voice.v1

Operación autorizada para el entorno de pruebas. No es un reset reutilizable ni un seed automático al desplegar.

1. Aplicar las migraciones pendientes de registro y `202609280003_voice_deployment_support`.
2. Promover la página temporal de mantenimiento y activar `deployment_private.voice_rollout.maintenance`.
3. Ejecutar `reset.sql` por MCP. Exige el inventario aprobado (8 médicos, 28 pacientes, 36 consultas), guarda el checkpoint privado, conserva 11 fichas y rechaza una segunda ejecución.
4. Aplicar las trece migraciones de voz. Verificar SQL e historial de cada migración; el MCP asigna versiones que deben alinearse explícitamente.
5. `node scripts/deploy-voice/generate-seed.mjs` genera SQL en `/tmp/cloud-voice-seed.sql`, sin conexión remota. Ejecutarlo por MCP solo después del reset. Una repetición conserva todos los cambios posteriores del usuario y comprueba que existan las 30 consultas del manifiesto.
6. Configurar y desplegar el worker; habilitar `allow_demo` para verificar con la cuenta demo mientras el resto sigue bloqueado. El operador SQL no está sujeto a ese bloqueo; el worker puede completar trabajos sin exposición pública.
7. Las dos consultas `realAi` del manifiesto se regeneran con el proveedor real usando `amend`, `generate`, `save` y `finalize`. La salida se revisa con fines de prueba, se conserva como original IA y no equivale a validación médica real. El audio sintético usado en una se elimina al finalizar.
8. Ejecutar `verify.sql`, revisar cron, RLS, historial y PDF. Promover la web preparada y desactivar `maintenance`/`allow_demo`, dejando `finished_at`.

`rehearse.mjs` funciona exclusivamente en una instancia nueva, desechable, en localhost:55622 con las migraciones anteriores a voz instaladas. No ejecutar en las bases de desarrollo habituales. El ensayo cubre rechazo de consultas antiguas, conservación, conteos, seed repetido y las seis suites SQL actuales.

El checkpoint privado contiene fichas administrativas originales, cuentas médicas y hashes de credenciales para comparación; no contiene transcripciones ni consultas anteriores. No está expuesto al API y ningún rol de aplicación tiene acceso. No imprimirlo ni incluirlo en Git. La retención de esa copia queda limitada al entorno de pruebas; eliminarla antes de admitir datos reales.

Las fechas clínicas del seed son simuladas. Los ajustes de timestamps y snapshots se realizan dentro de la transacción inicial, antes de publicar la demo. Después se utilizan exclusivamente los comandos versionados para editarla.
