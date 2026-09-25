# BataGris

> Actualización 2026-09-23: consultar la [matriz de continuidad clínica](docs/ux/CONTINUIDAD_CLINICA.md) para el alcance nuevo y su verificación. La recuperación UX-04B fue activada en producción según evidencia del 21/09; las notas anteriores sobre ausencia de recuperación son históricas. Cada entorno y las escrituras v2 requieren comprobación propia.

Sistema de **consulta médica asistida por IA** para consultorios: graba la consulta, la transcribe, estructura los datos clínicos y genera salidas orientativas (triage, pautas de alarma, diagnósticos diferenciales sugeridos, preguntas faltantes) que el médico **valida, edita o rechaza** antes de guardar la historia final.

> ⚠️ **Advertencia clínica**
>
> BataGris es un *Clinical Decision Support* **no autónomo** y este repo es un **MVP/prototipo**: no diagnostica, no prescribe y **no debe usarse con pacientes reales**. Toda salida de IA es orientativa y requiere validación médica obligatoria. "No informa" nunca se interpreta como "niega" o "ausente". Ver [docs/AI_GUARDRAILS.md](./docs/AI_GUARDRAILS.md) y [docs/CLINICAL_SAFETY.md](./docs/CLINICAL_SAFETY.md).

## Estado

MVP en transición: el prototipo original (v0: Next.js 15 + Firebase, auditado en [docs/CURRENT_REPO_AUDIT.md](./docs/CURRENT_REPO_AUDIT.md)) ya corre sobre el stack objetivo: **desde la Sesión 4 (2026-06-11) Firebase fue eliminado por completo** (persistencia Supabase, `doctor_id` derivado de la sesión) y **desde la Sesión 5 (2026-06-11) el flujo de consulta está rediseñado**: la consulta nace `draft`, la grabación exige consentimiento verbal explícito, la transcripción (`POST /api/transcriptions`) se revisa/corrige y debe ser **confirmada por el médico** para pasar a `transcribed`. La IA ya **no se dispara automáticamente** en ningún punto, el paciente demo hardcodeado fue eliminado y no se autocompleta diagnóstico ni plan. **Desde la Sesión 6 (2026-06-11)** existe el análisis clínico orientativo (`transcribed → ai_generated`): el médico lo dispara manualmente con "Generar análisis clínico orientativo" y `POST /api/clinical-analysis` estructura la transcripción confirmada y genera triage orientativo, diferenciales sugeridos (probabilidad cualitativa, CIE-10 "a verificar"), pautas de alarma, preguntas faltantes y limitaciones, validado con Zod estricto (`lib/schemas/clinical-analysis.ts`) y prompt versionado (`lib/prompts/clinical-analysis.v1.ts`). **La IA no prescribe**: el schema no admite fármacos/dosis/frecuencia/duración/vía, y "no informa" se modela como `no_informado` (nunca ausencia). El endpoint legacy `/api/ai-analysis` fue eliminado. **Desde la Sesión 7 (2026-06-11)** existe la validación médica obligatoria por sección (`ai_generated → validated`): el médico revisa cada una de las 9 secciones del análisis IA y la **acepta, edita o rechaza (con motivo obligatorio)**; recién cuando todas están resueltas puede confirmar, y `PATCH /api/consultations/[id]/validate` guarda `doctor_validated_output` (schema `lib/schemas/clinical-validation.ts`, versión `clinical-validation.v1`), `validation_notes`, `validated_at` y `status=validated`, con audit log general + por sección (sin PHI). **`ai_output` es inmutable**: el endpoint de validación nunca lo escribe y los originales por sección se reconstruyen server-side desde la DB (el cliente solo manda decisiones), de modo que siempre puede reconstruirse qué generó la IA vs. qué firmó el médico. **Desde la Sesión 8 (2026-06-22) rige la minimización legal de transcripciones**: la transcripción literal **ya no se persiste** (es efímera: audio → texto temporal en el cliente → resumen → descarte). En su lugar el médico confirma un **resumen clínico NO literal** (`PATCH /api/consultations/[id]/summary`, estado `summarized`), opcionalmente asistido por IA (`POST /api/clinical-summary`, que no guarda nada), y el análisis (`clinical-analysis.v2`) trabaja sobre ese `clinical_summary`. Las columnas `*_transcript` quedan deprecadas y `transcribed` es un estado legacy. Ver [ADR-017](./docs/DECISIONS.md). El plan de trabajo está en [docs/NEXT_SESSIONS_PLAN.md](./docs/NEXT_SESSIONS_PLAN.md).

## Stack objetivo

Next.js 16 · React 19 · TypeScript · Tailwind · shadcn/ui · **Supabase** (Auth + Postgres + RLS) · OpenAI (transcripción + análisis estructurado con Zod) · Vercel.

(El repo corre Next.js 16 con build honesto desde la Sesión 1 y ya no contiene código ni dependencia Firebase desde la Sesión 4 — ver [docs/SUPABASE_MIGRATION_PLAN.md](./docs/SUPABASE_MIGRATION_PLAN.md).)

## Instalación local

```bash
# Node >= 20.9 (probado con Node 25)
npm install
cp .env.example .env.local       # completar claves
npm run dev
```

> **La app requiere Supabase, y para desarrollo se usa Supabase LOCAL** (es el camino por defecto). Ya existe además un entorno **cloud** desplegado (Vercel + Supabase Cloud) para demo/pruebas con datos ficticios — ver [docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md); el desarrollo local no lo necesita. Con Supabase CLI + Docker instalados:
>
> ```bash
> supabase start      # levanta el stack local (este repo usa puertos 5532x, ver supabase/config.toml)
> supabase db reset   # aplica en orden las migraciones de supabase/migrations/ (0001 → 0008)
> ```
>
> Copiar a `.env.local` la URL y la anon/publishable key que imprime `supabase start`. Guía completa en [docs/LOCAL_SUPABASE_SETUP.md](./docs/LOCAL_SUPABASE_SETUP.md). Sin esas claves, todas las rutas devuelven 500 (el proxy de auth no puede crear el cliente). Cuando se cree el proyecto Supabase real, aplicar las mismas migraciones y repetir la verificación de aislamiento RLS de [docs/SUPABASE_RLS_TEST_PLAN.md](./docs/SUPABASE_RLS_TEST_PLAN.md).

> `npm install` ya **no** requiere `--legacy-peer-deps` (2026-06-11): se actualizaron `react-day-picker` a v10 (trae su propio `date-fns`; el `date-fns@4` del root, sin uso, fue eliminado) y `vaul` a v1 (peer de React 19).

## Variables de entorno

Ver `.env.example`. Resumen:

| Variable | Uso |
|---|---|
| `OPENAI_API_KEY` | Transcripción y análisis. **Solo server-side.** |
| `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Cliente Supabase (protegido por RLS) |
| `SUPABASE_SERVICE_ROLE_KEY` | ⚠️ Bypasea RLS. **Nunca en cliente ni en route handlers clínicos.** Lo usa únicamente `lib/supabase/admin.ts` para user-management: aceptar invitaciones y operar el panel `/admin` (detrás de `requireAdmin()`) |
| `BATAGRIS_ADMIN_EMAILS` | Opcional. Lista de emails (coma-separada) tratados como admin de `/admin` sin fila en `admin_users`. **Solo local/demo** (bootstrap). Server-side, nunca `NEXT_PUBLIC_` |

Nunca commitear claves reales (`.env*` está en `.gitignore`).

## Scripts

| Script | Acción |
|---|---|
| `npm run dev` | Servidor de desarrollo |
| `npm run build` | Build de producción (verifica TypeScript; ya no ignora errores) |
| `npm run start` | Servir build |
| `npm run lint` | ESLint CLI (`eslint .`, flat config en `eslint.config.mjs`) |

Desarrollo local usa Webpack (`next dev --webpack`): en este entorno Turbopack
entraba en un ciclo de recargas HMR con `Next.js package not found`, aunque la
dependencia estaba instalada. El build de producción conserva su configuración.

## Documentación

Toda la documentación vive en [`/docs`](./docs/README.md): estrategia del MVP, arquitectura, modelo de datos, diseño y guardrails de IA, seguridad clínica, seguridad/privacidad, plan de migración a Supabase, roadmap, auditoría del repo, ADRs y plan de sesiones.

## Próximos pasos

1. ~~**Sesión 1**: upgrade a Next.js 16 + build honesto.~~ ✅ (2026-06-11)
2. ~~**Sesión 2**: Supabase Auth base (login/logout, rutas protegidas, perfil de médico).~~ ✅ (2026-06-11)
3. ~~**Sesión 3**: schema SQL clínico completo + RLS (`0002_clinical_schema.sql`).~~ ✅ (2026-06-11; aislamiento probado localmente — falta re-probar contra Supabase real)
4. ~~**Sesión 4**: reemplazo de Firebase por Supabase (`/api/consultations`, adaptar UI, eliminar `lib/firebase*` y la dependencia).~~ ✅ (2026-06-11; validado end-to-end contra Supabase local con dos médicos de prueba)
5. ~~**Sesión 5**: rediseño del flujo de consulta (nueva consulta `draft`, consentimiento, transcripción editable y confirmada, sin auto-trigger de IA ni datos hardcodeados).~~ ✅ (2026-06-11; flujo `draft → transcribed` validado end-to-end contra Supabase local)
6. ~~**Sesión 6**: nuevo schema Zod de IA + prompts seguros versionados + `POST /api/clinical-analysis` (transición `transcribed → ai_generated`).~~ ✅ (2026-06-11; guards y UI validados contra Supabase local — prueba end-to-end con OpenAI real completada el 2026-06-14, ver abajo)
7. ~~**Sesión 7**: validación médica obligatoria por sección (`ai_generated → validated`, `doctor_validated_output`, audit log por acción).~~ ✅ (2026-06-11; flujo completo y pruebas negativas validados contra Supabase local — prueba end-to-end con OpenAI real completada el 2026-06-14, ver abajo)
8. ~~**Actualización OpenAI + smoke test e2e real**: `whisper-1 → gpt-4o-transcribe`, `gpt-4o-2024-08-06 → gpt-5.4-mini`, refuerzo de `clinical-analysis.v1` ([ADR-015](./docs/DECISIONS.md)) y flujo completo verificado con dos audios reales (`scripts/e2e-audio.mjs`).~~ ✅ (2026-06-14)
9. ~~**Deployment cloud (Vercel + Supabase Cloud)**: proyecto Supabase cloud (región `sa-east-1`) con migraciones aplicadas y RLS verificada, Auth configurado, deploy en Vercel (URL de producción según el entorno) y smoke test e2e con dos médicos ficticios. Guía en [docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md).~~ ✅ (2026-06-14)
10. ~~**Signup cerrado + invitaciones admin**: se eliminó el alta pública; el alta de médicos ahora es por invitación desde el panel `/admin` (solo admins) → enlace de un solo uso `/invite/<token>` donde el médico define su contraseña. Migración `0003`, RLS + RPC transaccional, service role acotado a user-management. Ver [docs/SECURITY_AND_PRIVACY.md](./docs/SECURITY_AND_PRIVACY.md) y [docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md).~~ ✅ (2026-06-16)
11. ~~**Sesión 8**: minimización legal de transcripciones — la transcripción literal ya no se persiste (efímera); se guarda un resumen clínico NO literal (`clinical_summary`) validado por el médico. Migración `0004`, estado `summarized`, `PATCH /api/consultations/[id]/summary`, `POST /api/clinical-summary` (efímero) y `clinical-analysis.v2`. Ver [ADR-017](./docs/DECISIONS.md).~~ ✅ (2026-06-22)
12. ~~**Sesión 9**: sexo → género — el modelo de paciente usa `gender`/`patient_gender` (enum `female`/`male`/`non_binary`/`other`/`unknown`); el legacy `sex`/`patient_sex` fue migrado y dropeado. Migración `0005`, `.strict()` en el payload de paciente, UI "Género", análisis con `generoMencionado`.~~ ✅ (2026-06-22)
13. ~~**Sesión 10**: informe final validado descargable en PDF — `GET /api/consultations/[id]/final-report` genera on-demand (server-side, sin persistir) un PDF con el `clinical_summary` y la salida validada por el médico; sin transcripciones, sin diagnóstico automático; audit `final_report_downloaded` sin PHI. Dependencia `@react-pdf/renderer`.~~ ✅ (2026-06-22)
14. ~~**Sesión 12**: ficha administrativa extendida del paciente — `patients` suma apellido, fecha de nacimiento (con edad calculada), nacionalidad, domicilio/localidad/país/CP, teléfono, email, `coverage_status` y estudios complementarios (migración `0006`). La ficha está protegida por RLS y **NUNCA** va a OpenAI, logs ni audit logs, ni participa del análisis clínico de IA. El detalle y el PDF muestran los nuevos campos; el PDF sigue sin transcripción.~~ ✅ (2026-06-29)
15. ~~**Sesión 13**: seguimiento clínico — `consultations` suma próxima consulta (`follow_up_required`/`follow_up_date`/`follow_up_notes`) e interconsulta/derivación (migración `0007`). Cuando el score de triage IA es ≥ 3 (umbral) se persiste una **sugerencia orientativa** (`interconsultation_suggested_by_score`, `interconsultation_score`, `interconsultation_threshold`, `interconsultation_decision='pending'`) sin tocar `ai_output`; la **decisión final** (`pending`/`accepted`/`dismissed`/`not_applicable` + especialidad/nota opcionales) la toma el médico vía `PATCH /api/consultations/[id]/follow-up` (sesión + RLS, sin service role). El score se deriva server-side del `ai_output` guardado, nunca del cliente. El detalle permite cargar el seguimiento, el PDF lo incluye si existe (sin transcripción) y el listado muestra badges. Audit `clinical_followup_updated` sin PHI (solo flags/metadatos).~~ ✅ (2026-06-29)
16. ~~**Sesión 14**: métricas base de uso e instrumentación — `consultations` suma timing (`input_mode`, `recording_duration_seconds`, `summary_confirmed_at`, `ai_generated_at`, `last_activity_at`) y se crea la tabla append-only `consultation_usage_events` (RLS por médico, sin UPDATE/DELETE) — migración `0008`. Capa `lib/metrics/` (`recordUsageEvent` tolerante a fallos + queries agregadas RLS-bound) y `GET /api/metrics/usage-summary` (agregados propios del médico). Los endpoints clínicos registran timestamps + eventos técnicos **sin PHI** (metadata por whitelist estricta). Métricas **agregadas y no clínicas**: nunca se guarda audio, transcripción, resumen clínico, output IA ni PII. Base para dashboards/admin futuros; **esta sesión no construye dashboards visuales ni panel admin**, y no envía nada nuevo a OpenAI.~~ ✅ (2026-06-29)
17. ~~**Sesión 15**: panel admin de métricas de uso por profesional — `/admin` suma la sección **"Uso por profesional"** (cards globales + tabla por médico) con métricas **agregadas de uso** (no clínicas), consumiendo la base de la Sesión 14 (**sin migración nueva**). Capa `lib/admin/usage-analytics.ts` (`getAdminDoctorUsageRows`/`getAdminUsageOverview`) que usa service role **solo detrás de `requireAdmin()`** y lee únicamente columnas técnicas de `doctors`/`consultations`/`consultation_usage_events`; filtro de rango `7d|30d|90d|all` (default 30d) por query param `/admin?range=…`. **No** muestra contenido clínico ni PII de pacientes (`clinical_summary`/`ai_output`/`doctor_validated_output` ni DNI/teléfono/notas); **sin endpoint** (server component). Dashboards configurables y gráficos quedan para sesiones futuras.~~ ✅ (2026-06-29) **Sesión 11** (pendiente): testing con casos clínicos ficticios.
18. ~~**Sesión 16**: dashboard configurable del médico — la home protegida `/` suma la sección **"Tus métricas"** con cards + gráficos simples (Recharts) de uso **propio** y un panel para **elegir qué métricas ver**. Nueva tabla `doctor_dashboard_preferences` (una fila por médico, RLS por `auth.uid()`, sin DELETE, `enabled_metrics` jsonb array) — migración `0009`. Dominio cerrado de métricas en `lib/dashboard/metrics.ts` (11 claves + defaults + Zod estricto), helpers `lib/dashboard/preferences.ts` (get/upsert, `doctor_id` de la sesión) y `lib/dashboard/queries.ts` (agregados RLS-bound: resumen, serie diaria, distribuciones por estado/modalidad/género/edad). Endpoint `GET`/`PATCH /api/dashboard/preferences` (sesión + RLS, payload `.strict()`, sin service role, sin `doctorId` del cliente). Las distribuciones por género/edad leen **solo** `patients.gender`/`birth_date`/`age` (campos mínimos agregables) y muestran **solo buckets agregados**, nunca pacientes individuales ni PII. **No** lee contenido clínico (`clinical_summary`/`ai_output`/`doctor_validated_output`) ni envía nada a OpenAI. **Distribución por patologías queda fuera de alcance** (requiere normalización clínica/CIE-10; documentada como pendiente).~~ ✅ (2026-06-29)
19. ~~**Sesión 17**: gestión de cuentas de médicos desde `/admin` — **baja lógica** (`doctors.deactivated_at` + ban de Supabase Auth, nunca borrado), **reset de contraseña por link de un solo uso** (`password_reset_requests`, solo se guarda el SHA-256 del token) y **edición de nombre/matrícula**, todo detrás de `requireAdmin()` con service role acotado. Migración `0010`. Nueva ruta pública `/reset-password/[token]` (sin sesión; error genérico "Enlace no disponible" ante token inválido/vencido/usado/revocado/médico desactivado). El layout protegido bloquea con "Cuenta desactivada" a sesiones ya abiertas de un médico dado de baja. Verificado end-to-end contra Supabase local (2026-07-21): alta por invitación, reset con link válido una sola vez, login con contraseña nueva y falla con la vieja, reapertura del link usado, edición de perfil, desactivación con bloqueo de sesión viva + logout/login fallido, reset bloqueado en cuenta desactivada, reactivación, y casos negativos (404 para no-admin, token inventado, doble reset pendiente, revocación, RLS sin admin). Ver [ADR-020](./docs/DECISIONS.md).~~ ✅ (2026-07-21)
20. ~~**Sesión 18**: feedback del médico sobre el análisis IA — el médico puede marcar un análisis IA generado como **útil/no útil** + comentario libre opcional, editable, desde el detalle de la consulta. Migración `0011` (`consultations.ai_feedback_rating/_comment/_at`), `PATCH /api/consultations/[id]/ai-feedback` (sesión + RLS, sin service role, 409 fuera de `ai_generated`/`validated`, **no modifica `ai_output`**), panel `ai-feedback-panel.tsx`. El comentario se trata como potencial PHI: **nunca** viaja a OpenAI, **nunca** a logs/audit con su texto (solo `{rating, hasComment}`), **nunca** al analytics admin (que solo lee el rating). `/admin` suma la columna "Feedback IA" con conteos agregados. Verificado end-to-end contra Supabase local (2026-07-21): script API en dos pasadas (9/9 checks) + SQL post-checks (rating/comentario/audit/usage events coinciden con lo esperado) + walkthrough por navegador con Playwright MCP (guardar, recargar y confirmar persistencia, editar; admin ve los conteos sin ver comentarios). `npm run lint`/`npm run build` pasan.~~ ✅ (2026-07-21)

Detalle en [docs/NEXT_SESSIONS_PLAN.md](./docs/NEXT_SESSIONS_PLAN.md) y [docs/ROADMAP.md](./docs/ROADMAP.md).

## Rediseño UX/UI

La experiencia objetivo desktop/mobile, el plan por etapas y el prompt para Codex están en
[docs/ux/README.md](./docs/ux/README.md). **UX-01 implementa** la base visual, navegación adaptativa,
Inicio operativo, Consultas, Métricas y ficha progresiva con contexto de paciente. Las métricas y sus
preferencias están en `/metrics`; `/consultations` tiene búsqueda y paginación desde UX-05. **UX-02 permite continuar un draft con el mismo ID y paciente**, protege
captura/resumen/revisión parcial al salir y consulta el estado real antes de reintentar transiciones.
El resumen asistido llega como propuesta separada con confirmación de reemplazo. Confirmar el resumen
lleva al análisis pendiente, cuya generación sigue siendo manual. Audio, transcripción y trabajo sin
confirmar siguen solo en memoria; no hay autosave ni recuperación tras cierre/recarga.
Ver [evidencia UX-02](./docs/ux/evidence/ux-02/README.md). UX-03 agrega modalidades claras, captura con MIME negociado, límite de 4 MB,
estados y errores diferenciados y reintento con audio en memoria. Conserva los guards y
reconciliación de UX-02. Ver [evidencia UX-03](./docs/ux/evidence/ux-03/README.md).
**UX-04A agrega revisión navegable de las nueve secciones**, progreso según decisiones válidas,
contraer/reabrir sin perder texto, cambio de decisión advertido y vista previa local antes de confirmar.
El cierre muestra la versión guardada; PDF con carga/error, seguimiento y feedback mantienen sus contratos.
Ver [evidencia UX-04A](./docs/ux/evidence/ux-04a/README.md).
UX-04B tiene reglas de producto aprobadas y ejecución local autorizada desde el 2026-09-18, según
[ADR-022](docs/DECISIONS.md#adr-022-revisión-parcial-recuperable-y-retención-acotada--ux-04b). Se eligió
retención de 7 días desde edición guardada, con máximo de 30 días por ciclo. La recuperación y el
autosave están implementados y probados por capas, **no habilitados**. La migración sigue sin aplicación
durable y no hay jobs instalados. D22-04 bloquea activación y prueba integrada con persistencia real.
Ver [implementación, matriz y límites UX-04B](docs/ux/evidence/ux-04b/implementacion/README.md).
Evidencia local, capturas y límites en [IMPLEMENTATION_STATUS.md](./docs/ux/IMPLEMENTATION_STATUS.md).

**UX-05 implementa Pacientes, ficha e historial** en `/patients`, `/patients/new` y `/patients/[id]`.
Seleccionar por ID autorizado no cambia datos; editar requiere una acción explícita y versión vigente.
El alta de consulta exige existente/nuevo/anónimo. Coincidencias de DNI se resuelven visiblemente,
sin unicidad, fusión ni sobrescritura automática. Búsqueda y filtros usan servidor, páginas estables y
memoria de navegación sin búsquedas en URLs/storage. Métricas mantienen preferencias y denominadores,
con errores diferenciados de cero y lecturas completas por lotes en servidor.

Requiere la migración forward-only `202609160001_ux05_patient_admin.sql`, aplicada y probada solo
localmente. Ver [evidencia UX-05, comandos y límites](docs/ux/evidence/ux-05/README.md) y
[ADR-021](docs/DECISIONS.md#adr-021-identificación-explícita-y-fichas-separadas--ux-05).
**UX-06 ejecutó la verificación transversal local** y corrigió respuestas inciertas y recuperación
ante desconexión en el editor de ficha, salida protegida al iniciar otra consulta y mensajes de servicio no disponible. Regresiones,
recorrido hasta PDF, cuentas/roles y matriz visual con evidencia y pendientes en
[evidencia UX-06](docs/ux/evidence/ux-06/README.md). La deriva local `0012/0013` impide certificar
instalación limpia; no se reseteó ni migró la base. **En el cierre UX-06, UX-04B estaba diferida y no autorizada**:
no existe recuperación de revisión parcial tras recarga/cierre. Sin merge, push ni despliegue.
Siguiente paso: revisión del diff y pruebas externas pendientes; no habilita etapas futuras.

### Inicio operativo (2026-09-24)

Navegación superior, búsqueda de pacientes, consultas por terminar con total real, seguimientos
por fecha guardada y últimas consultas validadas. Sin agenda ni cambios clínicos.
Ver [alcance y verificación](docs/ux/evidence/inicio/README.md).

### Directorio de pacientes

En `refactor/new-ui-ux`, `/patients` incorpora búsqueda automática, filtros/órdenes en servidor y ficha
rápida responsive. Requiere la migración `202609240001_patient_directory.sql` (aplicada en local y cloud).
[Capturas, verificación y límites](docs/ux/evidence/patients/README.md).

### Continuidad clínica y cierre (2026-09-23)

La rama `feat/continuidad-clinica` incorpora resultado médico v2 compatible con v1, contexto seleccionado y análisis v3, timeline/comparación, episodios, cierre versionado y documentos para paciente, citas registradas, cuidadores/tareas y métricas poblacionales con preferencias propias. Correo normal sin configurar; catálogo OMS con adaptador y fixtures, pendiente de configuración/prueba real. [Alcance y migraciones](docs/ux/CONTINUIDAD_CLINICA.md) · [Evidencia local](docs/ux/evidence/continuidad-clinica/README.md).
# Verificación integral del 23/09/2026

La [campaña QA local y preview](docs/ux/evidence/qa-integral-2026-09-23/README.md)
registra pruebas locales y la corrección de edición del perfil. Preview y
proveedores reales siguen pendientes de acceso; no hay publicación nueva.

### Integración de ramas (2026-09-24)

Continuidad clínica integrada en `refactor/new-ui-ux`, conservando Inicio y Pacientes. Local y cloud tienen las 27 migraciones; sin eliminación de datos ni cambios de activación. [Verificación y límites](docs/ux/evidence/integracion-refactor-continuidad/README.md).
