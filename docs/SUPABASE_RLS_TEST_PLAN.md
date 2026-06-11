# Plan de pruebas RLS (Sesión 3) y resultados

Verifica que el aislamiento por médico de `supabase/migrations/0002_clinical_schema.sql` está garantizado por Postgres/RLS, no por código de aplicación.

## Estado de validación

| Entorno | Estado |
|---|---|
| **Postgres 16 local** (Docker, stub de `auth.uid()`) | ✅ Probado el 2026-06-11 — las 26 verificaciones pasaron (resultados abajo) |
| **Supabase LOCAL completo** (CLI + Docker: Auth real, JWT, cookies, `@supabase/ssr`, PostgREST) | ✅ Probado el 2026-06-11 (Sesión 4), vía la app: dos médicos de prueba; cada uno ve solo sus consultas/pacientes; detalle ajeno → 404; `doctor_id` inyectado en el body → ignorado (la fila sale con el de la sesión); guardado/listado/reuso de paciente OK. Ver [LOCAL_SUPABASE_SETUP.md](./LOCAL_SUPABASE_SETUP.md) |
| **Proyecto Supabase cloud** | ⚠️ **Pendiente** — deliberadamente no se creó todavía (Sesión 4 se validó 100% en local); al crearlo, aplicar `0001`+`0002` y repetir esta matriz con dos cuentas reales |

La prueba local aplica `0001` + `0002` sobre Postgres 16 con un stub mínimo del entorno Supabase (`auth.users`, `auth.uid()` leyendo `request.jwt.claim.sub`, rol `authenticated` con grants amplios — igual que Supabase, donde RLS es quien restringe). Valida la sintaxis de las migraciones y la lógica de las policies; **no** valida la integración Auth real (JWT, cookies, `@supabase/ssr`).

## Cómo repetir contra Supabase real

1. Crear el proyecto en supabase.com y completar `.env.local` (ver README).
2. Aplicar en orden en el SQL Editor (o `supabase db push`):
   - `supabase/migrations/0001_doctors_auth_base.sql`
   - `supabase/migrations/0002_clinical_schema.sql`
3. Crear dos usuarios en Auth (emails ficticios): `doctor_a@example.com` y `doctor_b@example.com`.
4. Completar el perfil de ambos vía la app (`/profile`) o por SQL como cada usuario.
5. Ejecutar la matriz de abajo **con la sesión real de cada usuario** (p. ej. desde la app, o en el SQL Editor con "Run as" / un cliente con el JWT del usuario). **Nunca usar el service role**: bypasea RLS y la prueba no demuestra nada.
6. Documentar los resultados reales actualizando este archivo.

## Matriz de pruebas y resultados (local, 2026-06-11)

Datos 100% ficticios. `A` y `B` son los `auth.users.id` de cada médico.

### patients

| # | Sesión | Operación | Esperado | Resultado local |
|---|---|---|---|---|
| 1 | A | `insert` paciente con `doctor_id = A` | OK | ✅ `INSERT 0 1` |
| 2 | A | `insert` paciente con `doctor_id = B` | rechazado | ✅ `ERROR 42501: new row violates row-level security policy` |
| 3 | A | `update` paciente propio | OK | ✅ `UPDATE 1` |
| 4 | A | `select` pacientes | solo los propios | ✅ 1 fila (solo Paciente Ficticio A) |
| 5 | B | `select` pacientes | solo los propios | ✅ 1 fila (solo Paciente Ficticio B) |
| 6 | B | `update` paciente de A | 0 filas | ✅ `UPDATE 0` |
| 7 | A | `delete` paciente | 0 filas (sin policy) | ✅ `DELETE 0` |

### consultations

| # | Sesión | Operación | Esperado | Resultado local |
|---|---|---|---|---|
| 8 | A | `insert` consulta propia sin paciente | OK | ✅ `INSERT 0 1` |
| 9 | A | `insert` consulta con `patient_id` propio | OK | ✅ `INSERT 0 1` |
| 10 | A | `insert` consulta con `patient_id` de B | rechazado | ✅ `ERROR 42501` |
| 11 | A | `update` consulta propia | OK | ✅ `UPDATE 1` |
| 12 | A | `update` consulta propia vinculando paciente de B | rechazado | ✅ `ERROR 42501` |
| 13 | A | `update` consulta de B | 0 filas | ✅ `UPDATE 0` |
| 14 | A | `select` consultas | solo las propias | ✅ 2 filas (CA1, CA2) |
| 15 | B | `select` consultas | solo las propias | ✅ 1 fila (CB1) |
| 16 | A | `delete` consulta | 0 filas (sin policy) | ✅ `DELETE 0` |

### audit_logs (append-only)

| # | Sesión | Operación | Esperado | Resultado local |
|---|---|---|---|---|
| 17 | A | `insert` con `actor_id = A` sobre consulta propia | OK | ✅ `INSERT 0 1` |
| 18 | A | `insert` con `actor_id = B` | rechazado | ✅ `ERROR 42501` |
| 19 | A | `insert` sobre consulta de B | rechazado | ✅ `ERROR 42501` |
| 20 | A | `select` audit logs | solo de consultas propias | ✅ 1 fila |
| 21 | B | `select` audit logs | no ve los de A | ✅ 0 filas |
| 22 | A | `update audit_logs` | 0 filas (append-only) | ✅ `UPDATE 0` |
| 23 | A | `delete audit_logs` | 0 filas (append-only) | ✅ `DELETE 0` |

### Sin sesión

| # | Sesión | Operación | Esperado | Resultado local |
|---|---|---|---|---|
| 24–26 | sin JWT | `select` en patients/consultations/audit_logs | 0 filas | ✅ 0 filas en las tres |

## SQL de la matriz

Ejecutar cada bloque **como el usuario indicado** (sesión real, no service role). Reemplazar los UUIDs por los reales de cada cuenta.

```sql
-- ===== Como Doctor A =====
insert into patients (id, doctor_id, full_name)
values ('<PA>', '<A>', 'Paciente Ficticio A');                      -- OK

insert into patients (doctor_id, full_name)
values ('<B>', 'Intruso');                                          -- debe fallar (42501)

update patients set coverage = 'OSDE' where id = '<PA>';            -- UPDATE 1

insert into consultations (id, doctor_id) values ('<CA1>', '<A>');  -- OK
insert into consultations (id, doctor_id, patient_id)
values ('<CA2>', '<A>', '<PA>');                                    -- OK
insert into consultations (doctor_id, patient_id)
values ('<A>', '<PB>');                                             -- debe fallar (42501)

update consultations set status = 'transcribed' where id = '<CA1>'; -- UPDATE 1
update consultations set patient_id = '<PB>' where id = '<CA1>';    -- debe fallar (42501)
update consultations set status = 'validated' where id = '<CB1>';   -- UPDATE 0

delete from patients where id = '<PA>';                             -- DELETE 0
delete from consultations where id = '<CA1>';                       -- DELETE 0

insert into audit_logs (consultation_id, actor_id, action)
values ('<CA1>', '<A>', 'created');                                 -- OK
insert into audit_logs (consultation_id, actor_id, action)
values ('<CA1>', '<B>', 'spoofed');                                 -- debe fallar (42501)
insert into audit_logs (consultation_id, actor_id, action)
values ('<CB1>', '<A>', 'intruso');                                 -- debe fallar (42501)

select count(*) from audit_logs;                                    -- solo logs de consultas propias
update audit_logs set action = 'tampered';                          -- UPDATE 0
delete from audit_logs;                                             -- DELETE 0

-- ===== Como Doctor B (espejo) =====
insert into patients (id, doctor_id, full_name)
values ('<PB>', '<B>', 'Paciente Ficticio B');                      -- OK
insert into consultations (id, doctor_id) values ('<CB1>', '<B>');  -- OK
select full_name from patients;                                     -- solo los de B
update patients set coverage = 'x' where id = '<PA>';               -- UPDATE 0
select id from consultations;                                       -- solo las de B
select count(*) from audit_logs;                                    -- 0 (no ve los de A)
```

## Criterio de aceptación

Sesión 3 queda cerrada de verdad (y habilita la Sesión 4) cuando **toda** la matriz pasa contra el proyecto Supabase real con dos cuentas reales. La corrida local de 2026-06-11 da confianza en las policies, pero no reemplaza esa verificación.
