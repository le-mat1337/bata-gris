# Registro único — record.v1

Implementación de la simplificación aprobada el 28/09/2026. Prototipo para casos ficticios; no constituye validación clínica ni normativa.

## Recorrido

- Atender desde un resultado del selector. Alta breve coordinada e idempotente: nombre, apellido o excepción, y documento válido o nacimiento. Contacto y cobertura quedan pendientes; no se convierten en declaraciones negativas. Las coincidencias documentales requieren resolución explícita.
- Un editor canónico: la nota escrita se analiza directamente. Autosave en servidor tras 1,2 segundos sin editar o 15 segundos de edición continua. No usa el endpoint de resumen confirmado. Dejar pendiente comprueba el guardado sin depender de IA o antecedentes.
- IA obligatoria con propuestas, alertas del caso, preguntas y limitaciones. Incorporar transfiere en una acción; los diferenciales exigen estado médico. Las propuestas no incorporadas quedan fuera del registro, sin rechazo ficticio. Alertas requieren corrección declarada, evaluación o motivo para mantener. Registrar evaluación agrega el texto al documento.
- Control y derivación condicionales. Control admite plazo o fecha; derivación pide destino y motivo. No se exigen diagnósticos definitivos, clasificación, decisiones negativas ni cita. El documento visible se confirma sin segunda pantalla.
- Historia y selección en el mismo panel, búsqueda sobre toda la historia autorizada y selección inicialmente vacía. Los antecedentes no se convierten en hallazgos de hoy. El texto conserva negaciones, datos no informados y no reevaluados. Edad calculada desde nacimiento con procedencia, sin enviar la ficha administrativa al proveedor.
- Consentimiento de captura explícito. Detener/preparar coordina transcripción y síntesis. El borrador de audio se incorpora solo tras revisión; nunca pisa texto escrito mientras llega. Audio y transcripción permanecen temporales, sin almacenamiento en el navegador ni persistencia de BataGris.
- Identificación pendiente con UUID propio. Asociación explícita y auditada a una ficha autorizada durante el trabajo; invalida la revisión. Una firma mantiene su identidad original.
- PDF solo del texto confirmado y las instantáneas de identidad/profesional. Indicaciones para pacientes seleccionadas desde ese documento, con el plan preseleccionado, descargables como texto. Siguiente paciente abre el selector. Valoración de IA, agenda, episodios y documentación complementaria disponibles después del cierre, sin bloquearlo. Sin correo ni reserva externa.

## Contratos y seguridad

`consultations.workflow_version` queda fijado al iniciar: `legacy` o `record.v1`. No hay conversión automática. Las consultas anteriores conservan sus nueve decisiones, capacidades, finalización y PDF.

`consultation_records` guarda documento, plan, fuentes, incorporaciones/resoluciones, capturas revisadas, versión y vencimiento. `record_revisions` conserva cada entrada analizada, fuentes, edad derivada, salida original, modelo y prompt. Las generaciones completadas son inmutables. El texto canónico se proyecta a `clinical_summary` exclusivamente al finalizar para lectores históricos, y a `doctor_validated_output` como `medical-record.v1`. No se fabrican nueve secciones ni diagnósticos estructurados desde prosa.

RPC y RLS verifican sesión activa, propietario, paciente, forma estricta, referencias, versión e idempotencia. Finalizar exige revisión completada de captura/fuentes vigentes, resolución de alertas y confirmación médica explícita. Editar texto o plan después del análisis no obliga a regenerar; se conserva la instantánea original. Incorporar captura, cambiar fuentes o asociar identidad exige nueva revisión.

Los comandos conservan huella de solicitud y versión aplicada, sin texto clínico adicional en operaciones. Repetir una operación con otro cuerpo se rechaza. Una respuesta perdida se comprueba con la misma operación. Los conflictos conservan texto local hasta elegir cargar la versión guardada. Se comparan contenidos independientemente del orden de claves JSONB.

El proveedor se invoca desde servidor. Completar la generación requiere `CLINICAL_VERIFICATION_SECRET`, verificado contra `clinical_runtime.verification_secret_hash`, además de sesión médica. El navegador no puede fabricar una respuesta IA mediante RPC. No se usa service role en rutas clínicas. Un intento en proceso tiene plazo de tres minutos: un reintento explícito posterior crea otra versión y rechaza respuestas tardías. Fallar IA no impide guardar.

Triggers impiden cambiar recorrido, firmar por endpoints anteriores o modificar una firma. Auditoría y eventos no contienen textos clínicos ni búsquedas. El contenido clínico está en tablas protegidas, separado de esos metadatos.

## Retención del prototipo

Siete días desde última edición guardada, máximo treinta desde inicio del ciclo; vencimiento visible. No se promete recuperación sin confirmación del servidor. No hay caché local de texto clínico.

`record_expire` elimina borrador y todas sus entradas/salidas IA al vencer. Conserva metadatos y exige iniciar explícitamente otro borrador vacío. `record-purge-expired` ejecuta `record_purge` cada cinco minutos; la lectura también aplica expiración. RLS oculta contenido vencido antes de la purga. El final y sus revisiones no vencen. Esta política no acredita que una historia clínica real pueda borrarse por denominarla borrador.

## Despliegue y rollback

1. Aplicar en orden `202609280001_single_record.sql` y `202609280002_record_contracts.sql`. Requieren las migraciones anteriores y `pg_cron`. El recorrido se instala **desactivado** y no reescribe documentos firmados.
2. Desplegar lectores y aplicación compatibles con ambos recorridos; verificar permisos, firma, PDF, limpieza y recuperación en el entorno objetivo.
3. Configurar un secreto server-only aleatorio de al menos 32 caracteres en `CLINICAL_VERIFICATION_SECRET` y su SHA-256 en `clinical_runtime.verification_secret_hash` mediante el procedimiento administrativo. Conservar el secreto existente si ya se usa para terminología; no imprimirlo. Configurar `OPENAI_API_KEY`.
4. Comprobar el job de purga y las pruebas antes de `update public.record_runtime set enabled=true where singleton`.
5. Rollback de activación: `update public.record_runtime set enabled=false where singleton`. Detiene nuevos inicios; las consultas existentes siguen guardándose, revisándose, finalizándose y leyéndose. Mantener las RPC y los lectores nuevos, sin revertir a una app que desconozca el contrato.

Activación independiente de capacidades antiguas. Este trabajo no publica ni activa producción. Las pruebas locales restauran activación y secreto.

### Activación local — 28/09/2026

Habilitado por solicitud del usuario en Supabase local (`127.0.0.1:55321`): `record_runtime.enabled=true`, con clave interna en `.env.local` y su hash correspondiente en la base. Las consultas nuevas usan `record.v1`; las existentes conservan su recorrido. Para verlo, recargar la aplicación local y comenzar una consulta nueva. Esta activación no cambia producción ni el valor inicial de las migraciones.

## Verificación reproducible

- `node scripts/generate-record-contracts.mjs --check`: paridad Zod/SQL, con comprobaciones semánticas adicionales en las RPC.
- `node scripts/check-single-record.mjs`: documento, estados diagnósticos, identidad, rechazo de transcripciones persistidas, igualdad JSONB y transporte del proveedor.
- `psql <base-local> -v ON_ERROR_STOP=1 -f supabase/tests/single_record.sql`: contratos, permisos, idempotencia, concurrencia, firma, alertas, atestación, referencias, expiración y rollback. Todo se revierte.
- Tras `npm run build`, iniciar `node scripts/record-test-server.mjs` y ejecutar `node scripts/check-single-record-browser.mjs`. Solo localhost, fixtures nuevos y limpieza propia. IA/transcripción/síntesis simuladas y micrófono sintético.
- `node scripts/check-single-record-provider.mjs`: prueba real explícita con un caso fijo ficticio sin leer pacientes. Registra metadatos del resultado, no secretos.

Evidencia: [single-record](evidence/single-record/README.md).

## Límites

Proveedor real comprobado con un caso; no mide calidad clínica. Micrófono físico, pruebas con médicos, normativa y activación compartida requieren validación separada. Las indicaciones son una descarga de texto seleccionada. Las métricas diagnósticas anteriores no extraen códigos ni estados desde el nuevo texto libre. Asociación de ficha disponible antes de firma; rectificar identidad después requiere un contrato de adenda. No se promete una mejora porcentual de tiempo o esfuerzo sin medición con usuarios.
