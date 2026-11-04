# Arquitectura objetivo

## Diagrama de flujo

```txt
[ Médico ]
    |
    v
[ Next.js 16 UI ]
    |
    |-- graba audio en browser
    |
    v
[ /api/transcriptions ]
    |
    |-- envía audio a OpenAI transcription (transcripción EFÍMERA, no se persiste)
    |
    v
[ Resumen clínico editable ]   (opcional: /api/clinical-summary asiste con IA)
    |
    |-- médico redacta/confirma un resumen NO literal → /api/consultations/:id/summary
    |
    v
[ /api/clinical-analysis ]
    |
    |-- IA genera JSON estructurado (Zod)
    |
    v
[ Pantalla de revisión médica ]
    |
    |-- aceptar / editar / descartar por sección
    |
    v
[ /api/consultations ]
    |
    v
[ Supabase Postgres + RLS ]
```

Regla central: **cada paso de IA está separado por una confirmación explícita del médico**. La IA nunca encadena pasos automáticamente.

## Endpoints objetivo

| Método | Ruta | Función | Estado |
|---|---|---|---|
| `POST` | `/api/transcriptions` | Recibe audio, devuelve transcripción **efímera**. No persiste audio ni transcripción. | ✅ Sesión 5 |
| `POST` | `/api/clinical-summary` | Recibe una transcripción efímera, devuelve un **resumen clínico** asistido por IA. **No persiste nada.** | ✅ Sesión 8 |
| `POST` | `/api/clinical-analysis` | Recibe `consultationId`, lee `clinical_summary` desde DB (nunca del body; nunca transcripción), genera estructuración + análisis IA validado con Zod estricto (`clinical-analysis.v2`) y guarda `structured_data`, `ai_output`, `prompt_version`, `model_used` (status `ai_generated`; exige `summarized`; 409 si ya generado). Desde Sesión 13 persiste también la **sugerencia orientativa de interconsulta** según el score de triage (`interconsultation_*`), en el mismo update y **sin tocar `ai_output`**. | ✅ Sesión 6 (entrada migrada en Sesión 8) |
| `POST` | `/api/consultations` | Crea consulta (`draft`) del médico autenticado, con **ficha administrativa** opcional del paciente (Sesión 12: nombre/apellido/DNI/fecha de nacimiento/nacionalidad/domicilio/contacto/cobertura/estudios). Zod `.strict()`; crea o reutiliza paciente por DNI (update conservador); la ficha **no va a OpenAI ni a logs**. | ✅ Sesión 4 (payload rediseñado en Sesión 5; ficha extendida en Sesión 12) |
| `GET` | `/api/consultations` | Lista consultas del médico autenticado (RLS). | ✅ Sesión 4 |
| `GET` | `/api/consultations/:id` | Detalle de una consulta propia. | ✅ Sesión 4 |
| `PATCH` | `/api/consultations/:id/summary` | Guarda el `clinical_summary` (resumen NO literal) confirmado por el médico, cambia status a `summarized`, escribe audit log sin PHI. Reemplaza al ex `.../transcription` (eliminado en Sesión 8 — minimización legal). | ✅ Sesión 8 |
| `PATCH` | `/api/consultations/:id/validate` | Recibe las decisiones por sección (aceptar/editar/rechazar con motivo) sobre TODAS las secciones obligatorias, reconstruye los originales desde el `ai_output` guardado (nunca confía en el cliente), guarda `doctor_validated_output` + `validation_notes` + `validated_at` (status `validated`; 409 si no está en `ai_generated`), escribe audit log general + por sección. **No modifica `ai_output`.** | ✅ Sesión 7 |
| `GET` | `/api/consultations/:id/final-report` | Genera **on-demand** el informe clínico validado en PDF (runtime Node, `@react-pdf/renderer`) desde `clinical_summary` + `doctor_validated_output`; solo `validated` (409 si no, 409 si el output validado no parsea); sin transcripciones; **no persiste** el PDF (`Cache-Control: no-store`); audit `final_report_downloaded` sin PHI. Incluye la sección de seguimiento clínico si hay datos (Sesión 13). | ✅ Sesión 10 |
| `PATCH` | `/api/consultations/:id/follow-up` | Guarda el **seguimiento clínico**: próxima consulta (`follow_up_*`) y la **decisión médica** de interconsulta (`interconsultation_*`). Permitido en `summarized`/`ai_generated`/`validated` (409 en `draft`/`transcribed`). El score/umbral/sugerencia se derivan server-side del `ai_output` (nunca del cliente); sin análisis la única decisión válida de interconsulta es `not_applicable`. **No modifica `ai_output`.** Audit `clinical_followup_updated` sin PHI (solo flags/metadatos). | ✅ Sesión 13 |
| `GET` | `/api/metrics/usage-summary` | Devuelve **métricas de uso agregadas** del médico autenticado (cantidad de consultas por estado, horas/duración de grabación, modalidad de carga, última actividad, descargas de PDF). Sesión + RLS, sin service role, **sin PHI ni contenido clínico**. Consumido por el dashboard del médico (Sesión 16). | ✅ Sesión 14 |
| `GET`/`PATCH` | `/api/dashboard/preferences` | Lee/guarda las **preferencias visuales** del dashboard del médico (qué métricas mostrar). Sesión + RLS, sin service role; `doctor_id` de la sesión (nunca del cliente); payload `.strict()` con claves del dominio cerrado (`lib/dashboard/metrics.ts`); sin PHI/PII. 401 sin sesión, 400 payload inválido, 200 con preferencias normalizadas. | ✅ Sesión 16 |
| `PATCH` | `/api/consultations/:id/ai-feedback` | Guarda/edita el **feedback opcional del médico** sobre el análisis IA (`rating` útil/no útil + `comment` libre opcional). Sesión + RLS, sin service role; `id` no-uuid o consulta ajena/inexistente → 404 indistinguible; solo permitido en `ai_generated`/`validated` (409 en otro estado); **editable** (reenvío pisa rating/comentario/fecha); **no modifica `ai_output`**. Audit y usage event sin el texto del comentario (`{status, rating, hasComment}`). | ✅ Sesión 18 |

Todos los endpoints exigen sesión de Supabase Auth. Ninguno acepta `doctorId` desde el cliente: se deriva del token.

### Ruta pública `/reset-password/[token]` (Sesión 17)

Única ruta de datos que **no exige sesión de Supabase Auth**: el médico llega desde un link de un solo uso generado en `/admin`. La autorización es tener el **token crudo** correcto (no vencido, no usado, no revocado, de un médico activo); todo se resuelve server-side con service role (`lib/admin/password-resets.ts`), nunca con RLS de usuario. `POST` (server action `resetPasswordAction`) valida contraseña (mín. 12, Zod), consume el token (claim atómico) y redirige a `/login`; nunca establece sesión. Cualquier fallo (token inválido/vencido/usado/revocado/médico desactivado) muestra el mismo error genérico "Enlace no disponible", sin distinguir motivo — igual criterio que `/invite/[token]`. Está listada como ruta pública en `lib/supabase/proxy.ts` junto a `/login` e `/invite/[token]`.

### Flujo admin de ciclo de vida de cuenta (Sesión 17)

`/admin` suma, detrás de `requireAdmin()` y con `createAdminClient()` (service role): reset de contraseña (`lib/admin/password-resets.ts`), baja/reactivación lógica y edición de perfil (`lib/admin/doctors.ts`). Server actions en `app/admin/actions.ts` re-verifican admin server-side en cada invocación vía `getCurrentUser()` + `isCurrentUserAdmin()` (nunca confían en que la UI ya lo hizo) — defensa en profundidad sobre el `requireAdmin()` que ya corre en la page — y devuelven mensajes de error genéricos hacia el cliente. La baja es reversible y nunca borra datos: `doctors.deactivated_at` (fuente de verdad para la UI y el layout protegido) + ban de Supabase Auth (bloquea logins nuevos e invalida refresh tokens); el layout protegido (`app/(protected)/layout.tsx`) revisa `deactivated_at` en cada request para cubrir sesiones ya abiertas.

> Nota: todos los endpoints legacy del prototipo fueron eliminados (`/api/patient-records` en Sesión 4, `/api/transcribe` en Sesión 5, `/api/ai-analysis` en Sesión 6 — reemplazado por `/api/clinical-analysis`; ver [SUPABASE_MIGRATION_PLAN.md](./SUPABASE_MIGRATION_PLAN.md)).

## Estados de la consulta

```txt
draft -> summarized -> ai_generated -> validated
```

- `draft`: creada, sin resumen clínico confirmado.
- `summarized`: resumen clínico (NO literal) confirmado por el médico. Reemplaza al estado `transcribed`, que queda **legacy** (Sesión 8 — minimización legal; la transcripción literal ya no se persiste).
- `ai_generated`: análisis IA generado, pendiente de validación.
- `validated`: médico validó/editó/rechazó secciones; versión final guardada.

## Separación de capas

| Capa | Responsabilidad | Reglas |
|---|---|---|
| **Frontend (React/Next.js)** | UI, grabación de audio, edición de transcripción, pantalla de validación | Nunca llama a OpenAI directo. Nunca usa service role. Solo `anon key` + sesión. |
| **Route handlers (`app/api/*`)** | Orquestación: auth check, llamadas a OpenAI, validación Zod, persistencia | Único lugar con `OPENAI_API_KEY`. Valida ownership vía sesión Supabase. No loguea PHI. |
| **Supabase (Postgres + Auth + RLS)** | Persistencia, identidad, autorización a nivel fila | RLS activado en todas las tablas. Service role solo para tareas administrativas server-side puntuales. |
| **OpenAI** | Transcripción (audio→texto) y análisis estructurado (texto→JSON) | Proveedor externo; no recibe identificadores directos del paciente (minimizar PII en prompts). |
| **Schemas Zod (`lib/schemas/*`)** | Contrato único de datos IA ↔ app | Fuente de verdad del shape. Enums cerrados. Sin probabilidades numéricas. |
| **Audit log** | Trazabilidad de acciones (crear, editar, validar, rechazar) | Append-only. Escrito desde route handlers. |
| **Métricas de uso (`consultation_usage_events` + timing en `consultations`)** | Instrumentación de **uso agregado y no clínico** (Sesión 14): cantidad de consultas, horas, modalidad de carga, actividad por usuario | Append-only, RLS por médico. Solo metadata técnica/estados (whitelist `usageEventMetadataSchema`); **nunca** contenido clínico ni PII. Distinta del audit log (traza clínica). Registro best-effort: no rompe el flujo clínico. |
| **Panel admin de uso (`lib/admin/usage-analytics.ts` → `/admin`)** | Métricas **agregadas por profesional** (Sesión 15): cards globales + tabla por médico, filtro de rango `7d/30d/90d/all` | Server component detrás de `requireAdmin()`; service role **solo** tras autorizar admin. Lee solo columnas técnicas de `doctors`/`consultations`/`consultation_usage_events`; **nunca** `clinical_summary`/`ai_output`/`doctor_validated_output` ni PII de pacientes. Sin endpoint público. |
| **Dashboard del médico (`lib/dashboard/` → `/inicio` desde la fase B, antes `/`; + `/api/dashboard/preferences`)** | Métricas de uso **propio** configurables (Sesión 16): cards + gráficos Recharts; el médico elige qué ver (`doctor_dashboard_preferences`) | Camino normal **sesión + RLS, sin service role** (no importa `lib/admin/*`). Agregados de un solo médico; género/edad solo por bucket leyendo `patients.gender`/`birth_date`/`age`; **nunca** PII de paciente ni `clinical_summary`/`ai_output`/`doctor_validated_output`. Distribución por patologías fuera de alcance. |
| **Gestión de cuentas de médicos (`lib/admin/doctors.ts` + `lib/admin/password-resets.ts` → `/admin` + `/reset-password/[token]`)** | Ciclo de vida de cuenta (Sesión 17): baja lógica/reactivación, reset de contraseña por link de un solo uso, edición de nombre/matrícula | Server actions re-verifican admin server-side (`getCurrentUser()` + `isCurrentUserAdmin()`) en cada invocación — defensa en profundidad sobre el `requireAdmin()` de la page; service role **solo** tras autorizar admin. Baja **nunca** borra datos (flag + ban de Auth, reversible). Reset: solo el SHA-256 del token en DB; el token crudo se muestra una única vez. Ruta pública `/reset-password/[token]` resuelve con service role, sin sesión de usuario. Layout protegido bloquea sesiones ya abiertas de cuentas desactivadas. |
| **Feedback IA (`components/consultations/ai-feedback-panel.tsx` → `PATCH /api/consultations/[id]/ai-feedback`)** | Feedback opcional del médico sobre el análisis IA (Sesión 18): útil/no útil + comentario libre, editable, en el detalle de consulta | Camino normal **sesión + RLS, sin service role**. Comentario tratado como potencial PHI: nunca a OpenAI, nunca a logs/audit con su texto, nunca leído por el analytics admin (solo el rating). No modifica `ai_output`. Conteos agregados visibles en `/admin` (`lib/admin/usage-analytics.ts`). |
| **Auth** | Supabase Auth (email/password en MVP) | Identidad del médico = `auth.users.id`, referenciada por `doctors`. |

## Estructura de carpetas objetivo

```txt
app/
  (auth)/login/
  (protected)/
    page.tsx                # dashboard (botón "Nueva consulta" + listado)
    consultations/
      new/page.tsx          # flujo nueva consulta (draft → summarized)
      [id]/page.tsx         # detalle simple
  api/
    transcriptions/route.ts                      # ✅ Sesión 5 (transcripción efímera)
    clinical-summary/route.ts                    # ✅ Sesión 8 (resumen asistido, no persiste)
    clinical-analysis/route.ts                   # ✅ Sesión 6 (lee clinical_summary)
    consultations/route.ts                       # ✅
    consultations/[id]/route.ts                  # ✅
    consultations/[id]/summary/route.ts          # ✅ Sesión 8 (reemplaza transcription)
    consultations/[id]/validate/route.ts         # ✅ Sesión 7
    consultations/[id]/final-report/route.ts     # ✅ Sesión 10 (PDF on-demand, no persiste)
    consultations/[id]/follow-up/route.ts        # ✅ Sesión 13 (seguimiento clínico)
    consultations/[id]/ai-feedback/route.ts      # ✅ Sesión 18 (feedback opcional del médico sobre el análisis IA)
    metrics/usage-summary/route.ts               # ✅ Sesión 14 (agregados propios del médico)
    dashboard/preferences/route.ts               # ✅ Sesión 16 (GET/PATCH preferencias visuales, RLS)
  reset-password/[token]/page.tsx + actions.ts   # ✅ Sesión 17 (ruta pública, consumo de reset por token)
  admin/actions.ts + doctor-account-actions.tsx   # ✅ Sesión 17 (server actions de gestión de cuentas)
components/                 # UI (shadcn en components/ui; flujo en components/consultations; dashboard en components/dashboard)
  consultations/ai-feedback-panel.tsx  # ✅ Sesión 18 (card útil/no útil + comentario, editable)
lib/
  supabase/
    client.ts               # browser client (anon key)
    server.ts               # server client (cookies de sesión)
  consultations/            # tipos + mappers + section-text (serialización pura de secciones)
  metrics/                  # ✅ Sesión 14: types.ts (eventos + metadata permitida) + usage-events.ts (recordUsageEvent) + queries.ts (agregados RLS-bound); ✅ Sesión 18 suma el evento ai_feedback_submitted
  admin/                    # ✅ server-only detrás de requireAdmin(): auth.ts + invitations.ts + queries.ts + usage-analytics.ts (uso por profesional, Sesión 15; conteos de feedback IA en Sesión 18) + usage-range.ts (rangos, módulo puro) + doctors.ts + password-resets.ts (gestión de cuentas, Sesión 17)
  dashboard/                # ✅ Sesión 16: metrics.ts (dominio cerrado + Zod) + preferences.ts (get/upsert RLS) + queries.ts (agregados propios: estado/modalidad/género/edad)
  reports/                  # ✅ Sesión 10: final-report-data.ts + final-report-pdf.tsx + final-report-renderer.tsx
  schemas/                  # ✅ Zod: clinical-analysis.ts (Sesión 6) + clinical-validation.ts (Sesión 7) + clinical-summary.ts (Sesión 8) + follow-up.ts (Sesión 13) + ai-feedback.ts (Sesión 18)
  prompts/                  # ✅ prompts versionados: clinical-analysis.v1/.v2.ts + clinical-summary.v1.ts
docs/
supabase/
  migrations/               # SQL versionado
```

## Decisiones de arquitectura clave

- **Audio ni transcripción literal se persisten** ([SECURITY_AND_PRIVACY.md](./SECURITY_AND_PRIVACY.md), [ADR-017](./DECISIONS.md)): el audio y la transcripción viajan/quedan efímeros; se persiste solo el **resumen clínico** (`clinical_summary`) NO literal validado por el médico.
- **Output IA y output validado son columnas separadas** (`ai_output` vs `doctor_validated_output`): nunca se pisa lo que generó la IA.
- **Prompt versioning**: cada análisis guarda `prompt_version` y `model_used`.
- **Zod en el borde**: todo JSON de IA se valida con Zod antes de mostrarse o persistirse; si no valida, se rechaza y se reintenta o se informa error, nunca se muestra parcial.

## Acceso hospitalario y secretaría

La sesión hospitalaria se resuelve en `lib/scheduling/session.ts`. La navegación y las rutas clínicas distinguen a médicos y secretarias; la base vuelve a comprobar hospital activo, pertenencia y rol. Secretaría usa el alta completa y una proyección administrativa de pacientes, sin acceso directo a las tablas clínicas. Su inicio es la agenda y recepción; el médico conserva su inicio y dispone de agenda propia.

La lectura compartida de la historia usa snapshots confirmados, no amplía el SELECT de las sesiones clínicas. Los antecedentes de IA conservan identificación de consulta, revisión y autor. Las métricas personales se filtran explícitamente: pacientes creados o atendidos por el médico y consultas de su autoría.

La atención operativa y el documento clínico tienen ciclos separados. Iniciar desde una llegada crea una sola consulta; también puede vincularse una consulta propia abierta. Terminar atención permite continuar escribiendo. Confirmar el documento termina una atención activa vinculada, y corregirlo después no reabre la atención. El próximo turno o la solicitud a secretaría se guarda por separado del documento confirmado.

La activación requiere aplicar las siete migraciones hospitalarias y desplegar la aplicación compatible durante un corte coordinado. Las migraciones de soporte `202609290014` y `202609300008` completan el bloqueo de mantenimiento para tablas de voz y agenda; el operador puede habilitar cuentas de verificación expresamente mientras el dominio público muestra mantenimiento. Las nuevas pertenencias no admiten clientes antiguos escribiendo. El procedimiento y las comprobaciones remotas están en `scripts/deploy-hospitals/`. Ante una incidencia después de registrar actividad nueva, preservar los datos y corregir hacia adelante: no revertir la pertenencia a propiedad por médico.

### Calendario de turnos

Un médico sin reglas semanales tiene disponibilidad libre; las ausencias siguen bloqueando y los
solapamientos se validan al reservar. Tener alguna regla limita la semana a sus días y vigencias,
incluidas las reglas con fechas específicas anteriores. El editor principal guarda una semana completa
desde el día actual del hospital mediante `weekly_hours`: compara el conjunto esperado de IDs/versiones,
reemplaza las reglas dentro del bloqueo hospitalario, recalcula turnos afectados y registra auditoría.
La vista previa revierte esa misma operación. Ausencias y duración habitual se administran por separado.

La agenda comparte las mismas RPC transaccionales con recepción y controles. React Big Calendar
se carga en cliente con el localizador de Moment Timezone y la zona del hospital. La vista diaria
usa recursos por médico; semana muestra un profesional y mes abarca hasta 42 días. La migración
`202609300007_calendar_range.sql` amplía únicamente ese límite de lectura, manteniendo los permisos.

Fecha, vista, pestaña y médicos seleccionados se reflejan en la URL. El polling conserva formularios,
selección y scroll; una respuesta incierta se reintenta con la misma operación. Reprogramar se hace
desde el detalle, sin arrastre. Secretaría no tiene Inicio; recepción y controles son pestañas del
módulo. En móvil se muestra un día y un profesional. El alcance mensual y la apariencia de
la disponibilidad no reemplazan la validación de horarios, conflictos y versiones en PostgreSQL.
