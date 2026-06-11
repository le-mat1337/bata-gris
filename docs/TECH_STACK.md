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

**Estado: planificado, no ejecutado.** El repo sigue en `next@15.2.4`. Razones para no actualizar a ciegas en esta sesión:

- `next.config.mjs` tiene `ignoreBuildErrors` y `ignoreDuringBuilds`: un build "verde" no prueba nada; primero conviene poder compilar honestamente.
- El proyecto no tiene tests; la única verificación real es manual (grabación + flujo completo).
- Hay dependencias fijadas en `latest` (`ai`, `firebase`, algunos Radix) que pueden re-resolverse durante el upgrade y romper cosas sin relación con Next.

### Qué implica Next.js 16 para este repo

- **`next lint` fue eliminado**: el script `lint` del `package.json` deja de funcionar; migrar a ESLint CLI (`eslint .`) o Biome.
- **Turbopack es el bundler por defecto** (dev y build): verificar que el build funcione; hay escape hatch a Webpack si algo falla.
- **`middleware.ts` pasa a llamarse `proxy.ts`**: no afecta (este repo no tiene middleware).
- **APIs dinámicas async (`params`, `searchParams`, `cookies()`)**: la página actual es un client component sin params; impacto bajo.
- **Node.js ≥ 20.9 requerido**: el entorno actual (Node 25) cumple.
- **React 19.2**: ya estamos en `react@^19`; compatible.
- Codemod oficial: `npx @next/codemod@canary upgrade latest`.

### Plan (Sesión 1 de [NEXT_SESSIONS_PLAN.md](./NEXT_SESSIONS_PLAN.md))

1. Pinear las dependencias `latest` a versiones concretas (snapshot del lockfile actual).
2. Quitar `ignoreBuildErrors` / `ignoreDuringBuilds` y corregir lo que aparezca.
3. `npx @next/codemod@canary upgrade latest`.
4. Reemplazar script `lint`.
5. Verificar `next build` y el flujo de grabación/transcripción manualmente.
