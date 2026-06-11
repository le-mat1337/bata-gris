# Plan de migración: Firebase → Supabase

## 1. Estado actual detectado

- Firebase se inicializa **en el cliente** (`lib/firebase.ts`) con config vía `NEXT_PUBLIC_*` y defaults hardcodeados del proyecto `inter` (región nam5).
- **No hay Firebase Auth en uso**: se importa `getAuth` pero nadie inicia sesión. No hay ownership de datos.
- **No hay reglas de seguridad documentadas en el repo**: si Firestore está en modo test, cualquier cliente con la config pública puede leer/escribir/borrar todo (incluye `deletePatientRecord` expuesto).
- Operaciones en `lib/firebase-operations.ts`: CRUD sobre colecciones `pacientes`, `todos` (legacy) y `sesiones`, con nombre y matrícula del médico **hardcodeados** en cada write.
- `app/api/patient-records/route.ts` usa el SDK *client* de Firebase desde un route handler (anti-patrón: SDK de browser en servidor, sin admin SDK ni credenciales de servidor).
- Componentes acoplados a Firebase: `firebase-config-helper.tsx`, `firebase-status.tsx`, `patient-list.tsx`, `patient-form.tsx`.
- Dependencia `firebase: "latest"` en `package.json`.
- No hay datos productivos que migrar (solo datos demo/prueba). **No se necesita migración de datos, solo de código.**

## 2. Qué se elimina — ✅ eliminado en Sesión 4 (2026-06-11)

- ✅ `lib/firebase.ts`
- ✅ `lib/firebase-operations.ts`
- ✅ `components/firebase-config-helper.tsx`
- ✅ `components/firebase-status.tsx`
- ✅ `app/api/patient-records/route.ts` (reemplazado por `/api/consultations`)
- ✅ Dependencia `firebase` de `package.json` (y del lockfile)
- ✅ Variables `NEXT_PUBLIC_FIREBASE_*` y `NEXT_PUBLIC_HIDE_FIREBASE_CONFIG` de `.env.example`
- ✅ Sección "Configuración de Firebase" y textos "Proyecto Firebase" de la UI
- ⏳ Colecciones Firestore `pacientes` / `todos` / `sesiones` (quedan abandonadas; **pendiente del usuario**: dar de baja el proyecto Firebase `inter`)

## 3. Qué se reemplaza

| Hoy (Firebase) | Mañana (Supabase) |
|---|---|
| Firestore client-side sin auth | Postgres + RLS, acceso vía route handlers y clientes Supabase con sesión |
| Sin login | Supabase Auth (email/password) |
| Colección `pacientes` (mezcla paciente + consulta + análisis en un doc) | Tablas `patients` y `consultations` separadas |
| Colección `sesiones` | Columnas de estado en `consultations` |
| Médico hardcodeado en cada write | `doctor_id` derivado de la sesión (`auth.uid()`) |
| Sin auditoría | Tabla `audit_logs` append-only |

## 4. Variables de entorno nuevas

```env
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
OPENAI_API_KEY=
```

> ⚠️ **`SUPABASE_SERVICE_ROLE_KEY` nunca debe usarse en el cliente** ni llevar prefijo `NEXT_PUBLIC_`. Bypasea RLS. Solo en server-side y solo si una tarea administrativa lo exige; el camino normal es el cliente con sesión + RLS.

Ya existe `.env.example` en la raíz con estas variables (sin valores).

## 5. Tablas necesarias

`doctors`, `patients`, `consultations`, `audit_logs`. SQL completo propuesto en [DATA_MODEL.md](./DATA_MODEL.md).

## 6. Políticas RLS necesarias

- **Todas las tablas con RLS activado** (`alter table ... enable row level security`).
- `doctors`: cada médico ve/edita solo su propia fila (`id = auth.uid()`).
- `patients`: `select/insert/update` solo donde `doctor_id = auth.uid()`. Sin `delete` en MVP (soft-delete futuro).
- `consultations`: `select/insert/update` solo donde `doctor_id = auth.uid()`. Sin `delete`.
- `audit_logs`: `insert` solo con `actor_id = auth.uid()`; `select` solo de logs de consultas propias; **sin `update` ni `delete`** (append-only).
- Service role queda fuera de RLS por diseño: por eso jamás va al cliente.

## 7. Orden de implementación

1. **Sesión 2 ✅ (2026-06-11)** — Auth base implementada: login/signup/logout con `@supabase/ssr` (server actions), `proxy.ts` (Next 16) con refresh de sesión y redirecciones, zona protegida `app/(protected)/` con chequeo server-side de sesión + perfil, página `/profile` (nombre + matrícula obligatoria) y migración mínima `supabase/migrations/0001_doctors_auth_base.sql` (solo tabla `doctors` + RLS propia). **Pendiente del usuario**: crear el proyecto en supabase.com, completar `.env.local` y aplicar la migración.
2. **Sesión 3 ✅ (2026-06-11)** — Schema clínico + RLS en `supabase/migrations/0002_clinical_schema.sql` (`patients`, `consultations`, `audit_logs`, enums `consultation_status`/`patient_sex`, índices, RLS y policies; `doctors` intacta de `0001`). Sin DELETE en tablas clínicas; `audit_logs` append-only; una consulta no puede vincularse a paciente ajeno. Aislamiento verificado **localmente** con dos médicos simulados (Postgres 16 + stub `auth.uid()`, 26/26 checks — ver [SUPABASE_RLS_TEST_PLAN.md](./SUPABASE_RLS_TEST_PLAN.md)). **Pendiente del usuario**: crear el proyecto Supabase real, aplicar `0001`+`0002` y repetir la matriz con dos cuentas reales.
3. **Sesión 4 ✅ (2026-06-11)** — Persistencia migrada a Supabase y Firebase eliminado por completo. Route handlers nuevos `POST/GET /api/consultations` y `GET /api/consultations/[id]` (cliente con sesión + RLS, `doctor_id` SIEMPRE de `auth.getUser()`, Zod descarta `doctorId`/PII no modelada del body, sin service role, sin PHI en logs); capa `lib/consultations/{types,mappers}.ts` con el mapeo legacy → `patients` + `consultations`; `patient-form`/`patient-list` adaptados a la API; `/api/*` sin sesión responde 401 JSON (antes redirigía a `/login`). **Validado end-to-end contra Supabase LOCAL** (CLI + Docker, puertos 5532x — ver [LOCAL_SUPABASE_SETUP.md](./LOCAL_SUPABASE_SETUP.md)): guardado, listado, reuso de paciente por DNI, aislamiento entre dos médicos de prueba, `doctor_id` inyectado en body ignorado. **No se creó proyecto Supabase cloud** (decisión explícita); cuando exista, aplicar `0001`+`0002` y repetir la matriz RLS.
4. **Sesión 5 ✅ (2026-06-11)** — Flujo de consulta rediseñado sobre el nuevo modelo: nueva consulta `draft` (payload mínimo `{ patient? }`, sin campos legacy), consentimiento obligatorio antes de grabar, `POST /api/transcriptions` (reemplaza a `/api/transcribe`, eliminado), transcripción editable y confirmación médica vía `PATCH /api/consultations/[id]/transcription` (→ `transcribed`). Sin auto-trigger de IA, sin datos hardcodeados, sin PII no modelada. Validado end-to-end contra Supabase local.

## 8. Riesgos

| Riesgo | Mitigación |
|---|---|
| Borrar Firebase antes de que Supabase funcione | No tocar Firebase hasta que el flujo completo ande sobre Supabase (feature parity primero) |
| Usar service role en route handlers "porque es más fácil" | Regla dura: route handlers usan el cliente con sesión del médico; service role requiere justificación escrita en PR |
| RLS mal escrita que silenciosamente devuelve 0 filas (parece bug) o expone datos | Test manual con 2 cuentas en Sesión 3 antes de construir encima |
| Datos demo con PII ficticia copiados al nuevo modelo | Sembrar Supabase solo con fixtures marcadas como demo |
| `@supabase/ssr` y cookies en Next 16 | Seguir el patrón oficial de `@supabase/ssr` para App Router; ya está la base en `lib/supabase/server.ts` |

## 9. Checklist de migración

- [x] Dependencias `@supabase/supabase-js` y `@supabase/ssr` instaladas
- [x] `.env.example` con variables Supabase
- [x] `lib/supabase/client.ts` y `lib/supabase/server.ts` creados
- [x] Supabase LOCAL configurado (`supabase init` + `supabase start`, puertos 5532x) y claves locales en `.env.local` — Sesión 4. ⏳ Proyecto Supabase **cloud**: deliberadamente NO creado todavía
- [x] Login/logout con Supabase Auth — probado end-to-end contra Supabase local (Sesión 4)
- [x] Migración mínima `0001_doctors_auth_base.sql` (`doctors` + RLS propia)
- [x] Migración SQL clínica (`patients`, `consultations`, `audit_logs`) — `0002_clinical_schema.sql` (Sesión 3)
- [x] RLS activada y políticas escritas para todas las tablas — Sesión 3
- [x] Prueba de aislamiento con 2 cuentas de médico — ✅ Sesión 3 con stub y ✅ Sesión 4 contra el stack Supabase local completo (auth real + PostgREST); ⚠️ repetir contra Supabase cloud cuando exista el proyecto
- [x] Route handlers nuevos (`/api/consultations` POST/GET, `/api/consultations/[id]` GET) sobre Supabase — Sesión 4
- [x] UI desacoplada de Firebase (`patient-list`, `patient-form`) — Sesión 4
- [x] Código Firebase eliminado (`lib/firebase*`, componentes, `/api/patient-records`, dependencia, env vars) — Sesión 4
- [ ] Proyecto Firebase dado de baja / reglas bloqueadas (**pendiente del usuario**: el proyecto cloud `inter` sigue existiendo fuera del repo)
