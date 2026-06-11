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

## 2. Qué se elimina

- `lib/firebase.ts`
- `lib/firebase-operations.ts`
- `components/firebase-config-helper.tsx`
- `components/firebase-status.tsx`
- Dependencia `firebase` de `package.json`
- Variables `NEXT_PUBLIC_FIREBASE_*`
- Sección "Configuración de Firebase" de `app/page.tsx`
- Colecciones Firestore `pacientes` / `todos` / `sesiones` (quedan abandonadas; dar de baja el proyecto Firebase cuando termine la migración)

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
3. **Sesión 4** — Reemplazar `lib/firebase-operations.ts` por repositorios Supabase; reescribir `/api/patient-records` como `/api/consultations`; borrar código y dependencia Firebase.
4. **Sesión 5+** — Rediseño del flujo de consulta sobre el nuevo modelo.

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
- [ ] Proyecto Supabase creado (dashboard) y claves en `.env.local`
- [x] Login/logout con Supabase Auth (código listo en Sesión 2; falta proyecto + claves para probar end-to-end)
- [x] Migración mínima `0001_doctors_auth_base.sql` (`doctors` + RLS propia)
- [x] Migración SQL clínica (`patients`, `consultations`, `audit_logs`) — `0002_clinical_schema.sql` (Sesión 3)
- [x] RLS activada y políticas escritas para todas las tablas — Sesión 3
- [ ] Prueba de aislamiento con 2 cuentas de médico — ✅ local (Postgres 16 + stub, [SUPABASE_RLS_TEST_PLAN.md](./SUPABASE_RLS_TEST_PLAN.md)); ⚠️ pendiente contra Supabase real (requiere proyecto + claves)
- [ ] Route handlers nuevos (`/api/consultations`, etc.) sobre Supabase
- [ ] UI desacoplada de Firebase (`patient-list`, `patient-form`)
- [ ] Código Firebase eliminado (`lib/firebase*`, componentes, dependencia, env vars)
- [ ] Proyecto Firebase dado de baja / reglas bloqueadas
