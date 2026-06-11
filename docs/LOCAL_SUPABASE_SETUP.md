# Supabase local — setup de desarrollo

Desde la Sesión 4 el desarrollo y la validación se hacen contra **Supabase local** (Supabase CLI + Docker). **No existe todavía proyecto Supabase cloud y no hace falta para desarrollar.**

## Requisitos

- [Supabase CLI](https://supabase.com/docs/guides/cli) (probado con v2.101.0)
- Docker corriendo

## Levantar el stack

```bash
supabase start      # primera vez descarga imágenes; imprime URL y claves
supabase db reset   # aplica en orden las migraciones de supabase/migrations/
```

> **Puertos**: este repo usa el rango **5532x** (API `55321`, DB `55322`, Studio `55323`, Mailpit `55324`) en vez del default `5432x`, para poder convivir con otros proyectos Supabase locales en la misma máquina. Está configurado en `supabase/config.toml`.

`supabase db reset` aplica `0001_doctors_auth_base.sql` y `0002_clinical_schema.sql`. Para verificar:

```bash
supabase status
psql postgresql://postgres:postgres@127.0.0.1:55322/postgres -c "\dt"
# debe listar: doctors, patients, consultations, audit_logs
```

## Configurar `.env.local`

Con los valores que imprime `supabase start` / `supabase status`:

```env
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:55321
NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon/publishable key local>
# Documentado pero NO usado por la app (solo tareas administrativas justificadas):
SUPABASE_SERVICE_ROLE_KEY=<secret/service role key local>
# Opcional: solo para transcripción/análisis IA, no para la persistencia:
OPENAI_API_KEY=
```

Reglas:

- `.env.local` **nunca se commitea** (ya está en `.gitignore`).
- El service role local existe porque la CLI lo genera, pero **ningún route handler de usuario debe usarlo**: el camino normal es anon key + cookies de sesión + RLS.
- Las claves locales son defaults compartidos de la CLI: no sirven (ni deben usarse) en ningún entorno real.

## Probar el flujo

```bash
npm run dev
```

1. Abrir `http://localhost:3000` → redirige a `/login`.
2. Crear cuenta (email/password; el local no exige confirmación por email).
3. Completar perfil (nombre + matrícula) en `/profile`.
4. En el dashboard, click en **Nueva consulta**: datos opcionales del paciente → crear borrador → confirmar **consentimiento verbal** (sin esto la grabación queda bloqueada) → grabar y transcribir (requiere `OPENAI_API_KEY`; sin clave, usar la entrada manual de transcripción) → revisar/corregir el texto → **Confirmar transcripción**.
5. Verificar las filas (la consulta debe quedar `transcribed`, con transcripción original y corregida separadas y `ai_output = '{}'`):

```bash
psql postgresql://postgres:postgres@127.0.0.1:55322/postgres \
  -c "select doctor_id, full_name, dni, sex from patients;" \
  -c "select status, original_transcript is not null as orig, corrected_transcript is not null as corr, ai_output from consultations;" \
  -c "select actor_id, action from audit_logs;"  # consultation_created + transcription_confirmed
```

6. **Aislamiento**: crear un segundo médico (otro email) y confirmar que no ve consultas/pacientes del primero (lista vacía; `GET /api/consultations/<id ajeno>` → 404).

Los emails de auth (si se habilita confirmación) se ven en Mailpit: `http://127.0.0.1:55324`.

## Comandos útiles

```bash
supabase status   # URLs y claves
supabase db reset # re-aplica migraciones desde cero (borra datos locales)
supabase stop     # apaga el stack (los datos persisten salvo --no-backup)
```
