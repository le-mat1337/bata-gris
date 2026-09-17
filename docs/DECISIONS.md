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
