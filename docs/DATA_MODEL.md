# Modelo de datos

## Modelo objetivo (conceptual)

```ts
Doctor {
  id: string                 // = auth.users.id
  name: string
  licenseNumber: string      // matrícula
  email: string
  organizationId?: string    // futuro multi-consultorio; nullable en MVP
  createdAt: Date
  deactivatedAt?: Date       // Sesión 17 — baja lógica (null = cuenta activa); nunca borrado
}

Patient {
  id: string
  doctorId: string           // ownership
  // Identificación
  fullName?: string          // compat: para filas nuevas se construye desde firstName + lastName
  firstName?: string         // Sesión 12
  lastName?: string          // Sesión 12
  dni?: string
  birthDate?: string         // Sesión 12 — fuente principal de la edad (se calcula en la app)
  age?: number               // legacy/compat; derivado de birthDate al insertar
  gender?: "female" | "male" | "non_binary" | "other" | "unknown"  // Sesión 9 (reemplaza a `sex`)
  nationality?: string       // Sesión 12
  // Contacto / domicilio (Sesión 12 — ficha administrativa; NO van a la IA)
  address?: string
  locality?: string
  country?: string
  postalCode?: string
  phone?: string
  email?: string
  // Cobertura
  coverage?: string          // obra social / prepaga (texto libre)
  coverageStatus?: "with_coverage" | "without_coverage" | "unknown"  // Sesión 12; null = no informado
  // Información complementaria
  complementaryStudies?: string  // Sesión 12
  createdAt: Date
}

Consultation {
  id: string
  doctorId: string
  patientId?: string
  status: "draft" | "summarized" | "ai_generated" | "validated"  // "transcribed" = legacy (pre-Sesión 8)
  clinicalSummary?: string        // resumen clínico NO literal validado por el médico (Sesión 8)
  // originalTranscript / correctedTranscript: DEPRECADAS (Sesión 8 — minimización legal).
  // La transcripción literal ya no se persiste; las columnas quedan vacías/null.
  structuredData: object          // datos clínicos estructurados (post-revisión)
  aiOutput: object                // output IA crudo — NUNCA se pisa
  doctorValidatedOutput?: object  // versión aceptada/editada por el médico
  validationNotes?: string
  promptVersion: string
  modelUsed: string
  createdAt: Date
  validatedAt?: Date
  // Feedback opcional del médico sobre el análisis IA (Sesión 18)
  aiFeedbackRating?: "useful" | "not_useful"
  aiFeedbackComment?: string       // PUEDE contener texto clínico: nunca a OpenAI/logs/audit/analytics admin
  aiFeedbackAt?: Date              // se pisa si el médico edita el feedback
}

AuditLog {
  id: string
  consultationId: string
  actorId: string
  action: string             // created | clinical_summary_confirmed | ai_generated | section_edited | validated | rejected | final_report_downloaded...
  before?: object
  after?: object
  createdAt: Date
}
```

### Payload actual de la API (Sesión 5; ficha administrativa extendida en Sesión 12)

`POST /api/consultations` acepta `{ patient?: { firstName?, lastName?, fullName?, dni?, birthDate?, gender?, nationality?, address?, locality?, country?, postalCode?, phone?, email?, coverage?, coverageStatus?, complementaryStudies? } }` (Zod `.strict()` rechaza cualquier campo inesperado; `email` se valida con `.email()` si viene informado; `birthDate` debe ser una fecha real, no futura, con edad calculada en `[0, 130]`):

- `patients`: la ficha administrativa se mapea 1:1 a las columnas (`firstName`→`first_name`, etc.). `full_name` se **construye** desde `first_name` + `last_name` (o cae al `fullName` legacy). `age` se **deriva** de `birth_date` al insertar (compat con lectores legacy); la fuente real de la edad es `birth_date` y se calcula en `lib/consultations/patient.ts`. `gender` (`female`/`male`/`non_binary`/`other`, otro→`unknown`). `coverage_status` (`with_coverage`/`without_coverage`/`unknown`; null = no informado): **no se inventa cobertura**. `doctor_id` SIEMPRE de la sesión. El paciente se **reutiliza por DNI** dentro del médico; al reutilizar, los datos administrativos se actualizan de forma **conservadora** (solo se pisan los campos que el formulario trae con valor nuevo; nunca se borra con vacío lo ya cargado). La consulta se crea si la ficha trae **cualquier** dato identificatorio/administrativo (no solo nombre/DNI); si no, queda anónima.
- **La ficha administrativa (apellido, fecha de nacimiento, nacionalidad, domicilio, teléfono, email, estudios complementarios) NUNCA viaja a OpenAI, no se loguea ni participa del análisis clínico de IA** — los endpoints `/api/clinical-summary` y `/api/clinical-analysis` no leen la tabla `patients`. Cambio de decisión documentado: hasta la Sesión 11 el MVP no modelaba domicilio/teléfono/email; en Sesión 12 se agregan por requerimiento de gestión clínica, manteniendo RLS y la minimización frente a la IA.
- `consultations`: nace `draft` y vacía (`clinical_summary=null`, `structured_data={}`, `ai_output={}`, `doctor_validated_output=null`, `prompt_version`/`model_used` vacíos). Las columnas `*_transcript` quedan en su default (deprecadas, no se escriben).
- `PATCH /api/consultations/:id/summary` (confirmación médica, Sesión 8): guarda `clinical_summary` (resumen clínico NO literal) y pasa a `summarized`. **Reemplaza** al ex `PATCH .../transcription` (eliminado): desde la minimización legal no se persiste transcripción literal. `POST /api/clinical-summary` ayuda a redactar el resumen con IA pero **no persiste nada**.
- `audit_logs`: un insert `consultation_created` por consulta y un `clinical_summary_confirmed` por confirmación (sin PHI: solo transición de status y un flag de presencia del resumen; **nunca** el contenido). Desde Sesión 6/7 se suman `clinical_analysis_generated`, `clinical_analysis_validated` (conteos por acción) y `clinical_section_validated` (sectionKey + acción), siempre sin contenido clínico. Desde Sesión 10 se suma `final_report_downloaded` (descarga del PDF; `after: { status: "validated", format: "pdf" }`, sin contenido del informe). Desde Sesión 13 se suma `clinical_followup_updated` (solo flags/metadatos: `followUpRequired`, `hasFollowUpDate`, `hasFollowUpNotes`, `interconsultationDecision`, `interconsultationSuggestedByScore`, `interconsultationScore`, `interconsultationThreshold`, `hasInterconsultationSpecialty`, `hasInterconsultationNotes`; **nunca** el texto de notas ni la especialidad).

### Seguimiento clínico (Sesión 13)

`consultations` agrega (migración `0007`) el seguimiento posterior a la consulta. **Próxima consulta (decisión del médico)**: `follow_up_required` (bool; null = no definido), `follow_up_date` (date; obligatoria si `required=true`, null si `false`), `follow_up_notes` (text). **Interconsulta/derivación**: `interconsultation_suggested_by_score` (bool; sugerencia **orientativa** derivada del score de triage IA), `interconsultation_score` / `interconsultation_threshold` (int 1..4; el score sale del `ai_output` guardado, nunca del cliente), `interconsultation_decision` (`pending|accepted|dismissed|not_applicable`; **decisión médica final**), `interconsultation_specialty`, `interconsultation_notes` (validadas por el médico; no inventadas por IA), `interconsultation_decided_at` (timestamptz).

- **Regla de umbral**: `INTERCONSULTATION_SCORE_THRESHOLD = 3` (`lib/consultations/follow-up.ts`). Al generar el análisis (`POST /api/clinical-analysis`), si `triage.scoreNumerico ≥ 3` se persiste `suggested_by_score=true`, `score`, `threshold` y `decision='pending'`; si `< 3`, `suggested_by_score=false`, `score`, `threshold` y `decision='not_applicable'`. Esto se escribe en el **mismo update** que `ai_output`, pero **`ai_output` no se modifica** (son columnas separadas e inmutable la salida IA). La sugerencia **no** es decisión médica.
- `PATCH /api/consultations/:id/follow-up` (Sesión 13): guarda la próxima consulta y la **decisión médica** de interconsulta. Sesión + RLS, sin service role; no acepta `doctorId` del cliente; consulta ajena/inexistente → 404 indistinguible; sin sesión → 401; payload inválido (`.strict()`) → 400; estado `draft`/`transcribed` → 409. La interconsulta solo se decide si hay análisis con score (sin análisis, la única decisión válida es `not_applicable`); el score/umbral/sugerencia se **recalculan server-side** desde el `ai_output`, nunca del cliente. Constraints en DB: dominio de `decision`, `score`/`threshold` en 1..4, y coherencia `required`↔`fecha` (compatibles con filas legacy en null).

### Métricas base de uso (Sesión 14)

Capa de instrumentación para métricas **agregadas y no clínicas** (cantidad de consultas, horas de uso, modalidad de carga, actividad por usuario). Esta sesión deja la base de datos + helpers; **no** construye dashboards ni panel admin.

**Campos de timing/uso en `consultations`** (migración `0008`): `input_mode` (`unknown|audio|manual|mixed`; default `unknown`; métrica técnica, no dato clínico), `recording_duration_seconds` (int `[0, 28800]`; default 0; **duración aproximada de la grabación**, el audio nunca se guarda), `summary_confirmed_at` / `ai_generated_at` (timestamptz; momento de cada transición), `last_activity_at` (timestamptz, default `now()`; última actividad relevante — creación/resumen/análisis/validación/seguimiento/descarga). `created_at` y `validated_at` ya existían. El cliente reporta `input_mode`/`recording_duration_seconds` al confirmar el resumen (`PATCH .../summary`), revalidados defensivamente server-side (negativa/absurda → 400).

**Tabla `consultation_usage_events`** (append-only, RLS por médico): `id`, `doctor_id` (→`doctors`), `consultation_id` (→`consultations`, nullable), `event_type` (dominio cerrado por constraint), `duration_seconds` (int nullable `[0,28800]`), `metadata` (jsonb), `created_at`. Eventos: `consultation_created`, `clinical_summary_confirmed`, `clinical_analysis_generated`, `clinical_analysis_validated`, `followup_updated`, `final_report_downloaded`, `recording_used`, `manual_input_used`. **RLS**: INSERT/SELECT de eventos propios (insert exige `doctor_id = auth.uid()` y, si hay `consultation_id`, que la consulta sea propia); **sin** policy de UPDATE/DELETE (append-only, igual que `audit_logs`). Índices por `(doctor_id, created_at)`, `(doctor_id, event_type)` y `consultation_id`.

**Metadata permitida** (sanitizada por `usageEventMetadataSchema` en `lib/metrics/types.ts`, `.strict()` — claves no permitidas ⇒ se descarta la metadata entera): `status`, `inputMode`, `hasRecordingDuration`, `validationActionCounts {accepted,edited,rejected}`, `format: "pdf"`, `promptVersion`, `modelUsed`, `interconsultationSuggestedByScore`, `interconsultationScore (1..4)`, `followUpRequired`, `hasFollowUpDate`, `hasFollowUpNotes`, `interconsultationDecision`, `hasInterconsultationNotes`. **Prohibido** (no tiene clave por diseño): resumen clínico, transcripción, output IA, prompts, nombres, DNI, email, teléfono, dirección, notas médicas/seguimiento, especialidad de interconsulta.

**`audit_logs` vs `consultation_usage_events`**: ambas append-only y sin PHI, pero con propósitos distintos. `audit_logs` es la **traza clínica/legal** por consulta (quién hizo qué transición; mantiene su acción `final_report_downloaded`, `clinical_followup_updated`, etc.). `consultation_usage_events` es la **capa de producto** para métricas agregables de uso. Se mantienen separadas a propósito.

**Helpers/endpoint**: `lib/metrics/usage-events.ts` (`recordUsageEvent`, server-side, sanitiza metadata, clampa duración, **tolerante a fallos** — nunca rompe el flujo clínico) y `lib/metrics/queries.ts` (`getDoctorUsageSummary`, `getCurrentDoctorUsageSummary`, `getDoctorUsageDailySeries`, todos RLS-bound, sin leer `clinical_summary`/`ai_output`/`doctor_validated_output`). `GET /api/metrics/usage-summary` devuelve los agregados del médico autenticado (sesión + RLS, sin service role, sin PHI).

**Panel admin de uso por profesional (Sesión 15)**: `lib/admin/usage-analytics.ts` (`getAdminDoctorUsageRows`/`getAdminUsageOverview` + `summarizeUsageOverview` puro) agrega por `doctor_id` con `createAdminClient()` (**service role**), **solo detrás de `requireAdmin()`**. Lee únicamente columnas técnicas de `doctors` (id/nombre/email/matrícula/alta), `consultations` (`status`, `input_mode`, `recording_duration_seconds`, `created_at`, `last_activity_at`) y `consultation_usage_events` (`doctor_id`, `event_type`, `created_at` — la metadata **no se lee**, solo se cuentan `final_report_downloaded` y `followup_updated`). Filtro de rango `7d|30d|90d|all` (default 30d, `lib/admin/usage-range.ts`) sobre `created_at`. No agrega columna ni tabla (reusa la base de la Sesión 14) y **no** lee contenido clínico ni PII de pacientes.

### Dashboard configurable del médico (Sesión 16)

Dashboard de uso **propio** en la home protegida `/`: cards + gráficos simples (Recharts) que el médico **elige visualizar**. Todo agregado y no clínico; nada de PII de pacientes.

**Tabla `doctor_dashboard_preferences`** (migración `0009`): `doctor_id` (PK, →`doctors`, `on delete cascade`), `enabled_metrics` (jsonb, default `'[]'`, check `jsonb_typeof = 'array'`), `created_at`, `updated_at`. **Una fila por médico.** Configuración puramente **visual**: NO contiene datos clínicos ni PII. **RLS**: SELECT/INSERT/UPDATE de la fila propia (`doctor_id = auth.uid()`); **sin** policy de DELETE (se gestiona por upsert). La validación fuerte de claves vive en la app (Zod), no en la DB.

**Dominio de métricas** (`lib/dashboard/metrics.ts`): 11 claves cerradas — `total_consultations`, `validated_consultations`, `recording_hours`, `average_recording_duration`, `pdf_downloads`, `input_mode_distribution`, `daily_activity`, `status_distribution`, `gender_distribution`, `age_distribution`, `last_activity` — con catálogo de presentación, defaults, `normalizeEnabledMetrics` (descarta inválidas/duplicados, tope 12) y `updateDashboardPreferencesSchema` (`.strict()`, sin duplicados). **`pathology_distribution` (distribución por patologías) queda fuera de alcance**: requiere leer diagnósticos orientativos y normalizarlos (CIE-10/terminología) sin convertirlos en diagnósticos cerrados — decisión clínica/terminológica de otra sesión.

**Helpers/endpoint**: `lib/dashboard/preferences.ts` (`getDoctorDashboardPreferences`/`upsertDoctorDashboardPreferences`, `doctor_id` de `auth.getUser()`, lectura tolerante → defaults) y `lib/dashboard/queries.ts` (`getDoctorDashboardData`, RLS-bound). Las distribuciones leen solo: de `consultations` `status` e `input_mode` (buckets disjuntos); de `patients` **solo** `gender`, `birth_date` y `age` legacy (edad calculada en la app; buckets `0-17/18-29/30-44/45-59/60-74/75+/No informada`; género con label amigable). **Solo agregados por bucket, nunca pacientes individuales ni nombre/DNI/contacto.** `GET`/`PATCH /api/dashboard/preferences` (sesión + RLS, payload `.strict()`, sin service role, sin `doctorId` del cliente). `GET /api/metrics/usage-summary` se mantiene.

### Gestión de cuentas de médicos desde `/admin` (Sesión 17)

`/admin` suma acciones de ciclo de vida de cuenta sobre médicos ya invitados, todas re-verificando admin server-side (`getCurrentUser()` + `isCurrentUserAdmin()`, defensa en profundidad sobre el `requireAdmin()` de la page) con `createAdminClient()` (service role).

**`doctors.deactivated_at`** (migración `0010`, timestamptz nullable; `null` = cuenta activa): baja **lógica**, nunca se borra la cuenta ni sus datos clínicos. La setea/limpia solo `lib/admin/doctors.ts` (`deactivateDoctor`/`reactivateDoctor`), en conjunto con un ban de Supabase Auth (`ban_duration` ≈100 años reversible con `"none"`) que bloquea logins nuevos e invalida refresh tokens. `deactivated_at` es la fuente de verdad para la UI (`/admin`) y para el layout protegido (bloquea sesiones ya abiertas). Al desactivar se revocan además los resets de contraseña `pending` del médico. `updateDoctorProfile` actualiza `name`/`license_number` (el email de login no se toca).

**Tabla `password_reset_requests`** (migración `0010`): reset de contraseña por link de un solo uso, espejo del patrón de `doctor_invitations`. `id`, `doctor_id` (→`doctors`), `token_hash` (text, unique — SHA-256 del token crudo; **el token crudo nunca se persiste ni se loguea**), `status` (`pending|used|revoked|expired`, default `pending`), `created_by` (→`auth.users`, admin que lo generó), `expires_at`, `created_at`, `used_at`. Índice único parcial `uniq_pending_reset_per_doctor` garantiza **a lo sumo un reset `pending` por médico** (la app pre-chequea antes de insertar; el índice es la garantía real ante carreras). Sin DELETE: el ciclo de vida es `pending → used/revoked/expired`. **RLS**: SELECT/INSERT/UPDATE solo `is_app_admin()` (sesión + RLS de admin, no service role para decidir); el flujo público `/reset-password/<token>` no pasa por estas policies — resuelve el token con service role vía `lib/admin/password-resets.ts` (`getPasswordResetByRawToken`/`consumePasswordReset`), igual que `accept_doctor_invitation` para invitaciones.

**Flujo**: `createPasswordReset(doctorId, actorId)` valida que el médico exista, no esté desactivado y no tenga un `pending` ya, genera el token (mismo generador que invitaciones) y devuelve el token crudo **una sola vez** (se muestra en la UI del admin, nunca se vuelve a mostrar). `consumePasswordReset(rawToken, newPassword)` hace un **claim atómico** (`pending` + no vencido → `used`, evita doble consumo concurrente), revalida que el médico siga activo (defensa ante carrera desactivación↔consumo) y cambia la contraseña vía Supabase Auth Admin; si el cambio de contraseña falla, revierte el claim para que el link siga siendo utilizable. `revokePasswordReset(resetId, actorId)` marca `revoked` solo si estaba `pending` (no-op silencioso si no).

**`admin_audit_logs.action` amplía su dominio** (constraint reemplazado en `0010`) con `password_reset_created`, `password_reset_used`, `password_reset_revoked`, `doctor_deactivated`, `doctor_reactivated`, `doctor_updated`, sumándose a los ya existentes `doctor_invitation_created|revoked|accepted`. `password_reset_used` se audita con `actor_id = doctor_id` (el propio médico, igual que `doctor_invitation_accepted`); el resto con `actor_id` = admin.

### Feedback del médico sobre el análisis IA (Sesión 18)

`consultations` agrega (migración `0011`) feedback **opcional** del médico sobre el análisis IA ya generado: `ai_feedback_rating` (text; check `useful|not_useful` o `null`), `ai_feedback_comment` (text libre; **PUEDE contener texto clínico** — el médico escribe lo que quiera sobre por qué el análisis le sirvió o no), `ai_feedback_at` (timestamptz; se pisa en cada edición). Check de coherencia: `comment`/`at` solo pueden estar seteados si hay `rating`. Es una métrica de **producto** (calidad percibida de la IA), no un dato clínico del paciente — pero el comentario libre está tratado con el mismo cuidado que PHI porque el médico podría, sin darse cuenta, escribir algo del caso ahí.

`PATCH /api/consultations/:id/ai-feedback` (Sesión 18): guarda/edita el rating + comentario. Sesión + RLS, sin service role; no acepta `doctorId` del cliente; consulta ajena/inexistente o `id` no-uuid → 404 indistinguible; sin sesión → 401; payload inválido (`.strict()`, `rating` fuera de dominio, campo extra) → 400; estado `draft`/`summarized`/legacy `transcribed` → 409 (solo `ai_generated`/`validated`). **Editable**: reenviar pisa rating/comentario/fecha (incluye "borrar" el comentario si no se reenvía). **Nunca modifica `ai_output`** (columnas separadas, igual criterio que seguimiento clínico). Audit `ai_feedback_submitted` con `after: {status, rating, hasComment}` — **nunca el texto**. Usage event `ai_feedback_submitted` con `metadata: {status, aiFeedbackRating, hasAiFeedbackComment}` — tampoco el texto.

**`consultation_usage_events.event_type`** amplía su dominio (constraint reemplazado en `0011`) con `ai_feedback_submitted`, sumándose a los ya existentes (`consultation_created`, `clinical_summary_confirmed`, `clinical_analysis_generated`, `clinical_analysis_validated`, `followup_updated`, `final_report_downloaded`, `recording_used`, `manual_input_used`). La metadata permitida (`usageEventMetadataSchema`, `.strict()`) suma `aiFeedbackRating` (`useful|not_useful`) y `hasAiFeedbackComment` (bool) — el comentario en sí **no tiene clave** en el whitelist, por lo que un intento de incluirlo haría descartar la metadata entera.

**Analytics admin** (`lib/admin/usage-analytics.ts`, Sesión 15, extendido en Sesión 18): la fila por médico suma `aiFeedbackUseful`/`aiFeedbackNotUseful`, contados leyendo **directamente** `consultations.ai_feedback_rating` (columna, no evento) — **nunca** `ai_feedback_comment`. `components/admin/admin-doctor-usage-table.tsx` muestra la columna "Feedback IA" como `Útil N · No útil N` (o `—` sin feedback).

### Exportación a PDF (Sesión 10)

`GET /api/consultations/:id/final-report` genera **on-demand** un informe clínico validado en PDF y lo devuelve como descarga (`Content-Disposition: attachment`, `Cache-Control: no-store`). El PDF **no se persiste** (ni en disco ni en Supabase): se arma en memoria server-side (sesión + RLS, sin service role) a partir de `clinical_summary` + `doctor_validated_output` (nunca `*_transcript`, deprecadas). Solo se exporta para consultas `validated` (409 en otro estado). Las secciones rechazadas no incluyen el contenido IA; los diferenciales se rotulan como impresión clínica validada, nunca diagnóstico cerrado.

### Shape de `doctor_validated_output` (Sesión 7)

Contrato real: `clinicalValidationSchema` en `lib/schemas/clinical-validation.ts` (versión `clinical-validation.v1`). Lo escribe únicamente `PATCH /api/consultations/:id/validate` y permite reconstruir qué generó la IA vs. qué firmó el médico:

```ts
{
  sourceAiMetadata: { promptVersion: string; modelUsed: string },  // debe coincidir con ai_output.metadata
  sections: [{
    sectionKey: "resumenClinico" | "datosClinicosEstructurados" | "triage"
      | "diagnosticosDiferenciales" | "pautasAlarma" | "preguntasFaltantes"
      | "sugerenciasMedicas" | "limitaciones" | "disclaimer",   // las 9, obligatorias, sin duplicados
    label: string,                       // canónico, fijado por el servidor
    action: "accepted" | "edited" | "rejected",
    original: unknown,                   // SIEMPRE reconstruido server-side desde ai_output
    final: unknown | null,               // accepted ⇒ copia del original; edited ⇒ texto del médico; rejected ⇒ null
    note?: string,                       // obligatoria si rejected (motivo)
  }],
  validationNotes?: string,              // espejo de la columna validation_notes
  validatedByDoctorAt: string,           // ISO; espejo de la columna validated_at
  validationVersion: "clinical-validation.v1",
}
```

Invariantes (forzadas por Zod + endpoint): `rejected` ⇒ `final = null` y `note` no vacía; `edited` ⇒ `final` texto no vacío; `accepted` ⇒ `final` = original copiado por el servidor. **`ai_output` nunca se modifica** — el update de validación no incluye esa columna.

> El mapeo del formulario legacy (campos `nombreApellido`/`pteid`/etc. y clínicos sueltos → `structured_data`) fue eliminado junto con el formulario en Sesión 5. Las filas creadas en Sesión 4 conservan ese `structured_data` legacy y se leen tal cual.

Los strings clínicos se guardan literales: **"no informa" nunca se normaliza a "niega"/"ausente"**.

Principios:

- `aiOutput` y `doctorValidatedOutput` **siempre separados**: trazabilidad de qué dijo la IA vs. qué firmó el médico.
- `clinicalSummary` es la entrada clínica persistida (resumen NO literal). La transcripción literal **no se guarda** (Sesión 8 — minimización legal, ADR-017): solo vive efímera en el cliente durante el flujo.
- `promptVersion` + `modelUsed` obligatorios en toda consulta con IA.
- Campos de paciente opcionales: el MVP funciona incluso con paciente anónimo/ficticio.

## SQL inicial propuesto (Supabase)

> **Implementado en migraciones.** `doctors` (tabla + sus 3 políticas RLS) vive en `supabase/migrations/0001_doctors_auth_base.sql` (Sesión 2). El resto (enums, `patients`, `consultations`, `audit_logs`, índices, RLS y políticas) vive en `supabase/migrations/0002_clinical_schema.sql` (Sesión 3). Las migraciones son la fuente de verdad; el SQL de abajo es la referencia conceptual. Nota: `0002` endurece dos cosas respecto de este borrador — los `with check` de insert/update en `consultations` impiden vincular un paciente de otro médico, y el insert de `audit_logs` exige que la consulta sea propia además de `actor_id = auth.uid()`. Aislamiento verificado localmente (ver [SUPABASE_RLS_TEST_PLAN.md](./SUPABASE_RLS_TEST_PLAN.md)); pendiente repetir contra el proyecto Supabase real.

```sql
-- Extensiones
create extension if not exists "pgcrypto";

-- ENUMs
-- 'summarized' agregado en 0004 (Sesión 8); 'transcribed' queda como legacy.
create type consultation_status as enum ('draft', 'transcribed', 'summarized', 'ai_generated', 'validated');
-- patient_gender agregado en 0005 (Sesión 9); el legacy patient_sex fue dropeado.
create type patient_gender as enum ('female', 'male', 'non_binary', 'other', 'unknown');

-- Médicos (1:1 con auth.users)
-- deactivated_at agregado en 0010 (Sesión 17): baja lógica, null = activa.
create table doctors (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null,
  license_number text not null,
  email text not null,
  organization_id uuid,
  created_at timestamptz not null default now(),
  deactivated_at timestamptz
);

-- Resets de contraseña por link de un solo uso (0010, Sesión 17)
create table password_reset_requests (
  id uuid primary key default gen_random_uuid(),
  doctor_id uuid not null references doctors (id),
  token_hash text not null unique,   -- SHA-256 del token crudo; el crudo nunca se persiste
  status text not null default 'pending'
    check (status in ('pending', 'used', 'revoked', 'expired')),
  created_by uuid references auth.users (id),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  used_at timestamptz
);
-- A lo sumo un reset pending por médico:
create unique index uniq_pending_reset_per_doctor
  on password_reset_requests (doctor_id) where status = 'pending';
alter table password_reset_requests enable row level security;
-- RLS: solo is_app_admin() (select/insert/update); sin DELETE.

-- Pacientes
-- Ficha administrativa extendida agregada en 0006 (Sesión 12): first_name,
-- last_name, birth_date, nationality, address, locality, country, postal_code,
-- phone, email, coverage_status (check with_coverage|without_coverage|unknown)
-- y complementary_studies. Toda esa PII administrativa está comentada en la
-- migración como "no enviar a IA ni loguear".
create table patients (
  id uuid primary key default gen_random_uuid(),
  doctor_id uuid not null references doctors (id),
  full_name text,
  dni text,
  age int check (age between 0 and 130),
  gender patient_gender default 'unknown',
  coverage text,
  created_at timestamptz not null default now()
  -- + columnas administrativas de 0006 (ver arriba)
);

-- Consultas
create table consultations (
  id uuid primary key default gen_random_uuid(),
  doctor_id uuid not null references doctors (id),
  patient_id uuid references patients (id),
  status consultation_status not null default 'draft',
  clinical_summary text,                          -- resumen clínico NO literal (Sesión 8, migración 0004)
  original_transcript text not null default '',   -- DEPRECADA (Sesión 8): no se escribe ni se lee
  corrected_transcript text,                      -- DEPRECADA (Sesión 8): no se escribe ni se lee
  structured_data jsonb not null default '{}',
  ai_output jsonb not null default '{}',
  doctor_validated_output jsonb,
  validation_notes text,
  prompt_version text not null default '',
  model_used text not null default '',
  created_at timestamptz not null default now(),
  validated_at timestamptz
);

-- Audit log (append-only)
create table audit_logs (
  id uuid primary key default gen_random_uuid(),
  consultation_id uuid not null references consultations (id),
  actor_id uuid not null references doctors (id),
  action text not null,
  before jsonb,
  after jsonb,
  created_at timestamptz not null default now()
);

create index idx_patients_doctor on patients (doctor_id);
create index idx_consultations_doctor on consultations (doctor_id, created_at desc);
create index idx_audit_consultation on audit_logs (consultation_id, created_at);

-- RLS
alter table doctors enable row level security;
alter table patients enable row level security;
alter table consultations enable row level security;
alter table audit_logs enable row level security;

create policy "doctor reads own profile"  on doctors for select using (id = auth.uid());
create policy "doctor updates own profile" on doctors for update using (id = auth.uid());
create policy "doctor inserts own profile" on doctors for insert with check (id = auth.uid());

create policy "own patients select" on patients for select using (doctor_id = auth.uid());
create policy "own patients insert" on patients for insert with check (doctor_id = auth.uid());
create policy "own patients update" on patients for update using (doctor_id = auth.uid());
-- sin DELETE en MVP

create policy "own consultations select" on consultations for select using (doctor_id = auth.uid());
create policy "own consultations insert" on consultations for insert with check (doctor_id = auth.uid());
create policy "own consultations update" on consultations for update using (doctor_id = auth.uid());
-- sin DELETE en MVP

create policy "audit insert as self" on audit_logs for insert with check (actor_id = auth.uid());
create policy "audit select own consultations" on audit_logs for select
  using (exists (
    select 1 from consultations c
    where c.id = audit_logs.consultation_id and c.doctor_id = auth.uid()
  ));
-- sin UPDATE ni DELETE: append-only
```

## Datos sensibles

Esta base contiene **datos de salud** (categoría especialmente protegida — Ley 25.326 en Argentina) y PII:

| Dato | Dónde vive | Tratamiento |
|---|---|---|
| DNI | `patients.dni` | Opcional en MVP; minimizar; nunca en logs ni prompts |
| Nombre / apellido / nombre completo | `patients.first_name` / `last_name` / `full_name` | Opcional; no enviarlo a OpenAI (la IA no lo necesita) |
| Fecha de nacimiento / nacionalidad | `patients.birth_date` / `nationality` | Sesión 12; PII administrativa; protegida por RLS; no va a IA ni a logs |
| Domicilio / localidad / país / CP / teléfono / email del paciente | `patients.address` / `locality` / `country` / `postal_code` / `phone` / `email` | **Sesión 12**: ficha administrativa por requerimiento de gestión clínica. Protegida por RLS; **nunca** a OpenAI, logs ni audit logs |
| Cobertura | `patients.coverage` + `patients.coverage_status` | Opcional; `coverage_status` no inventa cobertura (null = no informado) |
| Estudios complementarios | `patients.complementary_studies` | Sesión 12; PII administrativa; no va a IA ni a logs |
| Datos clínicos (síntomas, antecedentes, alergias, diagnósticos) | `consultations.*` | Núcleo del producto; protegido por RLS; nunca en logs |
| Resumen clínico (NO literal, validado por el médico) | `consultations.clinical_summary` | Dato de salud; protegido por RLS; nunca en logs ni en mensajes de error |
| Transcripción literal | **No se persiste** (Sesión 8) | Efímera/tránsito: vive solo en el cliente durante el flujo y se descarta. Columnas `*_transcript` deprecadas |
| Audio | **No se persiste** | Ver [SECURITY_AND_PRIVACY.md](./SECURITY_AND_PRIVACY.md) |

Reglas:

- **Minimización**: solo se guarda lo que el flujo clínico necesita.
- **No PHI en logs** (server ni browser). Loguear IDs, estados y duraciones, nunca contenido.
- **No PII innecesaria en prompts**: a OpenAI van datos clínicos y edad/género si aportan, no nombre/DNI/contacto.
- Borrado/anonimización: fuera del MVP, pero el modelo (FKs, soft-delete futuro) no lo bloquea.

## UX-05: pacientes, búsqueda y edición explícita

Migración forward-only `202609160001_ux05_patient_admin.sql`:

- `patients.admin_version integer NOT NULL DEFAULT 1`; trigger incrementa en cada actualización.
- Índices de orden por médico/fecha/ID y médico/paciente/fecha/ID. Sin unicidad documental.
- RPC de búsqueda `ux05_search_patients` / `ux05_search_consultations`: SECURITY INVOKER,
  permisos authenticated, RLS existente, `auth.uid()` explícito, máximo 21 filas (20 + señal de página).
  Reciben texto por POST; no leen contenido clínico ni devuelven ficha extendida.
- RPC administrativa `ux05_write_patient`: lista cerrada de columnas, médico de `auth.uid()`,
  lock transaccional por médico, versión esperada para edición y confirmación explícita ante DNI
  coincidente. Solo el ID se usa al seleccionar desde una nueva consulta. Ver ADR-021.
- Sin cambios en `consultations.patient_id`, máquina de estados, IA, feedback, seguimiento o retención.

API de alta de consulta (discriminada, estricta):

```json
{ "patient": { "kind": "anonymous" } }
{ "patient": { "kind": "existing", "patientId": "UUID autorizado" } }
{ "patient": { "kind": "new", "data": { "firstName": "Ficticio" } } }
```

`POST /api/patients`: `{data: ficha, confirmDocumentMatch?: boolean}`.
`PATCH /api/patients/[id]`: `{data: camposEditados, version: entero, confirmDocumentMatch?: boolean}`.
`confirmDocumentMatch` también es opcional en `patient.kind=new`; solo se envía desde UI tras
confirmación de guardar una ficha separada. No implica identidad clínica ni fusión.
`GET /api/patients/[id]` devuelve ficha autorizada/versionada; ajeno/inexistente → mismo 404.

`POST /api/patients/search`: `{query?, cursor?, before?}`.
`POST /api/consultations/search` agrega `patientId?`, `status?`, `from?`, `to?`.
Respuestas `{patients|consultations, before, next}` sin total ficticio ni descarga de la base completa.
GET de consultas se conserva como primera página acotada. Ya no devuelve `structured_data` ni
campos administrativos extendidos. La lectura de detalle y formatos clínicos legacy no cambia.

## UX-04B: revisión parcial separada (activa en local)

Migración forward-only `202609180001_ux04b_partial_review.sql`, sin aplicación durable local.
Ver [ADR-022](DECISIONS.md#adr-022-revisión-parcial-recuperable-y-retención-acotada--ux-04b)
y [pruebas/pendientes](ux/evidence/ux-04b/implementacion/README.md).

- `partial_reviews`: PK `consultation_id`, propietario, contenido `partial-review.v1`, referencia
  SHA-256 al original canónico, última operación (ID/tipo/versión esperada), creación, último cambio
  efectivo y vencimiento. Máximo nueve secciones únicas, textos 20.000, notas 2.000/5.000.
  Precarga sin modificación representada por referencia, reconstruida en servidor; no copia del original.
- `partial_review_cycles`: PK consulta, generación UUID, versión creciente, estado técnico
  active/discarded/expired/validated y cierre. Sin contenido, decisiones ni hash de texto parcial.
  Ligado al ciclo de vida de la consulta; no cambia retención de la consulta.
- `ux04b_activation`: compuerta operativa cerrada por defecto, sin grants de usuario/admin.
  No se incluye un mecanismo de activación en UI ni una variable pública para sortearla.
- RLS de contenido: solo propietario activo y contenido vigente, con activación habilitada.
  Sin INSERT/UPDATE/DELETE directos; sin grants de service role. Marcador sin lectura clínica.
- RPC `ux04b_review`: read/create/save/discard con sesión, médico activo y ownership explícitos.
  Lock de perfil y consulta; no SQL dinámico. ID ajeno/inexistente indistinguible. `ux04b_validate`
  comparte lock, valida el token de previa y cierra/elimina parcial junto al resultado final.
- `ux04b_purge`: restringida a operador; `ux04b_cleanup_tick` la ejecuta con pg_cron cada
  cinco minutos (migración 202609210001). `ux04b_cleanup_status` guarda solo fechas/código
  técnico; `ux04b_cleanup_health` permite lectura operativa a service_role para /admin.
  La RLS bloquea al vencer incluso si el job falla. Instalado y probado solo en local.
- Consultations continúa `ai_generated` hasta confirmación final. Resumen/paciente/ai_output
  permanecen; audio y transcripción no entran en la nueva entidad. PDF/métricas/seguimiento/feedback
  no leen la revisión parcial. Auditoría parcial exclusivamente técnica, sin decisiones por sección.

D22-04 está comprobada en local y remoto; ver [migraciones y purga programada](ux/evidence/2026-09-21-migraciones-remotas/README.md).
La recuperación remota se activó después de publicar y comprobar la app compatible. Desde el 2026-09-21
se acepta reaparición de revisiones tras restaurar; no se exige reconciliación/purga especial
ni aprobación de plazo residual de copias/WAL como condición de activación.
Las pruebas del 2026-09-21 usan persistencia real local y peticiones concurrentes;
ver `docs/ux/evidence/2026-09-21-prueba-local/README.md`.

### Directorio de pacientes (2026-09-24)

`patient_directory` (migración `202609240001`) es una lectura SECURITY INVOKER/RLS, sin doctorId de cliente.
Agrega por paciente propio los pendientes del dominio de Inicio, última consulta por creación y existencia
de seguimiento requerido hoy/futuro. Aplica búsqueda/filtro/orden global antes del límite 11 (10 visibles),
con cursores por clave de orden e ID y corte de creación. Devuelve total propio y filtrado por separado.
`POST /api/patients/directory` valida filtros; `POST /api/patients/[id]/quick` autoriza la ficha y lee contacto,
dos consultas recientes y seguimientos en lotes de cinco. No se leen outputs clínicos ni notas para el directorio.
No modifica tablas de negocio, estados, editor versionado ni el buscador compartido UX-05.

## Hospitales y agenda compartida (2026-09-30)

Migraciones `202609300001`–`202609300006`. Cada médico preexistente recibe un hospital ficticio exclusivo, conservando sus identificadores y todos sus pacientes y consultas. Las nuevas invitaciones especifican hospital y rol. No hay traslado de registros entre hospitales ni fusión de pacientes.

- `hospitals`: nombre, zona horaria IANA y estado activo. La zona no cambia cuando existen reservas.
- `staff_profiles`: una pertenencia por usuario Auth, rol `doctor|secretary`, identidad administrativa, baja lógica y duración habitual. `doctors` mantiene matrícula y perfil profesional. El trigger sincroniza sus cambios y bajas con el perfil de personal; el rol de administrador general permanece independiente.
- `patients.hospital_id`: pertenencia compartida. La columna histórica `doctor_id` conserva al **creador** y referencia ahora `auth.users`; también admite altas realizadas por secretaría. Nunca se usa como permiso de pertenencia. Las escrituras se realizan por RPC versionada. Los datos clínicos complementarios se excluyen de la proyección administrativa.
- `consultations.hospital_id`: pertenencia inmutable; `doctor_id` sigue siendo el autor. Las sesiones, borradores y audios siguen siendo privados. `hospital_history` y `confirmed_document` exponen a los médicos del hospital solamente versiones confirmadas de otros autores. Una corrección abierta conserva la última versión confirmada disponible para colegas.
- `schedule_rules` y `schedule_exceptions`: disponibilidad semanal con vigencia y aperturas/bloqueos por fecha. La ausencia no cancela ni desplaza reservas.
- `schedule_appointments`: reserva o llegada sin turno, paciente, profesional, estado, tiempos operativos, duración, versión, actor, consultorio informativo, motivo y excepción autorizada. Distingue la consulta que originó el control de la consulta realizada al atenderlo.
- `schedule_requests`: controles delegados, plazo administrativo, solicitante original, estado de contacto y turno resultante. Reasignar no cambia al solicitante. Cancelar, marcar ausente o registrar retiro reabre la solicitud vinculada.
- `schedule_operations`: operaciones idempotentes por actor y UUID, con hash del pedido y respuesta confirmada. `hospital_audit`: registro administrativo de cambios y lecturas explícitas de documentos confirmados; no incluye audios ni borradores.

`clinical_appointments` queda como referencia histórica de solo lectura para citas: sus registros activos se importan a solicitudes pendientes de revisión, sin ocupar automáticamente horarios. Las fechas de seguimiento clínico nunca se convierten solas en reservas.

Las mutaciones de agenda y las operaciones clínicas que pueden completar una atención toman primero un bloqueo transaccional por hospital. Esta granularidad prioriza la integridad en la escala actual: reserva, superposición, cambio de disponibilidad y resolución de solicitud se comprueban dentro de la misma transacción. Los índices únicos impiden atender simultáneamente a dos pacientes con el mismo médico o atender al mismo paciente con dos médicos. Los vínculos entre hospital, profesional, paciente, turno y consulta tienen claves foráneas compuestas.

Los turnos normales no se superponen. El médico puede autorizar excepciones propias con motivo; secretaría no puede. Ninguna excepción permite superponer la misma ficha de paciente entre profesionales. Las coincidencias documentales no fusionan fichas: los pacientes duplicados con distintos identificadores requieren revisión humana.

`/api/scheduling` ofrece lectura por día o semana, huecos disponibles y comandos validados. `POST ?preview=1` simula modificaciones de disponibilidad en una subtransacción revertida y devuelve los turnos afectados. El guardado posterior vuelve a comprobar permisos, versiones y disponibilidad. Los clientes actualizan cada cinco segundos mientras la vista está visible y recuperan operaciones inciertas con el mismo identificador.
