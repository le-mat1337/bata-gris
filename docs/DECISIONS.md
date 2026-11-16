# Registro de decisiones técnicas (ADRs)

Formato simple. Estados posibles: Propuesta · Aceptada · Reemplazada.

---

## ADR-001: Migrar de Firebase a Supabase

### Estado
Aceptada (2026-06-10)

### Contexto
El prototipo usa Firestore client-side sin auth ni reglas: datos clínicos legibles/escribibles por cualquiera, modelo documental sin integridad, médico hardcodeado en cada write. El dominio (médicos, pacientes, consultas, auditoría) es relacional y exige ownership estricto.

### Decisión
Migrar persistencia, auth y autorización a Supabase (Postgres + Auth + RLS). Plan en [SUPABASE_MIGRATION_PLAN.md](./SUPABASE_MIGRATION_PLAN.md).

### Consecuencias
Modelo relacional con FKs y constraints; aislamiento por médico garantizado por la base; migraciones SQL versionadas; se elimina todo el código Firebase. Costo: trabajo de migración (Sesiones 2–4) y aprender RLS.

---

## ADR-002: Usar Next.js 16

### Estado
Aceptada (2026-06-10) — pendiente de ejecución (Sesión 1)

### Contexto
El repo está en Next 15.2.4. Next 16 es el target del stack (Turbopack default, App Router maduro). El upgrade tiene breaking changes manejables (ver [TECH_STACK.md](./TECH_STACK.md)).

### Decisión
Actualizar a `next@^16` con el codemod oficial, en una sesión dedicada, después de pinear dependencias y reactivar verificación de build. No se actualizó a ciegas en la sesión de documentación.

### Consecuencias
Script `lint` debe migrar fuera de `next lint`; build con Turbopack; requiere verificación manual del flujo de grabación.

---

## ADR-003: Supabase Auth como autenticación

### Estado
Aceptada (2026-06-10)

### Decisión
Email/password con Supabase Auth en MVP. La identidad del médico es `auth.users.id`, referenciada por la tabla `doctors`. Sin roles adicionales en MVP.

### Consecuencias
Un solo sistema para auth y autorización (RLS usa `auth.uid()`); los route handlers derivan identidad del token, nunca del body.

---

## ADR-004: Supabase Postgres + RLS para autorización

### Estado
Aceptada (2026-06-10)

### Decisión
RLS activada en todas las tablas; políticas `doctor_id = auth.uid()`; `audit_logs` append-only; sin `DELETE` en tablas clínicas en MVP.

### Consecuencias
El aislamiento de datos no depende del código de aplicación. El service role bypasea RLS → prohibido en cliente (ADR implícito en [SECURITY_AND_PRIVACY.md](./SECURITY_AND_PRIVACY.md)).

---

## ADR-005: OpenAI como proveedor de IA (modelos de terceros)

### Estado
Aceptada (2026-06-10)

### Decisión
Transcripción y análisis estructurado con modelos de OpenAI vía API, usando Vercel AI SDK (`generateObject`) para outputs estructurados.

### Consecuencias
Dependencia de un tercero (mitigada por schemas Zod propios que permiten cambiar de proveedor); minimizar PII enviada; revisar términos de retención antes del piloto.

---

## ADR-006: No fine-tuning ni modelos propios en MVP

### Estado
Aceptada (2026-06-10)

### Decisión
Solo prompting + structured outputs sobre modelos de terceros.

### Consecuencias
Menor costo y complejidad; la calidad se gestiona con prompt versioning y casos de prueba, no con entrenamiento.

---

## ADR-007: No guardar audio por defecto

### Estado
Aceptada (2026-06-10)

### Decisión
El audio viaja browser → server → OpenAI y se descarta. Se persiste transcripción + metadatos. Almacenar audio en el futuro requiere un nuevo ADR con consentimiento específico, cifrado y política de retención.

### Consecuencias
Menos superficie de riesgo (dato biométrico); no se puede re-transcribir a posteriori (aceptado).

---

## ADR-008: Separar output IA de output validado por el médico

### Estado
Aceptada (2026-06-10)

### Decisión
`ai_output` (crudo, inmutable) y `doctor_validated_output` (lo que el médico aceptó/editó) son campos separados, junto con `original_transcript` / `corrected_transcript`.

### Consecuencias
Trazabilidad total IA vs. médico; base para auditoría y para medir utilidad real de la IA.

---

## ADR-009: Sin diagnóstico autónomo

### Estado
Aceptada (2026-06-10)

### Decisión
La IA solo produce **diagnósticos diferenciales sugeridos** con evidencia a favor/en contra. Ninguna salida se presenta ni persiste como diagnóstico sin validación médica explícita.

### Consecuencias
El flujo exige la pantalla de validación por sección (Fase 3); lenguaje de UI y prompts regulado por [AI_GUARDRAILS.md](./AI_GUARDRAILS.md).

---

## ADR-010: Sin prescripción autónoma

### Estado
Aceptada (2026-06-10)

### Decisión
El schema de análisis **no contiene** tratamiento farmacológico (sin fármaco/dosis/frecuencia/vía). Las sugerencias se limitan a estudios y conductas "a considerar según criterio médico". Esto revierte el schema del prototipo, que generaba medicamentos con dosis.

### Consecuencias
Elimina el riesgo clínico más grave del prototipo; la prescripción queda 100% en manos del médico.

---

## ADR-011: Zod como contrato de outputs estructurados

### Estado
Aceptada (2026-06-10)

### Decisión
Todo output IA se valida con schemas Zod estrictos (enums cerrados, `.strict()`). JSON que no valida se rechaza, nunca se muestra parcial.

### Consecuencias
Los guardrails viven en el tipo, no solo en el prompt; cambiar de proveedor de IA no cambia el contrato.

---

## ADR-012: Prompt versioning

### Estado
Aceptada (2026-06-10)

### Decisión
Prompts como módulos versionados en `lib/prompts/`; cada generación guarda `prompt_version` y `model_used`; las versiones publicadas son inmutables.

### Consecuencias
Outputs comparables entre versiones con los casos ficticios; trazabilidad de qué prompt produjo qué análisis.

---

## ADR-013: Triage orientativo, no score clínico validado

### Estado
Aceptada (2026-06-10)

### Decisión
El triage (`bajo|moderado|alto|emergencia`, score 1–4) es orientativo y se etiqueta como tal en UI. No se presenta como ESI, Manchester ni instrumento validado.

### Consecuencias
Evita reclamo regulatorio/clínico indebido; la validación formal del score queda para fases futuras.

---

## ADR-014: Probabilidades cualitativas, no porcentajes numéricos

### Estado
Aceptada (2026-06-10)

### Decisión
Diagnósticos diferenciales con probabilidad `baja|media|alta`. Se elimina `probabilidad: number` del prototipo.

### Consecuencias
Se evita falsa precisión de un modelo no calibrado; más honesto frente al médico.

---

## ADR-015: Actualización de modelos OpenAI + edición excepcional de `clinical-analysis.v1` en el MVP

### Estado
Aceptada (2026-06-14) — complementa ADR-005, matiza ADR-012

### Contexto
La integración quedó con modelos desactualizados: transcripción en `whisper-1` y análisis en `gpt-4o-2024-08-06`. Además, hasta esta fecha el análisis nunca se había ejecutado contra OpenAI real (no había `OPENAI_API_KEY`): el contrato Zod ↔ modelo solo estaba validado con datos sembrados por SQL.

### Decisión
- Transcripción: `whisper-1` → `gpt-4o-transcribe` (`language: "es"`, prompt de contexto reforzado para español rioplatense). Audio no persistido; sin PHI en logs.
- Análisis: `gpt-4o-2024-08-06` → `gpt-5.4-mini`.
- `SYSTEM_PROMPT` de `clinical-analysis.v1` reescrito por secciones (ROL/PRIORIDAD/EXTRACCIÓN/TRIAGE/SUGERENCIAS/INCERTIDUMBRE/OUTPUT) conservando todos los guardrails; el schema Zod no cambia.
- **Excepción a ADR-012**: en lugar de abrir `clinical-analysis.v2`, se edita `v1` en su lugar mientras el prompt esté en estado MVP/desactualizado. La inmutabilidad de versiones publicadas vuelve a regir desde la próxima iteración (a partir de ahí, todo cambio ⇒ `v2`).

### Consecuencias
- `model_used` ahora registra `gpt-5.4-mini`; `prompt_version` sigue siendo `clinical-analysis.v1` (editar in-place rompe la comparabilidad estricta entre outputs de "la misma versión" — aceptado por ser MVP).
- `gpt-5.4-mini` es modelo de razonamiento: con AI SDK v4 (`generateObject`) falla intermitentemente con `AI_NoObjectGeneratedError` (502) y conviene reintentar. Mejora pendiente: retry app-level en `POST /api/clinical-analysis`.
- Verificado end-to-end con dos audios de consulta reales (smoke test; ver [NEXT_SESSIONS_PLAN.md](./NEXT_SESSIONS_PLAN.md)). El set de casos ficticios sistemático sigue siendo Sesión 8.

---

## ADR-016: Deployment cloud (Vercel + Supabase Cloud)

### Estado
Aceptada (2026-06-14)

### Contexto
Hasta esta fecha todo el desarrollo y la validación fueron 100% locales (Supabase CLI + Docker); no existía proyecto Supabase cloud ni deploy en Vercel. Se decidió montar el primer entorno cloud para demo/pruebas con **datos ficticios** (sigue siendo MVP/prototipo, no apto para pacientes reales). Detalle operativo en [DEPLOYMENT.md](./DEPLOYMENT.md).

### Decisión
- **Supabase Cloud**: organización, proyecto y ref **según el entorno** (ver dashboard de Supabase; pendiente migrar el recurso cloud al nombre BataGris), región `sa-east-1`. Migraciones aplicadas con `supabase db push` (dry-run previo); RLS verificada por SQL. La config de Auth se aplica con `supabase config push` y el `config.toml` del repo se **revierte** a sus valores locales (sigue siendo la fuente de verdad de **dev local**, no de cloud).
- **Vercel**: team y proyecto **según el entorno**, deploy por **CLI** (`vercel deploy`), **no** por integración Git cuando la cuenta GitHub local no tiene acceso de API al repositorio. Env vars en Production y Preview; `OPENAI_API_KEY` y `SUPABASE_SERVICE_ROLE_KEY` como **sensitive**.
- **Email confirmation DESACTIVADA**: decisión **temporal de MVP/testing** (igual que local), para crear/loguear médicos ficticios sin SMTP. Reactivar + configurar SMTP antes de cualquier piloto con usuarios reales.
- El camino normal sigue siendo **anon key + cookies de sesión + RLS**; el **service role NO se usa** en ningún route handler clínico (queda cargado en Vercel solo por paridad/uso administrativo futuro justificado). *(Actualizado: el uso administrativo se materializó tras `requireAdmin()` — invitaciones y, en Sesión 15, analytics de uso agregado; ver ADR-018. Nunca en route handlers clínicos.)*

### Consecuencias
- Production (URL según el entorno) es pública; los **previews** quedan detrás de Vercel Deployment Protection (requieren SSO) — por eso el smoke test funcional corrió contra Production.
- Tener el service role cargado en Vercel (aunque sin uso) es una superficie de ataque mínima; revisable más adelante.
- Ningún secreto se commitea ni se imprime; RLS nunca se desactiva. Aislamiento por médico re-verificado en cloud con dos cuentas ficticias (404 cruzado).
- Bug del Vercel CLI 54.5.0 al cargar env vars de Preview "para todas las branches": se usó la REST API de Vercel como workaround (se resuelve actualizando el CLI).

---

## ADR-017: Minimización legal de transcripciones — se persiste resumen clínico, no transcripción literal

### Estado
Aceptada (2026-06-22) — Sesión 8. Matiza ADR-007 (audio no persistido) y ADR-012 (prompt versioning).

### Contexto
Hasta esta sesión la app persistía la transcripción literal de la consulta (`original_transcript` + `corrected_transcript`). Una transcripción textual de una consulta médica es un dato de salud altamente sensible (Ley 25.326): conserva citas literales del paciente, muletillas y el detalle conversacional completo, con poco valor clínico adicional sobre una síntesis y mucha exposición legal/privacidad. El audio ya no se persistía (ADR-007); faltaba dar el mismo paso con el texto literal.

### Decisión
- **No se persiste transcripción literal.** La transcripción existe solo como dato **efímero**: audio → route handler → OpenAI → texto temporal en el cliente → resumen clínico → descarte. No se guarda en DB, ni en prompts, ni en logs ni en audit logs.
- La unidad persistida nueva es `consultations.clinical_summary` (texto): un **resumen clínico NO literal**, redactado/editado y confirmado por el médico, suficiente para alimentar el análisis orientativo.
- Nuevo estado `summarized` en el enum `consultation_status`. Flujo: `draft → summarized → ai_generated → validated`. `transcribed` queda como valor **legacy** (no se elimina del enum; ya no se escribe).
- Endpoints: se elimina `PATCH /api/consultations/[id]/transcription`; lo reemplaza `PATCH /api/consultations/[id]/summary` (persiste el resumen confirmado). Nuevo `POST /api/clinical-summary` genera un resumen asistido por IA desde la transcripción efímera **sin persistir nada**. `POST /api/clinical-analysis` pasa a leer `clinical_summary` (estado requerido `summarized`).
- Columnas `original_transcript`/`corrected_transcript`: **deprecadas**. La migración `0004_minimize_transcripts.sql` agrega `clinical_summary`, agrega el valor de enum y **redacta** (`original_transcript=''`, `corrected_transcript=null`) cualquier contenido literal existente. No se dropean todavía (deuda técnica): se documentan con `comment on column` y dejan de escribirse/leerse/mostrarse.
- Prompt de análisis: nueva versión **`clinical-analysis.v2`** (`lib/prompts/clinical-analysis.v2.ts`), porque el insumo cambió de transcripción literal a resumen clínico (cambio semánticamente relevante). `v1` se conserva inmutable para trazabilidad de outputs históricos; el literal `promptVersion` del schema acepta v1 **y** v2.

### Consecuencias
- **Sin constraint fuerte de DB**: no se agrega `check (status='draft' or clinical_summary is not null)` porque rompería las filas legacy `ai_generated`/`validated` (que tienen `clinical_summary=null`). La obligatoriedad "summarized ⇒ resumen presente" se valida en el endpoint.
- **Filas legacy**: una consulta `transcribed` (formato anterior) queda sin transcripción (redactada) y sin resumen; la UI la marca como "formato anterior, requiere reconstrucción manual" y no permite generar análisis. No se reconstruye el resumen desde la transcripción (ya no existe).
- Las filas `ai_generated`/`validated` previas siguen funcionando: su `ai_output` (v1) sigue siendo válido y renderizable; simplemente no muestran resumen/transcripción.
- Menor superficie legal/privacidad: el dato más sensible (la conversación literal) deja de existir at-rest. El audio (ADR-007) y ahora la transcripción literal son ambos efímeros.
- Deuda técnica: renombrar/dropear las columnas `*_transcript` y limpiar el valor `transcribed` del enum en una migración futura.

---

## ADR-018: Analytics admin de uso con service role tras `requireAdmin()` — agregado y no clínico

### Estado
Aceptada (2026-06-29) — Sesión 15. Actualiza ADR-016 (que declaraba el service role "sin uso en route handlers") y se apoya en la base técnica de la Sesión 14 (`consultation_usage_events` + columnas de timing).

### Contexto
El panel `/admin` necesita mostrar **uso por profesional** agregado a través de **todos** los médicos (cuántas consultas, horas, modalidad de carga, PDFs, etc.). El camino normal de la app es anon key + cookies de sesión + **RLS**, que aísla cada médico a sus propios datos — justamente lo contrario de lo que una vista admin cross-médico necesita. Desde el signup cerrado (ADR-016 + invitaciones) el service role ya se usa para user-management detrás de `requireAdmin()`; esta sesión lo extiende a analytics de uso. La afirmación de ADR-016 ("el service role **NO** se usa en ningún route handler... queda cargado solo por paridad/uso administrativo futuro") queda así **superada**: el uso administrativo futuro se materializó, acotado.

### Decisión
- **Service role solo detrás de `requireAdmin()`.** La capa `lib/admin/usage-analytics.ts` lleva `import "server-only"` y usa `createAdminClient()` (service role, **bypasea RLS**). La page `/admin` llama `requireAdmin()` **antes** de cualquier query; nunca se expone en una ruta pública ni se invoca sin autorizar admin. **No** se agrega un endpoint `/api/*`: todo se resuelve en el server component.
- **Solo agregados, nunca contenido clínico.** Se leen únicamente columnas técnicas de tres tablas: `doctors` (identidad profesional: nombre/email/matrícula/alta), `consultations` (`status`, `input_mode`, `recording_duration_seconds`, `created_at`, `last_activity_at`) y `consultation_usage_events` (`doctor_id`, `event_type`, `created_at`; la `metadata` **no se lee**, solo se cuenta por tipo). **Nunca** `clinical_summary`, transcripciones, `structured_data`, `ai_output`, `doctor_validated_output`, notas de validación/seguimiento, especialidad de interconsulta, ni tablas/PII de pacientes.
- **El service role nunca cruza a los route handlers clínicos** (`/api/clinical-analysis`, `/api/transcriptions`, `/api/consultations`): la regla de ADR-016 sigue intacta ahí.
- Filtro de rango `7d|30d|90d|all` (default 30d, inválido → default) sobre `created_at`; agregación pura en JS por `doctor_id`.

### Consecuencias
- La superficie del service role pasa de "user-management" a "user-management + analytics de uso agregado", siempre detrás de `requireAdmin()` y server-only. Sigue siendo una superficie acotada y auditada; no se abre acceso admin a la tabla cruda ni a contenido clínico.
- El email/matrícula del profesional es identidad de la **cuenta**, no dato clínico ni PII de paciente: mostrarlos en el panel admin es coherente con la minimización (no se expone nada del paciente).
- Los dashboards configurables del médico, gráficos (Recharts) y distribuciones clínicas (patología/género/edad) quedan **fuera de alcance**, por diseño, para sesiones futuras.

## ADR-019: Dashboard configurable del médico — preferencias propias y agregados RLS, sin service role

### Estado
Aceptada (2026-06-29) — Sesión 16. Complementa ADR-018 (analytics admin) como su contracara: aquí cada médico ve **su propio** uso por el camino normal.

### Contexto
La home del médico (`/`) era hero + listado. La médica de referencia pidió un dashboard con métricas de uso propias (total de horas de consulta, distribución por patologías, por género y por edad) y poder elegir qué ver. A diferencia del panel admin (ADR-018), que necesita cruzar todos los médicos y por eso usa service role, el dashboard del médico es **de un solo médico**: encaja perfecto en el camino normal anon key + cookies + **RLS**, sin ninguna necesidad de bypasear RLS. Persistir "qué métricas mostrar" requiere una tabla nueva de preferencias.

### Decisión
- **Sin service role, sin `lib/admin/*`.** Toda la capa `lib/dashboard/` y el endpoint `/api/dashboard/preferences` operan con el cliente de sesión (RLS). La RLS de `consultations` y `patients` ya acota cada agregado al médico autenticado; no hay motivo para `createAdminClient()`. El `doctor_id` siempre sale de `auth.getUser()`, nunca del cliente.
- **Preferencias como configuración visual, no clínica.** Tabla `doctor_dashboard_preferences` (una fila por médico, RLS `doctor_id = auth.uid()`, sin DELETE): `enabled_metrics` es solo un array jsonb de claves de un **dominio cerrado** (11 métricas) validado con Zod `.strict()` en la app; a nivel DB solo se garantiza que sea un array. No guarda nada clínico ni PII.
- **Distribuciones género/edad: solo agregados por bucket.** Se leen únicamente `patients.gender`, `patients.birth_date` y `patients.age` (campos mínimos agregables); la salida es siempre por bucket (género con label amigable; edad en rangos `0-17 … 75+ / No informada`), **nunca** una fila o paciente individual, ni nombre/DNI/email/teléfono/dirección/cobertura. Con pocos datos se muestran igual los buckets (sin valores que reidentifiquen).
- **Distribución por patologías queda fuera de alcance.** Implementarla exigiría leer diagnósticos orientativos (`ai_output`/`doctor_validated_output`) y normalizarlos (CIE-10/terminología) sin convertirlos en diagnósticos cerrados — una decisión clínica/terminológica que merece su propia sesión. La clave `pathology_distribution` no existe en el dominio; en la UI aparece como "próximamente" deshabilitada.
- **Nada nuevo a OpenAI, nada clínico nuevo persistido.** El dashboard solo lee agregados ya existentes; no llama a IA ni guarda información clínica.

### Consecuencias
- El médico configura y persiste su vista; el listado de consultas recientes se mantiene. El endpoint existente `GET /api/metrics/usage-summary` sigue intacto.
- La superficie de lectura de `patients` se amplía a `gender`/`birth_date`/`age` para agregación, pero acotada por RLS y reducida a buckets: coherente con la minimización (no se expone PII de paciente).
- Patologías, normalización clínica/CIE-10, exportación de métricas, alertas y analytics avanzado quedan fuera de alcance, por diseño, para sesiones futuras.

## ADR-020: Baja lógica de cuentas de médicos + reset de contraseña por link de un solo uso

### Estado
Aceptada (2026-07-21) — Sesión 17. Extiende el service role acotado de ADR-016/ADR-018 a la gestión del ciclo de vida de la cuenta de médicos ya invitados.

### Contexto
Una vez que un médico tiene cuenta (invitación, Sesión 3/ADR de signup cerrado), el admin necesita poder **desactivarla** (deja el consultorio, se detecta un uso indebido, error de alta), **reactivarla**, **corregir** nombre/matrícula, y **resetear la contraseña** cuando el médico la olvida (no hay flujo de "olvidé mi contraseña" self-service porque el signup es cerrado y no hay SMTP configurado para emails transaccionales). Todo esto necesita cruzar la cuenta de un médico específico desde fuera de su propia sesión — mismo patrón de necesidad que la Sesión 15 (ADR-018: service role tras autorización admin), aplicado ahora a mutaciones de cuenta en vez de a lecturas agregadas.

### Decisión
- **Baja lógica, nunca borrado.** "Desactivar" setea `doctors.deactivated_at` (timestamptz nullable) y aplica un ban de Supabase Auth (`ban_duration` ≈100 años, reversible con `"none"`); la cuenta y sus datos clínicos (`consultations`, `patients`, historial) **nunca se eliminan** — coherente con el resto del MVP, que no implementa DELETE en tablas clínicas. `deactivated_at` es la fuente de verdad para la UI de `/admin` y para el layout protegido, que además revisa el flag en cada request para bloquear sesiones **ya abiertas** de una cuenta recién desactivada (el ban de Auth por sí solo no invalida un access token todavía vigente hasta que se refresca). Alternativa descartada: **borrado real de la cuenta** (`DELETE` en `doctors`/`auth.users`) — rompería la trazabilidad de `audit_logs`/`consultations` (FKs), es irreversible y no aporta nada que la baja lógica no resuelva ya para el caso de uso real (bloquear acceso).
- **Reset de contraseña por link de un solo uso, espejo de las invitaciones.** El admin genera un link; en `password_reset_requests` se persiste **solo el SHA-256** del token (`token_hash`), nunca el token crudo, que se muestra una única vez en la UI del admin. Un índice único parcial garantiza a lo sumo un reset `pending` por médico. El médico abre `/reset-password/<token>` (ruta pública, sin sesión) y define contraseña nueva; el consumo es un claim atómico (evita doble uso concurrente) que revalida que el médico siga activo antes de tocar Supabase Auth. Alternativas descartadas: **enviar el link por email (SMTP)** — no hay proveedor de email configurado en este MVP/prototipo y agregar uno es una decisión de infraestructura aparte (el admin copia y pasa el link manualmente, igual que las invitaciones); **contraseña temporal generada por el sistema** — obligaría a transmitir una contraseña en texto plano por algún canal (mismo problema que el email) y no mejora la seguridad frente a un link de un solo uso con expiración corta.
- **Todo gateado por verificación de admin, con service role acotado.** `lib/admin/doctors.ts` y `lib/admin/password-resets.ts` llevan `import "server-only"` y usan `createAdminClient()`; las server actions en `app/admin/actions.ts` re-verifican admin server-side en cada invocación vía `getCurrentUser()` + `isCurrentUserAdmin()` (no confían en que la UI ya lo hizo) — defensa en profundidad sobre el `requireAdmin()` que ya protege la page `/admin` (la única que llama `requireAdmin()` y responde `notFound()`). La decisión "quién es admin" sigue sin usar service role (RLS + `admin_users`/`BATAGRIS_ADMIN_EMAILS`).
- **Auditoría sin PHI.** `admin_audit_logs.action` amplía su dominio con `password_reset_created`, `password_reset_used` (actor = el propio médico), `password_reset_revoked`, `doctor_deactivated`, `doctor_reactivated`, `doctor_updated`. Nunca se guarda la contraseña nueva, el token ni contenido clínico.
- **Errores siempre genéricos hacia el flujo público.** `/reset-password/<token>` nunca distingue si el token no existe, venció, ya se usó, fue revocado o el médico está desactivado: siempre "Enlace no disponible" — mismo criterio que `/invite/<token>`.

### Consecuencias
- El admin puede intervenir el ciclo de vida completo de una cuenta (activar por invitación, desactivar, reactivar, editar perfil, resetear contraseña) sin necesitar acceso a Supabase Studio ni SQL manual, manteniendo auditoría y sin tocar datos clínicos.
- La superficie del service role vuelve a crecer (ahora incluye mutaciones de cuenta, no solo lecturas agregadas), siempre acotada a `lib/admin/*` y gateada por verificación de admin server-side; los route handlers clínicos siguen sin service role (regla de ADR-016 intacta).
- **Residual conocido del chequeo de `deactivated_at` en el layout protegido**: cubre solo navegaciones de página. Un médico desactivado con un access token todavía vigente (no expirado, no refrescado — el ban de Auth impide refrescarlo) puede seguir llamando a los endpoints `/api/*` por fetch directo hasta que el token expire (~1 h por defecto); ni el proxy ni los route handlers chequean `deactivated_at`. Deuda aceptada del MVP: agregar el chequeo a los route handlers si se necesita corte inmediato.
- Queda pendiente, fuera de alcance de esta sesión: notificación por email al médico cuando se genera un reset o se desactiva su cuenta (requeriría SMTP); un historial de accesos/IPs; políticas de expiración configurables para el reset (hoy es un default fijo, `DEFAULT_PASSWORD_RESET_DAYS`, más corto que el de invitaciones).

---

## ADR-021: Identificación explícita y fichas separadas — UX-05

### Estado
Implementada en UX-05 (2026-09-16), con evidencia local. No define identidad legal,
normalización documental, fusión de historias ni retención.

### Decisión

- `POST /api/consultations` exige `patient.kind`: `existing` + `patientId`, `new` + `data`,
  o `anonymous`. Se rechazan campos extra. El médico se deriva de la sesión; seleccionar
  solo asocia el ID autorizado, nunca actualiza una ficha por DNI/nombre.
- Ficha independiente en `/patients/[id]`: edición explícita con `admin_version` esperada.
  PATCH cambia exclusivamente campos administrativos presentes; vacío explícito borra el campo.
  Nombre compuesto y edad se recalculan solo al editar sus fuentes. Campos legacy intactos si no se editan.
- Coincidencia exacta de DNI, luego del trim del contrato, produce 409 visible sin escribir.
  El médico puede elegir la ficha existente, corregir el dato o confirmar `confirmDocumentMatch: true`
  para guardar una ficha separada. Esa confirmación **no verifica identidad**, no fusiona historiales
  y no modifica la otra ficha. Homónimos nunca se emparejan automáticamente.
- No hay índice/constraint de unicidad ni limpieza de duplicados. Los duplicados existentes
  permanecen distinguibles por documento, nacimiento e ID de ficha, seleccionables y editables.
- RPC `ux05_write_patient`, SECURITY INVOKER: serializa escrituras del flujo por médico con lock
  transaccional, verifica versión dentro de la transacción y vuelve a evaluar coincidencias.
  El trigger únicamente incrementa versión. La RLS existente no cambia. Escritura directa autorizada
  fuera de esta RPC no recibe la advertencia de coincidencia: deliberadamente no se impone unicidad.
- Búsquedas por POST tanto browser→app como app→RPC; términos en cuerpo, nunca query string,
  logs o analytics. Sin caché de resultados. Filtros, cursores, foco y posición solo en memoria del
  layout autenticado; se descartan al recargar/cerrar. URLs de detalle usan únicamente ID opaco,
  como las consultas existentes: necesario para abrir una ficha autorizada, nunca nombre/DNI.
- Páginas de 20, orden `created_at DESC, id DESC`, cursor compuesto y corte temporal del listado.
  Fecha desde/hasta en UTC, explicitada en UI. Payload de listas sin texto clínico ni ficha extendida.

### Límites y propuesta pendiente

La coincidencia exacta es una advertencia operativa, no una regla universal de identidad. Antes
 de normalizar documentos o diseñar una fusión: acordar tipo/país emisor, comparación de puntuación,
procedimiento humano de verificación, conflictos y trazabilidad. Propuesta: preservar los IDs,
mostrar candidatos y exigir una decisión revisable; no crear unicidad ni migrar historias mientras
esa política no esté aprobada. UX-05 no incluye fusión, borrado ni cambio de paciente de una consulta.

Dos selecciones simultáneas pueden crear dos consultas distintas y conservan la misma ficha.
No se agrega idempotencia global de alta. Si la ficha se guardó y falla la creación posterior de
consulta puede quedar una ficha sin consultas; se debe revisar Pacientes antes de repetir.
Una respuesta incierta bloquea reenvío automático en UI. El corte temporal de paginación no es un
snapshot transaccional: cambios administrativos/estado posteriores pueden cambiar qué filas cumplen
un filtro. Las métricas se agregan server-side por lotes, sin snapshot único entre agregados.


### Verificación UX-06 de ADR-021 (2026-09-17)

Sin modificar la decisión ni agregar persistencia: una respuesta administrativa perdida, truncada
o incompleta bloquea otro guardado en UI. Para una ficha existente se ofrece revisar explícitamente
la versión guardada; solo una lectura válida reemplaza cambios locales y habilita continuar.
Desconexión/timeout de esa lectura mantiene el editor y muestra error recuperable. Iniciar consulta
desde una ficha requiere primero guardar o cancelar su edición, evitando descartar cambios al navegar. Un alta sin ID
confirmado remite a Pacientes, sin emparejar automáticamente ni repetir el POST.
Ver [reproducciones y límites de UX-06](ux/evidence/ux-06/README.md). Las pruebas usan el esquema
local con deriva 0012/0013; no certifican instalación limpia ni introducen borrado/cambio de asociación.

---

## ADR-022: Revisión parcial recuperable y retención acotada — UX-04B

### Estado

**Decisiones de producto aceptadas (2026-09-18); implementación y pruebas locales autorizadas.**
El responsable del producto aprobó en conversación todas las recomendaciones, incluida la
opción B de retención. Esta aprobación reemplaza la condición anterior de UX-04B diferida/no
autorizada. No autoriza merge, push, despliegue, IA externa ni uso de datos reales.

**Activación por entorno (D22-04, revisada el 2026-09-21):** limpieza automática instalada y
comprobada en local y en el proyecto remoto batagris; ver [registro](ux/evidence/2026-09-21-migraciones-remotas/README.md).
La restauración sin reexposición y la aprobación de un
plazo residual de copias/WAL dejan de ser requisitos de activación en esta etapa temprana.
Se acepta que un backup recupere revisiones descartadas después de su creación. Esto no
las convierte en informes validados ni modifica los plazos de vencimiento de la base primaria.

Implementación preparada el 2026-09-18; [evidencia por capas](ux/evidence/ux-04b/implementacion/README.md).
La recuperación está habilitada en local y fue comprobada con Playwright MCP contra PostgreSQL
real; ver [evidencia del 2026-09-21](ux/evidence/2026-09-21-prueba-local/README.md). En remoto
está instalada y activada, con limpieza comprobada y app compatible publicada.
Audio y transcripción siguen exclusivamente en memoria.

### Contexto y objetivo

UX-04A permite revisar nueve secciones, preparar una previa local y confirmar la versión final.
UX-06 verificó su protección de salida, pero cerrar/recargar pierde decisiones y texto pendientes.
Se propone recuperar ese trabajo del mismo médico sin confundirlo con una consulta validada.

El borrador contiene texto clínico sensible aunque no esté firmado. Su finalidad es continuidad
de trabajo, no historia de cada pulsación, evidencia de decisiones abandonadas, entrenamiento de
IA ni sustitución del informe final. Este ADR propone reglas operativas para el prototipo;
**sus plazos no representan un requisito legal ni una política aprobada para datos reales**.

Referencias: [ADR-017](#adr-017-minimización-legal-de-transcripciones--se-persiste-resumen-clínico-no-transcripción-literal),
[plan UX-04B](ux/IMPLEMENTATION_PLAN.md#ux-04b--persistencia-de-revisión-parcial-extensión-separada),
[evidencia UX-06](ux/evidence/ux-06/README.md).

### Decisión de producto aceptada

#### 1. Qué se conserva y qué significa

- Una sola versión vigente de revisión parcial por consulta; actualizaciones reemplazan esa
  versión. No historial de textos anteriores, copias por pestaña ni duplicación de `ai_output`.
- Conservar únicamente las nueve claves de sección, decisión pendiente/aceptar/editar/rechazar,
  texto editado, motivo/nota de sección y notas generales de validación. Conservar el texto
  alternativo escrito al cambiar de decisión dentro del mismo borrador, para mantener el
  comportamiento UX-04A de volver a editar sin perderlo. Todo se elimina con el borrador.
- Schema propio y estricto: claves únicas y permitidas, máximo nueve secciones; hasta 20.000
  caracteres por texto editado, 2.000 por motivo/nota de sección y 5.000 por notas generales.
  Son límites aprobados para el borrador; no cambian el schema del resultado final. Vacíos y
  decisiones incompletas pueden guardarse como trabajo pendiente, nunca contar como válidas.
- Mantener la precarga actual al elegir «Editar» en la interfaz. Si el texto sigue siendo esa
  precarga sin modificaciones, persistir una referencia a la sección en lugar de otra copia del
  original; guardar texto propio cuando cambie. La recuperación reconstruye la precarga desde
  `ai_output` en servidor sin exigir una nueva acción clínica ni modificar la decisión elegida.
- No guardar audio, transcripción, resumen de captura sin confirmar, ficha administrativa,
  búsquedas ni contenido de seguimiento/feedback en esta entidad. Los campos libres de revisión
  siguen siendo sensibles; no se presume que una validación técnica detecte todo texto literal
  que alguien pueda pegar manualmente. No se crea un canal de archivo de transcripciones.
- La consulta permanece en `ai_generated`. El borrador no se incluye en PDF, informes validados,
  métricas de consultas completadas, contexto de IA ni antecedentes del paciente.

#### 2. Retención: opción B aprobada y alternativas descartadas

Todos los plazos se calculan con reloj del servidor en UTC; «día» significa 24 horas transcurridas.
Se aprobó la opción B. A y C se conservan como alternativas evaluadas, no como opciones
configurables por el médico. La aprobación no equivale a persistencia habilitada en código.

| Opción | Vencimiento del borrador | Ventaja | Costo o límite |
|---|---|---|---|
| A — sesión extendida | 24 horas desde el primer guardado; no se renueva | Ventana breve y regla sencilla | Puede perder trabajo antes de una jornada posterior o después de un fin de semana |
| **B — continuidad acotada, aprobada** | El menor entre 7 días desde la última edición efectivamente guardada y 30 días desde el primer guardado del ciclo | Permite retomar entre jornadas; evita prolongación automática indefinida | Necesita comunicar dos límites y ejecutar limpieza por vencimiento |
| C — plazo fijo amplio | 30 días desde el primer guardado; no se renueva | Fecha previsible y margen para ausencias | Conserva durante más tiempo revisiones abandonadas |

**Se eligió B el 2026-09-18.** Es una decisión de producto, pendiente de verificación operativa;
no se basa en sesiones con médicos ni en un plazo legal. Cambiar el plazo requiere otra decisión
explícita; los permisos, conflictos y condiciones de validación final siguen vigentes.

Reglas comunes:

- Crear el ciclo en el primer guardado efectivo, no al abrir la consulta. Leer, recargar,
  hacer foco, abrir otra pestaña, fallar un guardado o repetir una petición idéntica no renueva
  el plazo. Para B, solo un cambio de contenido confirmado renueva el límite de inactividad.
- Para B: `expires_at = min(created_at + 30 días, last_content_change_at + 7 días)`.
  Desde `ahora >= expires_at`, el contenido no es recuperable ni modificable por las APIs.
- Ejemplo B: creado el 1/10 a las 10:00 UTC, vence inicialmente el 8/10 a las 10:00. Un cambio
  guardado el 6/10 a las 12:00 mueve el vencimiento al 13/10 a las 12:00. Ningún guardado del
  mismo ciclo puede extenderlo más allá del 31/10 a las 10:00.
- Mostrar fecha/hora de vencimiento en la zona local del médico, identificando la zona. Mostrar
  aviso dentro de las últimas 24 horas. No se agregan emails, notificaciones externas ni tareas
  de contacto. No renovar por abrir el aviso.
- Tras vencer: explicar «La revisión pendiente venció. El análisis original sigue disponible».
  Permitir iniciar **explícitamente** un ciclo vacío. No recuperar desde backups, copiar el
  borrador vencido ni dejar que una pestaña vieja lo recree mediante autosave.
- Si hay texto aún en memoria al vencer, detener guardados, mantenerlo visible con advertencia
  mientras esa pestaña siga abierta y exigir decisión explícita antes de descartarlo. Esa
  memoria no amplía la recuperación del servidor ni se reenvía automáticamente al ciclo nuevo.

#### 3. Vencimiento, eliminación y respaldos

- **Descarte explícito y validación final:** eliminar el contenido parcial en la misma transacción
  que cierra el ciclo. No ofrecer papelera ni recuperación de versiones descartadas.
- **Vencimiento:** bloquear acceso exactamente al vencer. Eliminar el contenido
  de la base primaria dentro de las 24 horas siguientes, incluso si nadie vuelve a abrir la
  consulta. Limpiar también al acceder a un ciclo vencido; esa limpieza oportunista no reemplaza
  la ejecución periódica. Así, B puede conservar contenido inaccesible hasta 31 días desde su
  creación en el caso máximo; no se promete eliminación física a los 30 días exactos.
- Si el mecanismo periódico falla, las APIs siguen bloqueando contenido vencido. Registrar
  retraso y alertar al responsable operativo sin incluir contenido. No declarar cumplido el
  plazo de eliminación hasta comprobarlo. La elección y autorización del mecanismo de ejecución
  es requisito previo a activar la persistencia; este documento no instala jobs ni infraestructura.
- Mantener solo un marcador técnico del ciclo cerrado: ID de consulta, generación, versión,
  motivo técnico del cierre y fecha; sin texto, decisiones ni hash del texto editado. Conservarlo
  ligado al ciclo de vida de la consulta, para rechazar peticiones viejas. Esto no
  define ni amplía la retención del contenido de la consulta. No ofrecer acceso clínico al marcador.
- La eliminación anterior se refiere a la base primaria y al acceso de la aplicación. No garantiza
  borrado inmediato en WAL, réplicas, snapshots o backups. No prometer «borrado definitivo».
- **Excepción aceptada el 2026-09-21 para la etapa temprana:** una restauración puede recuperar
  revisiones descartadas o eliminadas después de la copia. Se muestran como revisiones pendientes,
  nunca como informes validados. Continúan sujetos al vencimiento original y al aislamiento por médico.
- No se exige reconciliación con un registro externo de cierres, purga especial de todos los
  parciales restaurados ni una barrera adicional de reapertura para UX-04B. Tampoco se exige aprobar
  un máximo residual de copias/WAL antes de activar; su retención no se presume nula ni se garantiza.
- La limpieza ordinaria sigue siendo automática, sin borrado manual rutinario. El responsable del
  producto asume la atención de incidentes; falta implementar/verificar programación y alerta.

#### 4. Guardado y recuperación visibles

- Autosave exclusivamente de la revisión parcial, luego de 2 segundos sin cambios;
  mientras se escribe de forma continua, intentar guardar al menos cada 15 segundos. Una sola
  petición de guardado en vuelo por pestaña; acumular en memoria la versión más reciente.
- Estados visibles: «Cambios sin guardar», «Guardando revisión pendiente», «Revisión pendiente
  guardada a las …» y «No se pudo guardar». Solo el acuse del servidor permite afirmar guardado.
  Si hay cambios posteriores a lo enviado, no presentar todo el editor como guardado.
- Ofrecer «Guardar revisión pendiente» explícito. No depender del cierre de pestaña, `sendBeacon`
  ni un guardado durante `beforeunload`. Mantener protección de salida si hay cambios locales,
  petición pendiente, error o resultado incierto. No persistir en storage del navegador ni cachés.
- Al reabrir, cargar solo el borrador propio vigente y compatible; indicar que se recuperó una
  revisión **sin confirmar**, con fecha y vencimiento. Nunca aplicar texto remoto sobre ediciones
  locales hechas mientras llega la lectura; mostrarlo para resolver explícitamente.
- Ante respuesta perdida, timeout o desconexión, conservar cambios en memoria y suspender nuevos
  envíos hasta consultar el estado guardado. Reconciliar por generación, versión y operación;
  si no hay confirmación inequívoca, no anunciar éxito ni repetir automáticamente la escritura.
- Un 401 detiene guardados y pide reingreso sin prometer conservar memoria tras navegar/cerrar.
  Recuperar sesión no implica reenviar: primero leer y reconciliar.

#### 5. Modelo, permisos y conflictos

- Entidad separada propuesta: referencia única a consulta, médico derivado de sesión, generación
  de ciclo, versión creciente, contenido parcial, fechas de servidor, vencimiento, versión de
  schema y referencia verificable al análisis original. El servidor calcula esa referencia;
  `promptVersion`/modelo solos no identifican el contenido. No enviar la referencia a telemetría.
- Sesión y autorización server-side en cada operación; RLS por propietario, sin service role
  clínico ni acceso admin al borrador. Comprobar además que el médico esté activo para estas
  operaciones, sin depender solo del layout. No se da por resuelta la deuda de JWT/API de ADR-020
  para todos los endpoints existentes mediante esta nueva entidad.
- Consulta ajena/inexistente: mismo 404, sin revelar existencia. Sin sesión: 401; médico sin perfil
  habilitado: 403. Para una consulta propia, ciclo vencido/cerrado, referencia incompatible o
  versión obsoleta: 409 recuperable. Payload inválido/campos extra: 400. Fallos de servicio: error,
  nunca borrador vacío ni falso guardado. Respuestas privadas `no-store`.
- Crear/reiniciar un ciclo y guardar son operaciones distintas. La creación exige confirmación
  explícita si sustituye un ciclo cerrado; nunca se hace por un retry del autosave. Guardar exige
  generación y versión esperadas; un ciclo descartado no puede recrearse con un guardado tardío.
- Dos pestañas con igual versión: una escritura gana, la otra recibe conflicto. No aplicar
  «última escritura gana», fusión automática ni reemplazo silencioso. Preservar el texto local
  y mostrar, a pedido, la versión guardada para comparar.
- Resolución aprobada: el médico puede descartar sus cambios y cargar la versión guardada, o
  elegir explícitamente conservar su trabajo después de comparar. Esta segunda opción vuelve
  a guardar con la versión recién leída; si hubo otra edición, vuelve a generar conflicto.
- Guardados con identificador de operación para reconciliar respuestas inciertas. Repetir la
  misma operación reconocida no incrementa versión ni renueva retención. Un identificador no
  se reutiliza con otro contenido. Si ya hubo una operación posterior y no se puede comprobar
  aquella, responder conflicto y mostrar el estado actual; no inferir éxito por parecido del texto.
- Todas las mutaciones, descarte y validación bloquean la misma consulta dentro de la transacción
  y verifican estado/ciclo/versión. Así una escritura pendiente no resucita un borrador cerrado.

#### 6. Descartar y confirmar definitivamente

- «Descartar revisión pendiente» requiere confirmación: se pierden decisiones y textos parciales;
  la consulta, paciente, resumen confirmado y análisis original permanecen. Usa versión esperada;
  no descarta una edición más reciente de otra pestaña sin advertencia.
- Antes de abrir la previa, guardar/reconciliar la versión local y exigir las nueve decisiones
  válidas. La previa sigue siendo local y no firma nada. Mientras esté abierta, detener autosave
  de esa pestaña. Volver conserva texto y permite continuar editando.
- Confirmar exige la misma generación/versión y referencia al original que se usaron para esa
  previa. El servidor mantiene las validaciones clínicas actuales y reconstruye originales desde
  `ai_output`; nunca trata el borrador como autoridad ni sustituye las nueve decisiones válidas.
- En una transacción: comprobar condiciones, guardar la versión final y estado `validated`, cerrar
  el ciclo y eliminar contenido parcial. Si falla, rollback: no anunciar validación ni borrar el
  trabajo. Los guardados tardíos fallan por estado/generación. No regenerar ni modificar `ai_output`.
- Si otra pestaña cambió solo el borrador, mostrar conflicto y exigir nueva previa tras resolverlo.
  Si ya validó la consulta, reconciliar con el resultado efectivamente guardado como UX-04A;
  nunca presentar la revisión local como firmada ni reemplazar el informe final.
- Una respuesta perdida al descartar/validar también se reconcilia antes de repetir. PDF,
  seguimiento y feedback mantienen sus contratos; no se guardan ni disparan automáticamente.

#### 7. Auditoría y condiciones de implementación

- Para el borrador, registrar solo eventos técnicos de creación, guardado, descarte, vencimiento/limpieza y cierre,
  con IDs opacos, versión y resultado. Sin textos, decisiones por sección, ficha, búsquedas, audio,
  transcripción, diferencias, cuerpos de errores ni hashes de contenido clínico. No historizar
  borradores dentro de `audit_logs`. La auditoría final por sección conserva su contrato vigente;
  la retención de auditoría no se redefine en este ADR.
- Migración forward-only nueva y pruebas locales con datos ficticios. No utilizar, incorporar ni
  reparar la deriva local `0012/0013` encontrada en UX-06; no borrar consultas ni cambiar paciente.
- Antes de activar: verificar creación desde migraciones versionadas en un entorno autorizado,
  RLS de dos médicos, médico desactivado, errores y payloads estrictos; reloj de servidor en los
  bordes de expiración; renovación solo por cambios y limpieza periódica. La protección especial
  frente a restauraciones queda fuera de alcance por la excepción del 2026-09-21.
- Probar conflictos reales y respuestas perdidas, descarte/validación concurrentes con autosave,
  reinicio de ciclo frente a pestaña vieja, lectura tardía sin pérdida local y original inmutable.
  Repetir UX-02/03/04A/05/06 pertinentes. Sin evidencia no anunciar recuperación ni borrado garantizados.

### Alternativas no propuestas

- Retención indefinida o renovada por leer: permite conservar trabajo abandonado sin límite.
- Solo almacenamiento local: no resuelve recuperación segura entre sesiones y agrega contenido
  sensible persistente en el navegador, contrario al alcance acordado.
- Historial de cada versión, borradores compartidos entre médicos o «aceptar todo»: fuera de UX-04B.
- Reutilizar `doctor_validated_output`, alterar estados clínicos o guardar transcripción bajo otro
  nombre: confunde revisión pendiente con resultado final y contradice ADR-017.

### Registro de aprobación

Aprobación de producto y ejecución local: responsable del producto, en conversación del
2026-09-18 («bien, vamos con todas estas decisiones asi como planteaste»), sobre el listado
simple de recomendaciones. La aprobación de investigar respaldos no fija un plazo residual.

| ID | Decisión | Regla elegida | Estado |
|---|---|---|---|
| D22-01 | Contenido y significado del borrador | Una versión parcial propia, separada y sin originales duplicados; reglas 1 y 5 | Aceptada, 2026-09-18 |
| D22-02 | Plazo de recuperación | B: 7 días desde edición efectivamente guardada, máximo 30 días por ciclo; lecturas y reintentos no renuevan | Aceptada, 2026-09-18 |
| D22-03 | Eliminación y marcador técnico | En la misma transacción al descartar/validar; acceso bloqueado al vencer y purga primaria en hasta 24 h; marcador sin contenido ligado a consulta | Aceptada, 2026-09-18 |
| D22-04 | Limpieza automática y excepción de restauración | Mantener purga primaria en hasta 24 h; aceptar reaparición de parciales tras restaurar, sin reconciliación ni purga especial | Aceptada, 2026-09-21; limpieza verificada en local y remoto |
| D22-05 | Autosave, conflictos, descarte y previa/finalización | Autosave + guardado manual; comparar y elegir ante conflictos; descarte confirmado sin papelera; previa y firma explícitas | Aceptada, 2026-09-18 |
| D22-06 | Ejecución de UX-04B | Implementar/probar localmente con datos ficticios; sin merge, push ni despliegue | Autorizada, 2026-09-18 |

Las secciones anteriores detallan las reglas aceptadas. No se amplía el alcance a persistir
audio/transcripción ni a firmar automáticamente. La aprobación no acredita implementación,
recuperación comprobada, purga ejecutada ni validación clínica.

Inventario inicial y límites: [preparación UX-04B](ux/evidence/ux-04b/README.md).

### Implementación preparada y D22-04 (2026-09-18)

Registro histórico: sus requisitos de restauración se reemplazan por la decisión del
2026-09-21 y su estado local por la prueba integrada enlazada al inicio de este ADR.

Migración `202609180001_ux04b_partial_review.sql` revisada y ensayada en PostgreSQL local
con rollback; no aplicada de forma durable. `ux04b_activation.enabled=false` por defecto y
sin grants clínicos/administrativos. La API y la RPC mantienen la compuerta; no hay job instalado.
Autosave, recuperación y cierre implementados, con pruebas SQL y navegador separadas; falta
integración habilitada y carreras de transacciones independientes. Ver matriz enlazada arriba.

El responsable declara que **no hace backups del host ni de la base local**. Inventario actualizado:
slot lógico activo sobre `_supabase`; publicación clínica `supabase_realtime` sin tablas publicadas;
volumen Docker persistente; archive_mode off. Los límites de WAL observados son tamaños, no un
plazo residual temporal. No se infiere ausencia de copias automáticas ni se aprueba un plazo cero.

D22-04 permanece pendiente. Opciones operativas concretas, todavía no activadas:

1. Entorno actual: documentar retención residual verificable de WAL/copias automáticas y responsable;
   programar `ux04b_purge()` con frecuencia menor a 24 h y alerta por incumplimiento, después de
   aprobar mecanismo. Restaurar con activación cerrada y eliminar todos los parciales restaurados
   antes de exponer la base, o reconciliar cierres contra un registro externo al punto restaurado.
2. Entorno local aislado de pruebas: inventariar y definir su propia política antes de activar;
   no elimina automáticamente las obligaciones sobre volúmenes/WAL. No se creó ese entorno.

Ninguna opción fija por inferencia un plazo ni activa infraestructura. La función de purga fue
probada manualmente dentro de rollback; no demuestra ejecución periódica, máximo residual ni
restauración segura. Una restauración debe bloquear la aplicación desde antes de conectarla a la
base restaurada: restaurar el antiguo valor `enabled=true` y corregirlo después sería insuficiente.

### Simplificación aprobada para etapa temprana (2026-09-21)

El responsable del producto acepta que restaurar un backup pueda recuperar una revisión parcial
que el médico había descartado y solicita que el sistema opere sin eliminación manual rutinaria.
Esta decisión reemplaza los requisitos de restauración sin reexposición y aprobación del plazo
residual descritos en el inventario histórico del 2026-09-18. No se requiere registro externo de
cierres ni purga especial posterior a restaurar. Se mantienen retención B, eliminación transaccional
al descartar/validar, aislamiento, concurrencia y purga automática primaria en hasta 24 horas.
La persistencia requiere migración, limpieza programada y pruebas integradas por entorno.
En local se instalaron las migraciones y el job `ux04b-purge-expired` cada cinco minutos.
Se comprobó una eliminación sin visitas a la consulta, reintento tras fallo y permisos.
El panel administrativo informa fallo, job ausente o más de quince minutos sin éxito; no envía
notificaciones externas. El responsable del producto atiende fallos persistentes; la limpieza
ordinaria no requiere intervención ni borrado manual. Posteriormente se autorizaron y aplicaron
las cuatro migraciones remotas y se verificó la purga programada con un fixture técnico.
La recuperación remota se activó después de publicar y comprobar la app compatible.
Se autoriza continuar pruebas locales con datos ficticios e IA real según la guía manual.
El destino acordado es BataGris/bata-gris y Vercel batagris; no se autoriza merge, push a main
ni despliegue en esta etapa de preparación.

## ADR-023: continuidad clínica y cierre de consultas (2026-09-23)

El plan autorizado amplía el alcance a resultado médico explícito, contexto longitudinal seleccionado, episodios, terminología CIE-11 MMS 2026-01 en español, cierre versionado, citas registradas y métricas clínicas. No autoriza publicación ni migraciones compartidas. Se conserva index-2 como referencia visual y no se ejecutan integraciones de los HTML.

Se mantienen las nueve decisiones y la máquina clínica; resultado y revisión parcial evolucionan a v2 con lectura/firma v1. No se reinterpretan históricos. El análisis longitudinal futuro será v3 y mantendrá proveedor/modelo. Se permiten indicaciones médicas libres, no receta electrónica ni prescripción IA. Correo real queda sin configurar; su contrato y simulador no deben encolar mensajes en ejecución normal. Citas no equivalen a reserva externa. CIE-11 no convierte CIE-10 histórico.

La evidencia del 21/09 acredita recuperación remota en ese momento, no la activación automática de nuevas capacidades. Primero DB/lectura compatible, después escrituras. El avance efectivo y las brechas de este plan se registran en [la matriz de implementación](ux/CONTINUIDAD_CLINICA.md); esta decisión no implica que todas las capacidades estén implementadas.

Implementación de ADR-023: prompt v3 y resolutores disponibles en la rama; snapshot original/preparado protegido, evolución exclusivamente declarada y versiones operativas independientes de firma. La activación del catálogo exige credenciales OMS y un secreto server-only para atestaciones breves en SQL. La simulación de correo requiere doble configuración explícita y localhost; su contrato no activa envío real. Los grants históricos necesarios para una instalación limpia están formalizados en la migración aditiva `202609230005`.


## ADR-024: registro único con revisión IA obligatoria (2026-09-28)

La simplificación aprobada reemplaza, solo para consultas nuevas fijadas a `record.v1`,
la revisión de nueve secciones por un documento médico canónico y decisiones sobre
propuestas y alertas concretas. Sustituye esa obligación de ADR-023 en este recorrido;
los contratos anteriores mantienen sus reglas. Hay contratos, prompt, persistencia,
RPC, firma y PDF propios; no se elude validación ocultando controles.

Autosave del borrador desde el primer texto, sin confirmar un resumen. Audio y
transcripción siguen siendo temporales. Ninguna sugerencia se incorpora automáticamente
ni existe aceptar todo. Diferenciales exigen estado médico explícito; alertas requieren
resolución. Preguntas generales, limitaciones y aviso de alcance no son secciones que
aceptar. IA completada y confirmación médica siguen siendo requisitos del cierre.

Finalización atómica de documento, plan, decisiones y procedencia con identidad y
profesional del momento de confirmación. PDF sin acumulación de originales IA.
Generaciones independientes e inmutables; nueva captura o cambio de fuentes requiere
nueva revisión, mientras corregir texto médico conserva la instantánea analizada.
Control/derivación condicionales, con plazo relativo; alta mínima sin transformar
contacto/cobertura pendientes en declaraciones negativas.

Retención inicial exclusiva del prototipo: siete días desde edición guardada, máximo
treinta desde inicio del ciclo; purga periódica y reinicio explícito después del
vencimiento. El final no vence. Activación independiente deshabilitada por defecto;
rollback detiene inicios nuevos sin impedir continuar los existentes. Sin conversión
automática ni reescritura de firmas. Especificación y pruebas: [registro único](ux/SINGLE_RECORD.md).

## ADR-025 — Consulta por voz simplificada, sin retrocompatibilidad (2026-09-28)

Decisión aprobada: reemplazar el circuito de consulta por paciente → grabación → documento completo editable → una confirmación. Procesamiento automático al terminar; borrador durable y cierre manual ante fallos. Se eliminan revisión intermedia, incorporación por secciones y obligación de IA exitosa. Cuentas y configuración siguen vigentes.

Prioridad orientativa 1 rojo/2 naranja/3 amarillo/4 verde/5 azul, nullable, inspirada en Manchester sin implementación formal. Antecedentes confirmados automáticos con procedencia. Opciones farmacológicas sin posología generada y con fuentes; indicaciones expresadas por el médico separadas.

Retención autorizada de audio y transcripción privados hasta confirmar o 24 horas desde el inicio. Fragmentos confirmados recuperables; no prometer recuperar audio que no se subió. Worker privado y cola durable con excepción acotada de service role. Confirmaciones versionadas e idempotentes.

Se sustituyen las decisiones anteriores que exigían compatibilidad, prohibición absoluta de persistencia temporal, disparo manual de cada etapa o IA obligatoria para cerrar. [Contrato operativo](ux/VOICE_CONSULTATION.md) y [evidencia](ux/evidence/voice/README.md). Implementación y reset ficticio solo locales, sin despliegue remoto.

## ADR-026 — Ficha visible y antecedentes seleccionables (2026-09-28)

La consulta aprovecha una pantalla de dos columnas: ficha del paciente visible y grabación compacta con antecedentes disponibles desde el inicio. El detalle de ficha/antecedentes se consulta dentro de la pantalla. Se retiran contadores de fragmentos y timestamps técnicos de la vista habitual; los errores de subida conservan avisos y recuperación.

Todas las consultas previas confirmadas se incluyen inicialmente, con exclusión opcional —incluida la selección vacía— y guardado por consulta. Se fijan las versiones vistas al iniciar; no se actualizan silenciosamente si se corrige el historial. La generación resuelve y valida las referencias en servidor. Cambiar la selección después de generar exige regenerar o cancelar esos cambios antes del cierre. Los snapshots confirmados conservan las fuentes efectivas.

La selección se bloquea durante procesamiento; el botón de guardado aparece en revisión. Migraciones aditivas `202609290008` y `202609290009`, sin reset ni cambios a consultas existentes. [Evidencia](ux/evidence/voice-context/README.md).

## ADR-027 — Última versión confirmada de antecedentes (2026-09-29)

El usuario reemplazó la fijación de opciones al abrir por candidatos actualizados: una entrada por consulta anterior, siempre su última revisión confirmada, incluso si existe una corrección aún en borrador. La selección persiste sin reemplazos automáticos; las revisiones antiguas se rechazan al seleccionar y generar mediante `sources_outdated`. La actualización explícita conserva exclusiones y texto médico.

Una revisión posterior no cambia las fuentes de un análisis preparado ni impide finalizarlo. La vista de fuentes utilizadas y los snapshots conservan la procedencia exacta. `cancel_context` restaura exclusivamente esas fuentes; no admite referencias del cliente y no permite generar de nuevo con versiones antiguas. Se mantiene el control de versión e idempotencia.

Migraciones aditivas `202609290011` y `202609290012`, verificadas en Supabase local sin reset ni despliegue remoto. [Evidencia](ux/evidence/latest-context/README.md).

## ADR-028 — Rework integral de UX/UI con mockups aprobados por vista (2026-10-21)

El usuario pidió un rework completo de la experiencia del médico y del portal de cuidado que conserve toda la funcionalidad y la haga más cómoda, fácil e intuitiva. El proceso es obligatorio y secuencial: relevamiento de cada vista, mockup HTML por vista con antes, después y porqué, aprobación del usuario vista por vista e implementación recién después de aprobar cada lote. El plan, la investigación de buenas prácticas y el inventario viven en [docs/ux/rework](ux/rework/README.md).

Decisiones del usuario del 21/10/2026. El portal de cuidado admite un rediseño libre: se conserva el espíritu cálido, la mascota, DM Sans/Syne y la paleta del HTML de la CEO como punto de partida, pero se rediseñan navegación, densidad, flujos y componentes. Esto reemplaza la regla del 19/10/2026 que fijaba la UI de cuidado como réplica del HTML. El lado médico mantiene la identidad índigo opción C y la evoluciona con tipografía, escala, tokens de prioridad y estado, y componentes consistentes. El contenido de ejemplo del cuidado (Red, Para vos, planes, prueba gratis, SOS, conmutadores de voz y acciones que remiten a administración) se conserva tal cual. Los lotes empiezan por el médico.

Se conservan sin cambios los contratos `voice.v1`, CU-01 a CU-09, las reglas de `docs/AI_GUARDRAILS.md`, `docs/CLINICAL_SAFETY.md` y `docs/SECURITY_AND_PRIVACY.md`, las rutas y las API. Los lotes de UI no modifican `app/api`, `supabase` ni contratos. La implementación es incremental sobre `main` con una rama corta por lote, sin despliegues implícitos, y cada lote deja evidencia en `docs/ux/evidence/rework-L<N>-<nombre>/`.

## ADR-029 — Familiares invitados desde el círculo, baja propia y alias (2026-10-26)

La CEO pidió que sumar a un familiar no requiera la autorización del hospital. Desde CU-10, un integrante activo de un círculo (la persona cuidada o un cuidador/a) puede invitar a otra persona como cuidador/a de ese mismo círculo. Esto reemplaza la regla de CU-00/CU-01 de que solo administración habilita vínculos, para el caso de familiares cuidadores. Siguen a cargo de administración las invitaciones de la persona titular, los vínculos con otras fichas y la recuperación de contraseñas.

La invitación reutiliza `care_invitations`, `care_memberships` y la aceptación de CU-01 sin cambiar su contrato. El servidor fija el rol (cuidador/a), quién autorizó (la persona cuidada si invita ella; si no, un representante) y una referencia sin datos personales; registra la membresía de quien invitó. El enlace se muestra una vez y Bata Gris no lo envía. Administración ve el origen de cada invitación y conserva la revocación de cualquier acceso.

Un cuidador/a puede dejar de acompañar por su cuenta: revoca solo su vínculo, la historia se conserva y los disparadores de pérdida de vínculo de CU-06 y CU-08 actúan igual que ante una revocación administrativa. La persona titular no puede salir de su propio círculo desde el portal. Cada cuenta puede poner un alias privado a la persona que cuida y corregir su nombre visible; la ficha del hospital no cambia. Detalle en [CU-10](cuidador/CU-10_FEEDBACK_CEO.md).

## ADR-030 — Escala de sobrecarga del cuidador con excepción a C-08 (2026-10-26)

La CEO pidió una evaluación de sobrecarga basada en la Zarit Burden Interview (22 ítems de 0 a 4, total 0–88) con puntaje, nivel con color, historial y recordatorio. La regla C-08 del rework y CU-09 prohíben puntajes y semáforos en Bienestar. Se adopta la excepción C-08a, decidida por el usuario el 26/10: el puntaje y el color del nivel se muestran solo en `/cuidado/bienestar/sobrecarga` y su historial, con consentimiento explícito para guardar, el aviso «Este cuestionario es orientativo y no reemplaza una evaluación profesional» y lenguaje sin culpas. Fuera de esa ruta, Bienestar sigue sin puntajes.

La escala reemplaza la tarjeta «Cómo te afecta cuidar»; sus respuestas guardadas se conservan. Las evaluaciones son privadas de la cuenta, como el bienestar de CU-09. Ítems, cortes y textos son configurables en `lib/care/content/`. Desde CU-11 los ítems tienen el texto oficial de la versión española, con la licencia que la CEO confirmó el 26/10. El perfil de corte activo es la validación española (Martín y otros, 1996). La escala no diagnostica ni alimenta resúmenes, avisos al médico ni IA.

## ADR-031 — Personas cargadas por la familia, sin hospital (2026-10-26)

La CEO pidió poder «agregar a una nueva persona si me toca cuidarla». Hasta CU-10 cada persona cuidada era una ficha de hospital y el acceso lo habilitaba administración. Desde CU-11, una cuenta con perfil de cuidado puede cargar por su cuenta a una persona nueva: nombre, relación, nacimiento opcional y diagnósticos de una lista. Esa cuenta queda como cuidador/a de un círculo «personal», sin paciente ni hospital, y puede invitar a otros familiares como en ADR-029.

Los círculos de hospital no cambian. Las comprobaciones de acceso pasan de «hospital activo» a «hospital activo o círculo personal», y el resto de cada función queda igual. Los datos de la persona viven en `care_circle_people`, porque `care_circles` es inmutable. Los corrige cualquier integrante activo, con versión esperada. Sus diagnósticos los declara la familia: no son datos clínicos ni pasan a una ficha. Un círculo personal no recibe entregas del médico (CU-07) ni prepara el resumen para el hospital (CU-04). La interfaz no los ofrece y el SQL devuelve `personal_circle`. Administración no ve estos círculos. Cada cuenta puede crear hasta 10. Vincular más adelante una persona propia con una ficha de hospital queda fuera de alcance. Detalle en [CU-11](cuidador/CU-11_FEEDBACK_CEO.md).

## ADR-032 — Un color por sección en el portal de cuidado (2026-10-26)

La CEO pidió «que resalten un poco más los colores entre páginas». Cada sección del cuidado tiene un color propio: Inicio violeta, Diario ámbar, Gastos verde, Bienestar rosa, Para vos coral, Red turquesa, Mi perfil azul. Dentro de la persona, Medicación e Indicaciones van en azul y Turnos y médicos en turquesa; Trámites usa ámbar, Hábitos verde e Integrantes violeta. El color se aplica en una banda del encabezado de la página, el borde superior de las tarjetas, los íconos de los títulos, el menú y los accesos de «Todo sobre». La fuente es `lib/care/secciones.ts`; `app/globals.css` repite los valores en variables `data-tono` y una prueba verifica que coincidan. Los textos usan el tono oscuro de cada color, con contraste AA sobre su fondo y sobre blanco. La acción principal conserva el degradado de la marca, y los estados (pendiente, error, confirmado) conservan sus colores.


## ADR-033 — Portal de cuidado en escritorio con la identidad «Bandada al amanecer» (2026-10-29)

La CEO probó el portal en escritorio y escribió que «hay mucho scroll para abajo y no aparece al costado izquierdo el menú; todo hace que vuelvas siempre a la pantalla principal». Además mandó la guía de marca de La Bata Gris: Montserrat para títulos y cifras, Nunito Sans para el texto, Lora itálica solo para «Cuidamos a quienes cuidan.», y la paleta «Bandada al amanecer». El usuario decidió el 29/10:
- La identidad va a todo el producto, empezando por el cuidado; el lado médico, el ingreso y la administración van después, con sus propias maquetas.
- Los colores por sección pasan a la paleta.
- Maquetas antes de implementar.
- La navegación de la persona va también en el celular.

Aprobó el lote L9 (maquetas 23 a 25) con las recomendaciones.

**Navegación (mockups 23 y 24).**
- En escritorio, el menú lateral lista lo de la persona que se está viendo bajo su nombre: Inicio, Diario, Gastos, Medicación, Indicaciones, Turnos y médicos, Trámites y estudios, Hábitos y avisos e Integrantes. «Yo» sin círculo propio muestra Inicio, Diario, Gastos y Tus turnos.
- Debajo van «Tu espacio» (Bienestar, Para vos, Red), «Sumar a otra persona», «Mi perfil» y «Salir».
- En el celular, una tira de pestañas debajo de las personas lleva a las mismas secciones. La barra inferior no cambia.
- «Inicio» se marca solo en el inicio, y las secciones ya no tienen «← Inicio de X».
- «Sumar a otra persona» y «Mi perfil» pasan dentro del marco, en dos columnas en escritorio. La bienvenida y el perfil del primer ingreso siguen fuera del marco, con un panel de marca.

**Identidad (mockup 25).**
- Tokens: los `--care-*` apuntan a primitivas `--bandada-*` de la paleta. El fondo es Niebla, los títulos Noche índigo, las líneas Lila y la acción principal un degradado de cobalto a violeta.
- Verde, turquesa, ámbar y rojo quedan solo para estados.
- Fuentes: se cargan con `next/font` en `app/layout.tsx`, sin precarga mientras solo las use el cuidado. Reemplazan a DM Sans y Syne de ADR-028.
- Tamaños: el texto base pasa a 17 px y lo de lectura a 15 px como mínimo.

**Colores por sección.** Reemplazan la tabla de ADR-032 y conservan su mecánica:
- Inicio, Sumar e Integrantes: violeta.
- Medicación, Indicaciones y Mi perfil: cobalto.
- Turnos y Red: pervinca.
- Diario y Trámites: lila.
- Gastos y Hábitos: índigo.
- Bienestar: orquídea. Es un tono más oscuro que el de la paleta para mantener 3:1 sobre blanco.
- Para vos: ciruela.

Violeta, lila, pervinca e índigo se parecen, por eso cada sección lleva siempre su ícono y su nombre.

**Qué no cambia.** No cambian las rutas, las API ni los contratos. Los colores de prioridad clínica no se tocan. Detalle en [CU-12](cuidador/CU-12_FEEDBACK_CEO.md) y [evidencia](ux/evidence/rework-L9-cuidado-marca/README.md).

## ADR-034 — Piloto con profesionales y familias reales (2026-11-02)

La CEO quiere pasarle un enlace a médicos y a personas que cuidan a un familiar para que usen BataGris con sus propios pacientes o personas cuidadas, e invitar ella misma a quien quiera. Pidió además una contraseña de 8 caracteres en vez de 12, recuperación de contraseña por mail y entrar con Google. El usuario decidió el 2/11:

- **Datos reales.** Las personas invitadas cargan a sus propios pacientes o personas cuidadas; ya no todo es ficticio. Producción (`labatagris.com`, antes `batagris.vercel.app`, + Supabase `batagris-frankfurt`) pasa a ser el entorno del piloto. Reemplaza la separación demo/piloto/producción que reservaba los datos reales para un proyecto aparte y para después de una revisión legal (ver [SECURITY_AND_PRIVACY.md](SECURITY_AND_PRIVACY.md#separación-de-entornos)).
- **Contraseña de 8 a 72 caracteres** (`lib/auth/password-policy.ts`), para personal y cuidado.
- **Mails desde `labatagris.com` con Resend**, sin SDK. Los registros DNS se cargan con la API de Hostinger y un token, no con la contraseña de la cuenta. Supabase sigue sin SMTP: los enlaces son los propios de un solo uso.
- **Recuperación por mail con los enlaces de siempre.** «¿Olvidaste tu contraseña?» crea el mismo enlace de un solo uso que hoy genera administración (`/reset-password/<token>` o `/reset-password/care/<token>`) y lo manda por mail. La respuesta nunca revela si el mail tiene cuenta.
- **Invitación al portal de cuidado sin ficha**, desde `/admin/cuidado`: crea la cuenta de cuidado y la persona suma a quien cuida desde el portal (círculo personal, ADR-031).
- **Google solo en el ingreso y solo para cuentas invitadas.** Con el alta cerrada, Supabase enlaza la identidad de Google a la cuenta existente con el mismo mail; un mail sin invitación vuelve a `/login` con una explicación. Aceptar una invitación sigue siendo con contraseña.

Propuestas aceptadas con el plan:
- La invitación de personal puede crear un **centro nuevo** («Nuevo centro…»). Quienes comparten centro ven los mismos pacientes, así que cada consultorio real va en el suyo.
- La **matrícula** pasa a ser opcional al invitar: el médico la completa en el primer ingreso (`/profile`).
- **«Reenviar»** crea un enlace nuevo con los mismos datos y revoca el anterior.
- El aviso «Prototipo: solo casos ficticios» pasa a «Versión de prueba», y al activar una cuenta se aclara que lo cargado se guarda en BataGris.

Descartados: el mailer por defecto de Supabase (solo entrega a miembros del proyecto, con un límite por hora mínimo), el SMTP de las casillas de Hostinger (sin panel de envíos), `resetPasswordForEmail` (exige SMTP en Supabase y una página nueva con sesión), Google también al aceptar la invitación (obliga a crear la cuenta antes de ir a Google) y la cola de pedidos de recuperación que administración resuelve a mano (innecesaria con mail directo).

Pendientes fuera del código: a cargo de la dirección del producto.

Se publica por fases: A (contraseña, invitación más simple, avisos), B (mails y recuperación), C (cuenta de cuidado sin ficha) y D (Google). Evidencia en [piloto-acceso](ux/evidence/piloto-acceso/README.md).

## ADR-035 — Logo nuevo y plataforma instalable (2026-11-03)

El 30/10 la CEO mandó el logo nuevo de La Bata Gris: una figura lila con los brazos en alto entre dos curvas plateadas en forma de «B», sobre violeta noche, con «LA BATA GRIS» debajo. Aclaró que no reemplaza a la mascota. El 3/11 el usuario pidió además que la plataforma se pueda instalar en el celular («hay que dejar para que se pueda descargar una PWA»). Ese día decidió:

- **El logo es el ícono de la plataforma**: favicon, ícono al instalar, ícono de las notificaciones e imagen para compartir el enlace. Los recursos salen del JPEG de la CEO con `npm run brand:icons` ([docs/marca](marca/README.md)).
- **El logo va en los encabezados de los dos lados.** En el médico reemplaza al estetoscopio; en el cuidado, a la mascota del menú lateral y de la cabecera del celular. La mascota sigue como personaje: portada de `/login/cuidado`, inicio vacío, bienvenida y diálogos.
- **Cuidado y médico instalables, con el logo.** Son dos manifests estáticos. El de cuidado conserva `id`, `start_url` y `scope` `/cuidado`, así quien ya la instaló en Android sigue con una sola app y solo cambia el ícono. El médico nace con `id` fijo `/medico` y `scope` `/`; en la fase B (landing en `/`) solo cambia su `start_url`.
- **«Instalar» explícito.** El médico lo ofrece en el menú de cuenta y en la hoja «Más»; el cuidado, en «Mi perfil» y, cuando el navegador ya lo ofrece, al pie del inicio. En Android y escritorio abre el diálogo del navegador; en iPhone y iPad explica los pasos de Safari. Sin forma de instalar, o con la plataforma ya abierta como app, no aparece.

Propuestas aceptadas con el plan:
- La instalación depende solo del manifest. El service worker sigue solo para avisos, sin `fetch` ni caché (C-12): Chrome anterior a la versión 117 no ofrece instalar.
- Sin PNG transparentes, la figura va siempre dentro de una baldosa violeta noche (`LogoTile`). Cuando Carolina entregue los PNG del brief web, se cambia el origen del script.

Descartados: un único `app/manifest.ts` (Next admite uno solo y obliga a cambiar la identidad de la app de cuidado ya instalada) y un service worker con `fetch` para navegadores viejos (abre la puerta a guardar páginas con datos de salud).

**Qué no cambia.** La paleta del producto («Bandada al amanecer», ADR-033). Los nombres visibles: «BataGris» en el médico y «Bata Gris» en el cuidado. Los textos que hoy dicen «app»: decirlo «plataforma» en todo el producto queda para la CEO. El service worker y sus pruebas. La administración y la futura landing no son instalables.

Ronda: [CU-13](cuidador/CU-13_MARCA_E_INSTALACION.md). Evidencia: [cu-13](cuidador/evidence/cu-13/README.md). Diseño y plan: [spec](superpowers/specs/2026-11-03-marca-pwa-design.md), [plan](superpowers/plans/2026-11-03-marca-pwa.md).

## ADR-036 — Landing pública de labatagris.com en `/` (2026-11-03)

La CEO mandó el brief y la maqueta de una web comercial de una sola página para labatagris.com («que cada visitante envíe una consulta o solicite una demo»). Hasta ahora `labatagris.com` mostraba el ingreso a quien no tenía sesión. El usuario decidió el 3/11:

- **La landing vive en la app Next, en `/`**, en el mismo proyecto de Vercel. Sin tocar DNS ni Supabase Auth. El tablero médico pasa a **`/inicio`**.
- **Con sesión, `/` lleva al panel** de cada cuenta (médico, secretaría, administración, cuidado) y la landing tiene **«Ingresar»**.
- **«Hagamos lo que pide la CEO»:** la landing sigue el brief, sin precios, planes ni pruebas gratis. La portada vieja del cuidado (`/login/cuidado`, `/planes`), que muestra planes de su prototipo anterior, **queda intacta**.
- **Foto de Carolina y redes con lugar reservado** hasta que lleguen.
- **Las consultas se guardan y se ven en Administración · Web**, además del aviso por mail a info@labatagris.com.

Propuestas aceptadas con el plan:
- El destino por defecto de `loginDestination` pasa a `/inicio`: una cuenta sin panel cae en «Tu cuenta no tiene un perfil profesional» y nunca rebota contra la landing.
- Antispam sin servicios externos: campo trampa, 3 s mínimos con JavaScript, casilla «No soy un robot» y topes en la base (300 por día, 5 por hora por hash de IP con `WEB_FORM_SALT`). Retención de 12 meses.
- Íconos de lucide en lila en lugar de emojis; texto chico con variantes oscuras sobre fondo claro para AA; mail del pie que se arma al hidratar.

Descartados: landing estática en Hostinger con la app en un subdominio (obligaba a mover `APP_URL`, Supabase Auth, Google y los recordatorios), y `/` que decide en el servidor entre landing y tablero (dos layouts en una ruta).

**Qué no cambia.** La portada y los precios del cuidado. Las demás rutas privadas. La paleta del producto: la landing tiene su propia paleta (`--web-*`) bajo `.web-root`. El aviso por WhatsApp con n8n del brief queda para después.

Ronda: [LANDING](web/LANDING.md). Evidencia: [landing](web/evidence/landing/README.md). Diseño y plan: [spec](superpowers/specs/2026-11-03-landing-web-design.md), [plan](superpowers/plans/2026-11-03-landing-web.md).

## ADR-037 — Minuta UX del 29/10, C1: color por persona, inicio «lo urgente primero» y «Tu día de hoy» (2026-11-03)

La minuta UX del 29/10 de la CEO pide distinguir por color al familiar y al cuidador, un inicio con lo urgente primero y un check-in diario «Tu día de hoy» para tildar. El 3/11 el usuario delegó todas las decisiones de la fase C («decidí vos todo y arrancá»). Esta primera tajada (C1) no tiene puntajes ni voz: el score de bienestar y la voz con IA, que chocan con C-08 y con CU-11, van con su propio ADR en C2 y C3.

- **Un color por persona, siempre el mismo.** Violeta para la cuidadora («vos»), azul para la familia: los dos primeros familiares toman los azules de la minuta (`#4A6C9E`, `#5980B8`) y desde el tercero se repiten cuatro azules en orden (`lib/care/personas.ts`). El nombre va siempre escrito al lado del color.
- **El color de la sección no desaparece:** queda en íconos, bordes de tarjeta y menú (CU-11, ADR-032). La banda del encabezado de cada página pasa a llevar el color de la persona de la que habla la página: el azul del familiar en todas sus páginas y el violeta en las de la cuidadora.
- **Inicio de la cuidadora** con, en orden: «Tu día de hoy» (conteo y «Ver tu día»), «Por vencer» y «Turnos próximos» (7 días, de todas las personas y los turnos propios), «Cómo estás vos» (el check-in de bienestar, sin puntaje), «Resúmenes para la consulta» y «Personas que cuidás». Sin nada urgente, una sola tarjeta «Todo tranquilo por ahora».
- **«Tu día de hoy» (`/cuidado/hoy`)** junta a todas las personas: turnos que quedaron sin confirmar, medicación y hábitos (las ocasiones de CU-03 con su confirmación), turnos de hoy, lo que vence pronto y trámites pendientes, con «N cosas para hoy · M hechas».
- **Lo que no se tildó pasa al día siguiente con aviso** solo para turnos (quedan en «Quedaron sin confirmar» hasta 7 días) y trámites (siguen vencidos con «venció hace N días»). **La medicación no pasa:** una dosis de ayer no se toma hoy, y «sin registro» no es «no se hizo» (CU-03).
- **«Por vencer» se arma con trámites, estudios y controles** con fecha: una receta o una orden se carga como trámite con su fecha de vencimiento. No hay un tipo nuevo.
- **Navegación:** la barra del celular pasa a «Inicio · Hoy · Diario · Gastos · Más» y «Bienestar» es lo primero de «Más» (también queda a un toque desde «Cómo estás vos»). En escritorio, «Tu día de hoy» va bajo el logo, fuera del bloque de la persona. La sección `hoy` toma un tono nuevo, `azul`.
- **Sin migraciones ni APIs nuevas:** el navegador junta los ítems y el seguimiento de cada círculo con las APIs de siempre.

Descartados: una RPC que devuelva el día armado (duplicaba permisos de cuatro fuentes y sumaba migración a una tajada de interfaz) y dejar el inicio por persona cambiando solo los colores (no cumplía «ver todo lo de hoy junto»).

**Qué no cambia.** El inicio de cada persona y el de una cuenta que es paciente de su propio círculo (CU-04): esa cuenta aparece como «Vos» en «Tu día de hoy». Los colores de sección, la paleta «Bandada al amanecer» y los contratos de datos. La notificación matinal (C2), el check-in semanal con puntaje (C2), la voz (C3) y la moneda por país (C4).

Ronda: [CU-14](cuidador/CU-14_INICIO_Y_HOY.md). Evidencia: [cu-14](cuidador/evidence/cu-14/README.md). Diseño y plan: [spec](superpowers/specs/2026-11-03-cuidado-c1-inicio-hoy-design.md), [plan](superpowers/plans/2026-11-03-cuidado-c1-inicio-hoy.md).

## ADR-038 — Minuta UX del 29/10, C2: check-in semanal con puntaje de bienestar y enfermedades crónicas con consentimiento (2026-11-04)

La minuta del 29/10 pide un check-in semanal «¿Cómo fue tu semana?» en la sección de la cuidadora, con respuestas que alimentan un score de bienestar visible en «Cómo estás vos» del inicio, y la pregunta opcional «¿Tenés alguna enfermedad crónica?» con consentimiento explícito. La regla C-08 del rework prohíbe puntajes en el cuidado y CU-09 dejó el bienestar sin puntaje. En la planificación del 3/11 el usuario aprobó registrar la excepción en un ADR y el 3-4/11 delegó las decisiones de la fase C.

- **Excepción C-08b.** El puntaje semanal (0 a 100) se muestra solo en `/cuidado/bienestar/semana`, en su tarjeta de Bienestar «Hoy» y en «Cómo estás vos» del inicio de la cuidadora. Lleva consentimiento explícito para guardarse y el aviso «Es orientativo: no mide tu salud ni reemplaza una consulta. Solo vos lo ves.». No hay semáforo ni color por nivel: el anillo es siempre violeta. Fuera de esas superficies rige C-08.
- **Puntaje.** Cinco respuestas de la maqueta, 20 puntos cada una (sueño, cansancio, ánimo, tiempo para vos, ayuda). Lo calcula el servidor (`public.care_weekly_score`) con la misma fórmula que `lib/care/semana.ts`. Tendencia: 5 puntos o más contra la semana anterior con check-in.
- **Consejo corto** según la semana, sin IA. Una semana muy pesada (ánimo 1, cansancio 5 o puntaje de 30 o menos) recomienda hablar con alguien de confianza o con el médico de cabecera, ofrece la escala de sobrecarga y muestra los recursos de apoyo del país (los mismos de ADR-030, sin inventar teléfonos).
- **Privacidad como la escala de sobrecarga.** Tabla `care_weekly_checkins` de la cuenta, con RLS y sin grants para ningún rol. Solo hay RPC con la guarda de CU-09. Hay uno por semana (lunes a domingo en la zona confirmada en Bienestar o, si no hay, en la del dispositivo), y rehacerlo lo reemplaza. «Borrar mi historial» borra de verdad. No va a la familia, a los médicos, a resúmenes, a PDF ni a la IA.
- **Enfermedades crónicas.** La pregunta de «Tu salud» (CU-11) pasa a ser «¿Tenés alguna enfermedad crónica?» y antes pide consentimiento: «Es un dato de salud: solo lo ves vos; no lo ven tu familia, los médicos ni ninguna empresa.».
  - El perfil guarda `saludConsentimiento: { fecha }`.
  - Retirarlo borra las enfermedades.
  - Lo guardado antes del consentimiento pide «Conservar» o «Borrar».
  - Con alguna enfermedad, «Tus controles» invita a cargar el próximo turno propio, que aparece en «Tu día de hoy».
- **Los avisos push** (matinal «Tenés N cosas para hoy» y recordatorio semanal) pasan a una tajada propia, **C2b**: necesitan un tipo de aviso nuevo en el programador de recordatorios de CU-06. Hasta entonces la invitación al check-in es dentro de la plataforma.

Descartados: extender el check-in diario de CU-09 (sus reglas de corrección y recibos son para lo diario y prohíben puntajes) y guardar el semanal en el perfil personal (el puntaje lo calcularía el navegador y no habría borrado propio).

**Qué no cambia.** El check-in diario y las notas de CU-09, la escala de sobrecarga y su excepción C-08a, el resto de C-08.

Ronda: [CU-15](cuidador/CU-15_SEMANA_Y_SALUD.md). Evidencia: [cu-15](cuidador/evidence/cu-15/README.md). Diseño y plan: [spec](superpowers/specs/2026-11-04-cuidado-c2-semana-design.md), [plan](superpowers/plans/2026-11-04-cuidado-c2-semana.md).

## ADR-039 — Minuta UX del 29/10, C3: gastos y turnos por voz con IA, y escuchar el día (2026-11-05)

La minuta pide que quien no sabe o no puede escribir use la plataforma hablando, «incluso para cargar gastos». La plataforma tiene que repetir lo que entendió y pedir confirmación «con un botón grande o diciendo sí», y leer en voz alta. CU-05 dejó gastos y agenda fuera de su asistencia, y CU-11 fijó la voz de Bienestar como dictado del teclado. El usuario aprobó el 3/11 registrar la voz con IA en un ADR y delegó las decisiones de la fase C.

- **Gastos y turnos por voz sobre la asistencia de CU-05.** Dos formularios nuevos, `expense` y `appointment`, con la misma reserva, topes (30 por hora y 120 por día), vencimiento de 30 minutos, descarte del audio, consentimiento y reglas de registros. La transcripción y la estructuración tienen prompts propios (`care-voz-gasto.v1` y `care-voz-turno.v1`) y esquemas estrictos. El resultado suma `quick`: la propuesta de un gasto o un turno, con los campos desconocidos en nulo.
- **Fechas relativas sin conversión por la IA:** el proveedor devuelve «hoy», «mañana» o «el lunes» y el navegador las resuelve con la fecha del dispositivo. Un día de la semana es el próximo; si es hoy, es dentro de una semana, y se avisa.
- **Confirmación solo táctil.** «Entendí esto. ¿Lo guardo?» muestra y lee lo entendido; guarda «Sí, guardar». No se implementa «decí sí»: CU-05 fija que una frase dentro del dictado no tiene efecto operativo, para que un «sí» mal transcripto no guarde un gasto equivocado. Si falta un dato obligatorio (el monto, o el médico o la especialidad), no se puede guardar y «Corregir» abre el formulario con lo entendido.
- **Guardado por la API de ítems del círculo**, como la carga manual, sin procedencia de asistencia (precedente: el resumen de CU-05). Los gastos y turnos propios de la cuidadora, que no tienen círculo, no se dictan.
- **«Escuchar mi día»** en «Tu día de hoy» lee el conteo y los grupos con la voz del dispositivo, sin IA. El comando hablado «¿Qué tengo hoy?» no se implementa: necesitaría reconocimiento permanente o de palabras.
- **Base:** `care_assist_begin` se recrea para permitir estructurar `expense` y `appointment`; la foto sigue siendo solo de indicaciones. Los contratos se regeneran en una migración nueva y 202610140009 queda histórica. `quick` no es obligatorio en la base para convivir con el código anterior mientras se publica.
- **Costo:** cada dictado son dos llamadas (transcripción y estructuración). Sigue los topes por cuenta de CU-05. La cuenta se puede seguir en `care_assist_operations` por formulario (ver `docs/DEPLOYMENT.md`).

Descartados: una ruta nueva que transcriba y estructure de una vez (duplicaba topes, vencimiento e idempotencia ya revisados) e interpretar la transcripción con reglas en el navegador (falla con frases naturales y la minuta pide que la voz pase por la IA).

**Qué no cambia.** La asistencia de indicaciones de CU-05 (su prompt `care-assist.v1.2` y su procedencia), la medicación por voz que ya existe en Medicación, el dictado del teclado de Bienestar (CU-11) y la moneda (C4, ADR-040).

Ronda: [CU-16](cuidador/CU-16_VOZ.md). Evidencia: [cu-16](cuidador/evidence/cu-16/README.md). Diseño y plan: [spec](superpowers/specs/2026-11-05-cuidado-c3-voz-design.md), [plan](superpowers/plans/2026-11-05-cuidado-c3-voz.md).

## ADR-040 — Minuta UX del 29/10, C4: gastos en la moneda de cada país (2026-11-06)

La minuta pide registrar los gastos en la moneda del país donde se registró quien cuida, con el formato de ese país, y que la voz pregunte antes de guardar si se nombra otra moneda. Deja abierta la pregunta de una familia repartida en dos países. El usuario delegó las decisiones de la fase C.

- **Moneda de la cuenta:** la del país del perfil (`PAIS_MONEDA`, los 23 países del registro) o la elegida en «Moneda de tus gastos». Sin país o con «Otro», pesos argentinos. Panamá, Ecuador, El Salvador, Puerto Rico y Estados Unidos van en dólares: la minuta dice «balboas o dólares» y el balboa vale lo mismo.
- **Cada gasto guarda su moneda** (código ISO en el JSON del ítem, sin migración). Los gastos anteriores no la tienen y son pesos argentinos: se cargaron todos con el formato en pesos. Corregir un gasto conserva su moneda. Si no se puede leer el perfil, no se carga un gasto nuevo hasta reintentar: no se supone ninguna moneda.
- **Formato del país y símbolo que distinga:** separadores con `Intl` y el `locale` de la moneda. Símbolos: «$» pesos argentinos (igual que antes, «$25.800»), «$U» pesos uruguayos, «US$» dólares, «S/» soles, «₡» colones, «Q» quetzales. El monto escrito se lee con «,» o «.», porque el teclado del teléfono pone el de su región: una o dos cifras detrás del separador son centavos y tres, miles («12,50» y «12.50» son doce con cincuenta; «1.500», mil quinientos).
- **Sin conversión; totales por moneda.** Si una familia carga en dos monedas, el total, cada categoría y el resumen para compartir suman por separado («$25.800 + US$ 50»). Es la propuesta registrada para la pregunta abierta de la minuta.
- **Voz (C3):** la propuesta de un gasto suma `moneda` (prompt `care-voz-gasto.v2`): el código si el dictado nombra una moneda de la lista; si dice solo «pesos» o ninguna, null, y va la de la cuenta. Si la nombrada es otra, la tarjeta pregunta «¿En qué moneda lo guardo?» y «Sí, guardar» espera la elección. La voz no elige por la familia. «Dólares» o «balboas» en una cuenta en dólares no preguntan. En voz alta, el monto se lee con el nombre de la moneda («5.000 pesos argentinos»), porque un lector puede leer «$» como «dólares».
- **Base:** los contratos de la asistencia se regeneran en `202611060001_care_assist_moneda_contracts.sql`; `202611050002` ya está aplicada en Cloud y queda histórica. `moneda` no es obligatoria en el contrato, para que los resultados de C3 se sigan aceptando mientras se publica.

Descartados: convertir con una cotización (cambia todos los días y no hay fuente oficial en la app); una moneda por círculo (la familia en otro país cargaría en la moneda equivocada); aceptar cualquier código ISO por voz (un gasto en una moneda que la app no conoce se mostraría como pesos).

**Qué no cambia.** El formato de los gastos en pesos argentinos, los gastos ya cargados y la asistencia de indicaciones de CU-05.

Ronda: [CU-17](cuidador/CU-17_MONEDA.md). Evidencia: [cu-17](cuidador/evidence/cu-17/README.md). Diseño y plan: [spec](superpowers/specs/2026-11-06-cuidado-c4-moneda-design.md), [plan](superpowers/plans/2026-11-06-cuidado-c4-moneda.md).

## ADR-041 — Minuta UX del 29/10, C2b: aviso de la mañana y recordatorio del check-in (2026-11-07)

La minuta pide una notificación matinal «Tenés 4 cosas para hoy», que lo no tildado pase al día siguiente con aviso, y pregunta qué día se envía el recordatorio del check-in semanal. El plan propuso domingo a las 20:00. El usuario delegó las decisiones de la fase C y aprobó armar C2b en local y publicarlo con una prueba en su teléfono. El canal push de CU-06 está activo en producción desde el recorrido QA del 19/10, con la recepción comprobada en un Android: C2b no necesita claves ni configuración nuevas.

- **Dos avisos de la cuenta:**
  - **Aviso de la mañana:** «Tenés N cosas para hoy.», a la hora que elige la persona (8:00 por defecto).
  - **Recordatorio del check-in:** «¿Cómo fue tu semana? Hacé el check-in en BataGris.», el día y la hora que elige (domingo 20:00 por defecto).
  - Son de la cuidadora, no de una persona cuidada: una preferencia por cuenta, en «Avisos para vos» de «Mi perfil».
  - «Tu día de hoy» y el check-in enlazan a esa tarjeta.
- **N es lo que queda sin tildar en «Tu día de hoy»:**
  - lo calcula el worker al enviar, con las mismas funciones de la pantalla (`pendientesDelDia` en `lib/care/hoy.ts`), así que incluye los turnos que quedaron sin confirmar;
  - la base solo le pasa los turnos y trámites de los círculos y las ocasiones del día;
  - se cuenta el día del aviso, aunque salga demorado;
  - con N = 0 no hay aviso, y no se recuerda un check-in ya hecho esa semana.
- **Sin nombres ni datos de salud en la pantalla bloqueada:**
  - el payload cifrado (`v: 2`) lleva el tipo y el número; el teléfono arma el texto;
  - el número es una excepción acotada al texto siempre genérico de CU-06: no dice de quién ni qué.
- **Sobre el canal de CU-06, con tablas propias.**
  - **Reutiliza:**
    - dispositivos;
    - «Pausar todos mis avisos»;
    - configuración del canal;
    - cron;
    - worker;
    - service worker;
    - registro de suscripciones.
  - **Tablas `care_notice_*` aparte:** porque los trabajos de CU-06 están atados a una organización de CU-03. Así el motor de medicación no cambia.
  - **El worker:** reparte su ciclo de 8 envíos, primero CU-06.
  - **El cron no se frena por C2b:**
    - la generación nunca espera un dispositivo tomado, como CU-06;
    - cada paso de C2b corre en su propia subtransacción, así que un error ahí no corta los recordatorios de medicación.
- **Consentimiento:**
  - **Por defecto:** todo empieza apagado.
  - **Al encender un aviso:**
    - una cuenta que nunca decidió queda habilitada, salvo que ya tenga avisos de medicación elegidos: habilitarla los mandaría sin que los pida;
    - si la persona pausó todo, sigue en pausa hasta que elija «Reanudar todos mis avisos», que también reanuda los de medicación.
  - **Encender un aviso de cuenta nunca reanuda medicación.**
- **Vigencia y reloj, como CU-06:**
  - cada aviso vale 15 minutos;
  - la zona es la del dispositivo al guardar;
  - un cambio programa desde ese momento y no recupera horarios pasados.

Descartados:
- sumar un tipo de aviso a `care_reminder_jobs`, porque obliga a reescribir funciones publicadas y endurecidas de CU-06;
- avisos programados en el navegador, porque la web no puede avisar con la app cerrada;
- un aviso genérico sin número, porque la minuta lo pide y el número no identifica a nadie.

**Qué no cambia.** Los avisos de medicación de CU-06, su pantalla y su texto, y la configuración del canal.

Ronda: [CU-18](cuidador/CU-18_AVISOS.md). Evidencia: [cu-18](cuidador/evidence/cu-18/README.md). Diseño y plan: [spec](superpowers/specs/2026-11-07-cuidado-c2b-avisos-design.md), [plan](superpowers/plans/2026-11-07-cuidado-c2b-avisos.md).

## ADR-042 — La plataforma en inglés: i18n con español rioplatense como idioma fuente (2026-11-13)

El usuario pidió implementar i18n con traducciones al inglés para toda la plataforma: landing, acceso, lado médico, cuidado, administración, correos, PDF, avisos push y la IA. El 13/11 decidió tres puntos: sin prefijo en la URL, la IA sigue el idioma, y Zarit en inglés espera el texto oficial licenciado. El español (es-AR, voseo) sigue siendo el idioma fuente; el inglés es de EE. UU. (en-US).

- **Librería:** `next-intl` 4.14.9 fijo (con `use-intl` e `icu-minify` fijados por `overrides`), sin enrutamiento por idioma.
  - Mensajes ICU en `messages/{es-AR,en-US}/<espacio>.json`, un archivo por área.
  - Claves tipadas: una clave inexistente no compila.
  - Cada área (web, acceso, médico, cuidado, administración) manda al navegador solo sus espacios (`lib/i18n/areas.ts`).
- **Cómo se elige el idioma** (`lib/i18n/config.ts`), sin prefijo en la URL:
  - **Con sesión:** preferencia de la cuenta → cookie `bg-locale` → es-AR. Nunca el navegador.
  - **Sin sesión:** `?lang=` → cookie → `Accept-Language` → es-AR. Desde el 16/11/2026 el navegador decide también en `/` y `/privacidad`: encendido en Vercel, apagado en local (las pruebas en español no dependen del navegador); `I18N_ACCEPT_LANGUAGE=1` o `=0` lo fuerza.
  - El proxy lo resuelve y lo deja en una cabecera interna que el cliente no puede fijar.
  - Las rutas, la PWA, los encabezados de privacidad, los enlaces de correo y los destinos de las push no cambian.
  - La landing se indexa solo en español: en inglés lleva `noindex`.
- **Preferencia por cuenta en Supabase:**
  - `account_preferences(ui_locale)` y `account_locale()`.
  - Se copia a `app_metadata.ui_locale`: el proxy ya llama a `getUser()` en cada pedido, así que no hay otra consulta, y el cliente no lo puede escribir.
  - `account_locale_init()` (solo service role) da el idioma inicial al aceptar una invitación o en el primer ingreso con Google.
  - Los enlaces de los correos en inglés llevan `?lang=en-US`.
- **Variantes del español:**
  - La interfaz es solo voseo.
  - La voz del cuidado conserva su variante vos/tú en `care_assist_preferences.variant`.
  - `care_assist_preferences.locale` pasa a ser el idioma efectivo (en-US con la interfaz en inglés), así que los lectores SQL de avisos y bienestar no cambian.
- **Lo guardado no se traduce.**
  - Cada consulta por voz guarda su idioma (`voice_sessions.language`, fijado por trigger al crearla e inmutable). Ese idioma define el perfil de transcripción y análisis y los rótulos del PDF.
  - Las notas, los documentos confirmados y los valores de catálogo guardados en español se muestran tal cual, o con un mapa de presentación por idioma.
- **IA en inglés con perfiles propios.** El perfil v2 en español no cambia. El filtro de posología pasa a reconocer patrones en español y en inglés sin importar el idioma.
- **Errores:** viajan como clave desde `lib/` y se traducen en el borde con el idioma del pedido (`CareError`, `careFailure`, `apiError`). Zod nunca usa un mapa de errores global.
- **Zarit:** se traduce todo lo que rodea a la escala.
  - Al principio los 22 ítems quedaban en español hasta tener el texto oficial licenciado.
  - El 13/11 el usuario pidió traducirlos nosotros. `zarit_items.en.json` lleva una traducción propia de la versión española, marcada `traduccionPropia`, con los cortes españoles, y la pantalla lo aclara.
  - Si llega la versión oficial, se reemplaza el archivo sin tocar código.
- **Calidad:** [glosario](i18n/glosario.md) y [guía de estilo](i18n/guia-estilo-en.md) obligatorios. Cada espacio pasa por una revisión independiente de nivel nativo.
  - Antes del lanzamiento necesitan visto bueno: la CEO (eslogan y landing), legal (`/privacidad` en inglés, con «la versión en español prevalece») y el responsable clínico (etiquetas de prioridad).
- **Lanzamiento en dos pasos:**
  1. Se publicó con el selector oculto (13/11, `bd871a1`).
  2. El mismo día el usuario pidió poder probar el inglés en producción y dejó de lado las demás aprobaciones: el selector queda visible por defecto (se apaga con `NEXT_PUBLIC_I18N_SELECTOR=0`).

  3. El 16/11 el usuario pidió que un navegador en inglés pase solo al inglés y que el selector de la landing esté arriba: la negociación queda encendida en producción y el selector va en la barra (siglas ES/EN, con el nombre completo como etiqueta accesible). La landing se sigue indexando solo en español: el inglés lleva `noindex` y los buscadores no mandan `Accept-Language`. Quien elige un idioma con el selector lo conserva por la cookie.

Descartados:
- prefijo `/en` en las rutas, porque cambia la PWA instalada, los encabezados de privacidad, los enlaces de correo y las rutas permitidas de Supabase;
- un único prompt bilingüe, porque rompe la regla de un perfil fijado por trabajo y obligaría a reevaluar el español;
- archivos completos por variante del español, porque duplican espacios enteros y se desalinean;
- traducir al guardar, porque lo guardado es la fuente y no se retraduce.

**Qué no cambia.** El texto en español, carácter por carácter: lo exigen ~4.100 selectores de prueba. Tampoco cambian las rutas, el perfil de IA en español ni la regla de moneda de ADR-040 (el monto se formatea con el país de la moneda). El idioma o el país no alteran una indicación ni habilitan servicios (CU-00).

Evidencia: [i18n](i18n/evidence/README.md). Plan: [plan](superpowers/plans/2026-11-13-i18n.md).
