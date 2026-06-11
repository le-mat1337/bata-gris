# Stack técnico

## Stack elegido

| Capa | Tecnología | Notas |
|---|---|---|
| Framework | **Next.js 16** (App Router) | Hoy el repo está en 15.2.4; upgrade planificado (ver abajo) |
| UI | **React 19** + **TypeScript** (strict) | |
| Estilos | **Tailwind CSS** + **shadcn/ui** | Ya presentes en el prototipo |
| Auth | **Supabase Auth** | Email/password en MVP; identidad del médico |
| Base de datos | **Supabase Postgres** | Modelo relacional, migraciones SQL versionadas |
| Autorización | **Supabase Row Level Security (RLS)** | Ownership por médico a nivel fila |
| Transcripción | **OpenAI** (audio → texto, español) | |
| Análisis estructurado | **OpenAI structured outputs** vía **Vercel AI SDK** (`generateObject` + Zod) | Patrón ya usado en el prototipo; se conserva |
| Validación | **Zod** | Contrato único para outputs IA |
| Deploy | **Vercel** | |

## Decisión: migrar de Firebase a Supabase

El prototipo actual usa Firebase (Firestore client-side, sin auth ni reglas). Se decidió migrar a Supabase. Plan completo en [SUPABASE_MIGRATION_PLAN.md](./SUPABASE_MIGRATION_PLAN.md); ADR en [DECISIONS.md](./DECISIONS.md).

### Por qué Supabase

1. **Postgres**: modelo relacional real. Las entidades del dominio (médico, paciente, consulta, audit log) son relacionales por naturaleza; Firestore obligaba a duplicación y colecciones ad-hoc (`pacientes`, `todos`).
2. **Row Level Security**: autorización a nivel de fila escrita en SQL, auditable y testeable. En el prototipo Firebase no había ni auth ni reglas: cualquier cliente podía leer/escribir todo.
3. **Mejor auditoría**: triggers, tablas append-only y constraints en Postgres hacen viable un audit log serio.
4. **Modelo relacional con integridad**: foreign keys, enums, constraints — crítico para datos clínicos (un Firestore permisivo acepta cualquier shape).
5. **Proyección SaaS clínico**: organizaciones, roles y multi-tenancy se modelan naturalmente con tablas + RLS sin rehacer la base.
6. **Ownership de datos por médico/organización**: `doctor_id` referenciando `auth.users` + políticas RLS = aislamiento garantizado por la base, no por la app.
7. **Migraciones SQL versionables**: el schema vive en el repo (`supabase/migrations/`), revisable en PRs.

### Qué se conserva del stack del prototipo

- Next.js App Router, React 19, TypeScript, Tailwind, shadcn/ui.
- Vercel AI SDK con `generateObject` + Zod (el patrón es correcto; el schema y el prompt no — ver [CURRENT_REPO_AUDIT.md](./CURRENT_REPO_AUDIT.md)).
- Grabador de voz del browser (MediaRecorder).
- Endpoint de transcripción con OpenAI (limpiando logs sensibles).
- Diccionario de terminología coloquial → médica (como apoyo de UI, no como estructurador principal).

## Upgrade Next.js 15 → 16

**Estado: ✅ ejecutado (Sesión 1, 2026-06-11).** El repo corre `next@16.2.9` con `react@19.2.7`, Turbopack (default de Next 16) en dev y build.

### Qué se hizo

1. **Dependencias `latest` pineadas** a las versiones del lockfile: `ai@4.3.19`, `firebase@12.0.0` (eliminada después, en Sesión 4), `@ai-sdk/openai@1.3.23`, `@radix-ui/react-separator@1.1.7`, `@radix-ui/react-tabs@1.1.12`.
2. **`ignoreBuildErrors` / `ignoreDuringBuilds` eliminados** de `next.config.mjs`: el build ahora verifica TypeScript.
3. **`next lint` reemplazado por ESLint CLI**: script `lint: "eslint ."` con flat config (`eslint.config.mjs`) basada en `eslint-config-next/core-web-vitals` + `/typescript`.
4. **Errores corregidos**: cliente OpenAI con instanciación perezosa en `/api/transcribe` (rompía `next build` sin `OPENAI_API_KEY`); callback `onAnalysisRequest` roto en `app/page.tsx` (tiraba `Function not implemented`, ahora usa `setAiAnalysis`); `require()` en `tailwind.config.ts`; hoisting en `patient-list.tsx`; interfaz vacía en `textarea.tsx`.
5. `tsconfig.json` actualizado por Next 16 (`moduleResolution: bundler`, `jsx: react-jsx`).

### Notas y deuda conocida

- **ESLint quedó en v9**, no v10: `eslint-plugin-react` (vía `eslint-config-next@16.2.9`) todavía no soporta ESLint 10 (`context.getFilename` removido). Subir cuando el ecosistema acompañe.
- **Reglas en `warn` temporal** (`@typescript-eslint/no-explicit-any`, `react-hooks/set-state-in-effect`) y `react/no-unescaped-entities` apagada: la deuda vive casi toda en código que se reemplaza en Fases 2–4 (componentes legacy, `page.tsx`; la capa Firebase ya se eliminó en Sesión 4). Re-elevar a `error` al migrar cada pieza. `npm run lint` pasa con 0 errores / ~47 warnings.
- ~~**`npm install` sigue requiriendo `--legacy-peer-deps`**~~ — **resuelto (2026-06-11)**: `react-day-picker@10` (trae `date-fns@4` como dependencia propia; el del root, sin uso, se eliminó), `vaul@1` (peer de React 19) y `components/ui/calendar.tsx` migrado a la API v9+ de DayPicker. `npm install` corre limpio sin flags.
- No se usó el codemod interactivo; el upgrade fue directo (`npm install next@16 react@latest react-dom@latest`) porque el repo no usa middleware, params dinámicos ni APIs afectadas.
