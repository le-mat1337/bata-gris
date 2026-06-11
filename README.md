# InterOMed

Sistema de **consulta médica asistida por IA** para consultorios: graba la consulta, la transcribe, estructura los datos clínicos y genera salidas orientativas (triage, pautas de alarma, diagnósticos diferenciales sugeridos, preguntas faltantes) que el médico **valida, edita o rechaza** antes de guardar la historia final.

> ⚠️ **Advertencia clínica**
>
> InterOMed es un *Clinical Decision Support* **no autónomo** y este repo es un **MVP/prototipo**: no diagnostica, no prescribe y **no debe usarse con pacientes reales**. Toda salida de IA es orientativa y requiere validación médica obligatoria. "No informa" nunca se interpreta como "niega" o "ausente". Ver [docs/AI_GUARDRAILS.md](./docs/AI_GUARDRAILS.md) y [docs/CLINICAL_SAFETY.md](./docs/CLINICAL_SAFETY.md).

## Estado

MVP en transición: existe un prototipo funcional (v0: Next.js 15 + Firebase) auditado en [docs/CURRENT_REPO_AUDIT.md](./docs/CURRENT_REPO_AUDIT.md), y una migración en curso hacia el stack objetivo. El plan de trabajo está en [docs/NEXT_SESSIONS_PLAN.md](./docs/NEXT_SESSIONS_PLAN.md).

## Stack objetivo

Next.js 16 · React 19 · TypeScript · Tailwind · shadcn/ui · **Supabase** (Auth + Postgres + RLS) · OpenAI (transcripción + análisis estructurado con Zod) · Vercel.

(El repo ya corre Next.js 16 con build honesto — Sesión 1 completada el 2026-06-11. Todavía contiene código Firebase que será reemplazado — ver [docs/SUPABASE_MIGRATION_PLAN.md](./docs/SUPABASE_MIGRATION_PLAN.md).)

## Instalación local

```bash
# Node >= 20.9 (probado con Node 25)
npm install --legacy-peer-deps   # conflicto preexistente react-day-picker/date-fns
cp .env.example .env.local       # completar claves
npm run dev
```

> **Desde la Sesión 2 la app requiere un proyecto Supabase**: crear uno en [supabase.com](https://supabase.com), completar `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_ANON_KEY` en `.env.local` y aplicar **en orden** las migraciones de `supabase/migrations/` (`0001_doctors_auth_base.sql`, luego `0002_clinical_schema.sql`; SQL Editor del dashboard o `supabase db push`). Sin esas claves, todas las rutas devuelven 500 (el proxy de auth no puede crear el cliente). Tras aplicar `0002`, verificar el aislamiento RLS con dos cuentas según [docs/SUPABASE_RLS_TEST_PLAN.md](./docs/SUPABASE_RLS_TEST_PLAN.md).

> `--legacy-peer-deps` sigue siendo necesario por una incompatibilidad heredada del prototipo (`react-day-picker@8` declara peer `date-fns@^2||^3` y el repo usa `date-fns@4`); se resuelve recién al actualizar/eliminar `react-day-picker` (post-Sesión 1).

## Variables de entorno

Ver `.env.example`. Resumen:

| Variable | Uso |
|---|---|
| `OPENAI_API_KEY` | Transcripción y análisis. **Solo server-side.** |
| `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Cliente Supabase (protegido por RLS) |
| `SUPABASE_SERVICE_ROLE_KEY` | ⚠️ Bypasea RLS. **Nunca en cliente.** |
| `NEXT_PUBLIC_FIREBASE_*` | Legacy del prototipo; desaparecen con la migración |

Nunca commitear claves reales (`.env*` está en `.gitignore`).

## Scripts

| Script | Acción |
|---|---|
| `npm run dev` | Servidor de desarrollo |
| `npm run build` | Build de producción (verifica TypeScript; ya no ignora errores) |
| `npm run start` | Servir build |
| `npm run lint` | ESLint CLI (`eslint .`, flat config en `eslint.config.mjs`) |

## Documentación

Toda la documentación vive en [`/docs`](./docs/README.md): estrategia del MVP, arquitectura, modelo de datos, diseño y guardrails de IA, seguridad clínica, seguridad/privacidad, plan de migración a Supabase, roadmap, auditoría del repo, ADRs y plan de sesiones.

## Próximos pasos

1. ~~**Sesión 1**: upgrade a Next.js 16 + build honesto.~~ ✅ (2026-06-11)
2. ~~**Sesión 2**: Supabase Auth base (login/logout, rutas protegidas, perfil de médico).~~ ✅ (2026-06-11)
3. ~~**Sesión 3**: schema SQL clínico completo + RLS (`0002_clinical_schema.sql`).~~ ✅ (2026-06-11; aislamiento probado localmente — falta re-probar contra Supabase real)
4. **Sesión 4**: reemplazo de Firebase por Supabase (`/api/consultations`, adaptar UI, eliminar `lib/firebase*` y la dependencia).
5. **Sesiones 5–7**: rediseño del flujo de consulta, IA segura y validación médica obligatoria.
6. **Sesión 8**: testing con casos clínicos ficticios.

Detalle en [docs/NEXT_SESSIONS_PLAN.md](./docs/NEXT_SESSIONS_PLAN.md) y [docs/ROADMAP.md](./docs/ROADMAP.md).
