# Despliegue de hospitales y agenda

Operación explícita para el proyecto de pruebas `itavjlvzomeeuvpndths`. Ningún script se ejecuta durante el build o el inicio de la aplicación. No reutilizar el reset ni el seed del despliegue de voz.

1. Verificar build, lint, `check-calendar-unit.mjs`, `check-hospitals.mjs` y `check-calendar-browser.mjs` en local.
2. Preparar un despliegue de producción con `vercel deploy --prod --skip-domain` y una página independiente de mantenimiento con respuesta 503. Verificar las variables públicas de Supabase; no imprimir variables privadas.
3. Aplicar por MCP `202609290014_hospital_rollout_guard.sql`. Comprobar su SQL e igualar la versión del historial con el archivo local.
4. Promover mantenimiento y activar `deployment_private.voice_rollout.maintenance`, con `allow_demo=false`. Esperar a que no haya trabajos de voz pendientes y ejecutar `checkpoint.sql` por MCP una sola vez.
5. Aplicar por MCP, en orden, `202609300001` a `202609300008`. La última completa el bloqueo en las tablas nuevas. Verificar el MD5 del SQL almacenado en el historial antes de alinear cada versión.
6. Ejecutar `verify-preservation.sql`. La asociación inicial incrementa exactamente una vez `patients.admin_version` mediante su trigger existente; la comprobación contempla ese incremento y compara todos los demás datos originales.
7. Renombrar el hospital ya generado para la cuenta médica de prueba. Crear la secretaria mediante Auth Admin y su pertenencia mediante una transacción SQL del operador. Verificar cualquier cuenta existente antes de reutilizarla; no cambiar contraseñas de cuentas previas ni trasladar pertenencias.
8. Habilitar exclusivamente las cuentas de prueba en `deployment_private.hospital_rollout.allowed_users`, con `allow_demo=true`. Generar sesiones sin enviar emails y verificar el despliegue preparado.
9. Promover la web compatible, desactivar mantenimiento y las excepciones de pruebas, y repetir la verificación de lectura sobre el dominio definitivo. Revisar cron, worker y errores de aplicación.

`cloud.mjs` requiere `--confirm-cloud-hospitals` y los archivos temporales privados `/tmp/hospitals-production.env`, `/tmp/hospitals-public.json`, `/tmp/hospitals-secretary.env`. Los accesos y sesiones temporales se guardan con permisos 0600, nunca en el repositorio. Los comandos disponibles son `inspect`, `create-secretary` y `sessions`; `inspect` usa las URLs concretas del despliegue autorizado y debe actualizarse antes de otra operación.

`verify-cloud.mjs --confirm-cloud-hospitals` comprueba ambos roles y el aislamiento con una tercera cuenta. Crea una apertura temporal, reserva y reprograma un turno ficticio, lo cancela y elimina la apertura al terminar. Conserva la auditoría. `--read-only` omite las escrituras de agenda; `HOSPITAL_CLOUD_BASE` selecciona el dominio a verificar.

El checkpoint privado guarda identificadores y fingerprints de las filas originales y credenciales, sin texto clínico ni contraseñas. Si falla un paso durante el corte, mantener mantenimiento y corregir hacia adelante; no promover una web incompatible ni reabrir antes de completar las verificaciones.
