# Supabase local — setup de desarrollo

Desde la Sesión 4 el desarrollo y la validación se hacen contra **Supabase local** (Supabase CLI + Docker). Este sigue siendo el camino por defecto para desarrollar.

> Desde 2026-06-14 también existe un entorno **cloud** (Vercel + Supabase Cloud) para demo/pruebas con datos ficticios. Todo lo de **deploy/cloud** vive en [DEPLOYMENT.md](./DEPLOYMENT.md); este documento cubre solo el setup **local**, que no requiere proyecto cloud.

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
  -c "select doctor_id, full_name, dni, gender from patients;" \
  -c "select status, original_transcript is not null as orig, corrected_transcript is not null as corr, ai_output from consultations;" \
  -c "select actor_id, action from audit_logs;"  # consultation_created + transcription_confirmed
```

6. **Análisis IA (Sesión 6; requiere `OPENAI_API_KEY`)**: abrir la consulta `transcribed` y click en **Generar análisis clínico orientativo**. La consulta pasa a `ai_generated` y se muestra la pantalla de validación por sección ("Generado por IA — requiere validación médica"). Verificar:

```bash
psql postgresql://postgres:postgres@127.0.0.1:55322/postgres \
  -c "select status, prompt_version, model_used, structured_data != '{}' as sd, ai_output != '{}' as ao, doctor_validated_output, validated_at from consultations order by created_at desc limit 1;" \
  -c "select action, before, after from audit_logs order by created_at desc limit 3;"
# esperado: status=ai_generated, prompt_version=clinical-analysis.v1, model_used no vacío,
# sd/ao=true, doctor_validated_output/validated_at NULL, y audit clinical_analysis_generated sin PHI.
```

   Con un texto que diga "no menciona alergias / no informa medicación", el análisis debe mostrarlas como **no informado — información faltante** (nunca "sin alergias" ni "no toma medicación") y sin ningún fármaco con dosis. Repetir el POST sobre la misma consulta → 409 (no se regenera para no pisar `ai_output`); una consulta `draft` → 409.

6b. **Validación médica (Sesión 7)**: abrir la consulta `ai_generated` — se muestra la pantalla de revisión por sección (9 secciones con "Generado por IA — requiere validación médica" y estado pendiente). Aceptar algunas, **editar al menos una** (textarea precargado con el original) y **rechazar al menos una con motivo** (obligatorio); el botón "Confirmar validación médica" queda deshabilitado hasta llegar a 9/9. Al confirmar, la consulta pasa a `validated` y se muestra "Versión validada por el médico" con conteos y motivos de rechazo. Sin `OPENAI_API_KEY` se puede sembrar un `ai_output` válido por SQL para probar este paso. Verificar:

```bash
psql postgresql://postgres:postgres@127.0.0.1:55322/postgres \
  -c "select status, doctor_validated_output is not null as dvo, validation_notes, validated_at, md5(ai_output::text) from consultations order by created_at desc limit 1;" \
  -c "select action, before, after from audit_logs order by created_at desc limit 11;"
# esperado: status=validated, dvo=true, validated_at no null, md5(ai_output) IDÉNTICO al
# de antes de validar (inmutable), y audit clinical_analysis_validated (conteos por acción)
# + un clinical_section_validated por sección, sin PHI.
```

   Negativas: validar una consulta `draft`/`transcribed` → 409; re-validar una `validated` → 409; payload sin las 9 secciones, con `rejected` + contenido final, con `edited` sin texto, o con metadata que no coincide con `ai_output.metadata` → 400.

7. **Aislamiento**: crear un segundo médico (otro email) y confirmar que no ve consultas/pacientes del primero (lista vacía; `GET /api/consultations/<id ajeno>` → 404; `POST /api/clinical-analysis` con id ajeno → 404; `PATCH /api/consultations/<id ajeno>/validate` → 404).

Los emails de auth (si se habilita confirmación) se ven en Mailpit: `http://127.0.0.1:55324`.

## Google en local (opcional)

El bloque `[auth.external.google]` de `supabase/config.toml` viene con `enabled = false`. Para probar «Continuar con Google» con credenciales propias de Google Cloud (redirección `http://127.0.0.1:55321/auth/v1/callback`): exportar `SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID` y `SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET`, poner `enabled = true` sin commitearlo, reiniciar con `supabase stop && supabase start` y levantar la app con `GOOGLE_AUTH_ENABLED=1`. Solo entra una cuenta que ya exista con el mismo mail.

Sin credenciales, `GOOGLE_AUTH_ENABLED=1` igual muestra el botón; `scripts/check-piloto-acceso.mjs` comprueba el pedido a Supabase y los retornos de error de `/auth/callback`.

## Comandos útiles

```bash
supabase status   # URLs y claves
supabase db reset # re-aplica migraciones desde cero (borra datos locales)
supabase stop     # apaga el stack (los datos persisten salvo --no-backup)
```
