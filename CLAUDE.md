# Guía del repositorio

BataGris es un MVP de consulta médica por voz, en piloto con profesionales y familias invitadas que cargan datos reales (ADR-034); las pruebas siguen usando casos ficticios locales. El contrato vigente es [voice.v1](docs/ux/VOICE_CONSULTATION.md). La instrucción del usuario reemplazó las restricciones de los recorridos anteriores: no hay retrocompatibilidad, IA obligatoria para guardar, confirmación intermedia de resumen ni incorporación por secciones.

## Flujo y arquitectura

Paciente existente/alta breve → grabación → procesamiento automático → revisión editable → una confirmación médica. `consultations.status` solo usa `draft` y `validated`; `voice_sessions` conserva el borrador y el estado de procesamiento. `voice_revisions` conserva versiones confirmadas. La IA propone diagnósticos presuntivos; guardarlos no los convierte en confirmados.

Los contratos, prompt y procesador canónicos están en `supabase/functions/_shared/voice/`; `lib/voice/` los reexporta. La generación usa Responses y búsqueda de fuentes oficiales. El worker `voice-worker` procesa una cola durable; los route handlers clínicos usan la sesión y RLS. El worker privado usa service role exclusivamente para trabajos autorizados por la cola. Nunca exponer claves al navegador ni registrar contenido clínico en logs.

Audio WAV mono 16 kHz en fragmentos de 15 s, hasta 60 min. Audio y transcripción temporal: acceso vence al confirmar o a las 24 h del inicio. Cron limpia transcripciones; worker elimina objetos de Storage. El borrador clínico no vence. No prometer recuperación del audio aún no subido. La ficha permanece visible; los antecedentes se cargan al iniciar y el médico puede excluirlos. La selección persiste por consulta. Solo se pueden seleccionar o generar con las últimas versiones confirmadas; una selección antigua exige actualización explícita. Las fuentes de análisis ya preparados y snapshots finales se conservan, sin actualización silenciosa.

Prioridad orientativa 1 rojo, 2 naranja, 3 amarillo, 4 verde, 5 azul, o null por información insuficiente. No es Manchester formal. Las sugerencias farmacológicas requieren fuentes comprobadas y no incluyen posología; las indicaciones dictadas por el médico se registran separadamente.

## Trabajo y verificación

`npm run dev`, `npm run build`, `npm run lint`, `npm run test:voice`, `npm run voice:worker`. Consultar comandos de SQL, navegador y proveedores en la evidencia vigente. Supabase local usa 55321/55322/55323. Fixtures solo locales; no aplicar reset, migraciones ni despliegues remotos implícitamente. Conservar cuentas/configuración al limpiar datos ficticios.

Leer `docs/AI_GUARDRAILS.md`, `docs/CLINICAL_SAFETY.md` y `docs/SECURITY_AND_PRIVACY.md` al modificar datos clínicos. Mantener documentos en español y actualizar evidencia con límites reales. `graphify-out/` es un snapshot auxiliar de solo lectura. Los ADR y migraciones antiguos son históricos, no requisitos de compatibilidad.
