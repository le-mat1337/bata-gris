# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Estado de ampliación clínica

La rama de continuidad amplía resultados médicos mediante contratos v2 compatibles con v1. Ver [matriz vigente](docs/ux/CONTINUIDAD_CLINICA.md). Los registros de sesiones anteriores son históricos. La activación de recuperación se comprueba por entorno; la evidencia remota del 21/09 no habilita por sí sola nuevas escrituras v2.

## Qué es esto

BataGris: *Clinical Decision Support* **no autónomo** para consultorios (MVP/prototipo, no apto para pacientes reales). Graba la consulta, la transcribe, la IA estructura y sugiere salidas **orientativas**, y el médico **valida, edita o rechaza** cada sección antes de guardar. La IA nunca diagnostica, nunca prescribe y nunca encadena pasos automáticamente.

Todo el repo (código, comentarios, docs, commits) está escrito en **español**.

## Comandos

```bash
npm run dev          # servidor de desarrollo (requiere Supabase local corriendo)
npm run build        # build de producción; verifica TypeScript (no ignora errores)
npm run lint         # eslint . (flat config en eslint.config.mjs)
```

Hay pruebas de contratos, SQL y navegador en `scripts/`. Consultar la evidencia por incremento; una prueba simulada no acredita RLS ni integración de proveedores.

### Supabase local (obligatorio para que la app funcione)

Existe despliegue cloud documentado el 2026-09-21. El desarrollo y los fixtures deben usar Supabase local descartable (CLI + Docker); no aplicar migraciones compartidas sin autorización. Este repo usa el rango de puertos **5532x** (API `55321`, DB `55322`, Studio `55323`) — ver `supabase/config.toml`.

```bash
supabase start       # levanta el stack; imprime URL y claves para .env.local
supabase db reset    # aplica supabase/migrations/ en orden (0001 → 0006)
psql postgresql://postgres:postgres@127.0.0.1:55322/postgres -c "\dt"   # doctors, patients, consultations, audit_logs, admin_users, doctor_invitations, admin_audit_logs, password_reset_requests
```

Sin `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` en `.env.local`, todas las rutas devuelven 500. `OPENAI_API_KEY` es opcional (solo transcripción/análisis IA) y suele no estar cargada: en sesiones previas el análisis IA de prueba se sembró por SQL. Guía completa: `docs/LOCAL_SUPABASE_SETUP.md`.

## La dirección vive en /docs

`/docs` es la fuente de verdad del proyecto, no solo documentación: define reglas innegociables, el plan de trabajo por sesiones (`NEXT_SESSIONS_PLAN.md`, cada sesión = un commit con alcance cerrado) y los ADRs (`DECISIONS.md`). Antes de tocar nada que roce IA, datos clínicos o seguridad, leer `AI_GUARDRAILS.md`, `CLINICAL_SAFETY.md` y `SECURITY_AND_PRIVACY.md`. Al cerrar una sesión se actualizan README.md y los docs afectados.

`graphify-out/` es un grafo de conocimiento auxiliar de **solo lectura** (snapshot, puede estar desactualizado); no participa del build.

## Arquitectura

### Máquina de estados de la consulta

```
draft → summarized → ai_generated → validated
```

> **Minimización legal (Sesión 8, ADR-017)**: la app **no persiste transcripciones literales**. La transcripción existe solo como dato **efímero** (audio → route handler → OpenAI → texto temporal en el cliente → resumen clínico → descarte). Se persiste un **resumen clínico** (`consultations.clinical_summary`) NO literal, validado por el médico. El estado `transcribed` queda como **legacy** (ya no se escribe); las columnas `original_transcript`/`corrected_transcript` están **deprecadas** (no se escriben, no se leen, no se muestran).

Cada transición es una **acción explícita del médico** vía un endpoint dedicado; la IA jamás dispara la siguiente etapa:

- `POST /api/consultations` crea la consulta en `draft` (paciente opcional mínimo).
- `POST /api/transcriptions` transcribe audio (no persiste nada; el audio nunca se guarda).
- `POST /api/clinical-summary` genera un resumen clínico asistido por IA desde la transcripción efímera **sin persistir nada**; el médico siempre lo edita/confirma.
- `PATCH /api/consultations/[id]/summary` guarda el **resumen clínico** confirmado por el médico → `summarized`. (Reemplaza al ex `PATCH .../transcription`, eliminado.)
- `POST /api/clinical-analysis` lee `clinical_summary` **desde la DB** (nunca del body; nunca una transcripción), genera análisis validado con Zod estricto → `ai_generated`. 409 si ya generado: `ai_output` nunca se regenera ni se pisa.
- `PATCH /api/consultations/[id]/validate` exige decisión (aceptar/editar/rechazar con motivo) sobre TODAS las secciones, reconstruye los originales server-side desde `ai_output` (el cliente solo manda decisiones) → `validated`. **Nunca escribe `ai_output`** (inmutable): siempre debe poder reconstruirse qué generó la IA vs. qué firmó el médico.

Los endpoints que cambian estado verifican el status previo (409 si no corresponde) y escriben audit log append-only **sin PHI**.

### Capas y reglas de seguridad

- **Frontend** (`app/`, `components/`): nunca llama a OpenAI, nunca usa service role; solo anon key + sesión. shadcn/ui en `components/ui`, flujo clínico en `components/consultations`.
- **Route handlers** (`app/api/*`): único lugar con `OPENAI_API_KEY`. Ningún endpoint acepta `doctorId` del cliente: se deriva de la sesión Supabase. No loguean PHI; a OpenAI no viajan nombre/DNI/cobertura.
- **Supabase**: RLS activado en todas las tablas (aislamiento por médico). `SUPABASE_SERVICE_ROLE_KEY` se usa únicamente para administración/autogestión autorizada en `lib/supabase/admin.ts`; jamás en route handlers clínicos.
- **`proxy.ts`** (raíz): el ex-middleware de Next.js 16; refresca sesión y protege rutas vía `lib/supabase/proxy.ts`. `/api/*` sin sesión → 401 JSON.
- **Schemas Zod** (`lib/schemas/`): contrato único IA ↔ app. `.strict()` en todo: campos extra ⇒ rechazo total, nunca persistencia parcial. El schema de análisis **no admite fármacos/dosis/vía** — lo que el schema no permite, la IA no puede devolver.
- **Prompts versionados** (`lib/prompts/`): el análisis con contexto seleccionado usa `clinical-analysis.v3.ts`; v2 sigue disponible con la capacidad desactivada. Reciben resumen clínico, nunca transcripción; v3 agrega fuentes históricas seleccionadas y separadas (ADR-023). v1/v2 se conservan inmutables para trazabilidad; el resumen asistido usa `clinical-summary.v1.ts`. Nunca editar una versión publicada; cambios de prompt ⇒ nueva versión + revisión contra `AI_GUARDRAILS.md`. Cada análisis persiste `prompt_version` y `model_used`.

### Guardrails de IA (un cambio que los viole no se mergea)

Lista completa con ejemplos en `docs/AI_GUARDRAILS.md`. Los que más afectan al código:

- **"No informa" nunca es "ausente/niega"**: se modela como `no_informado` (`campoClinicoSchema` distingue `informado`/`negado_explicitamente`/`no_informado`) y la UI lo muestra como información faltante, no como dato.
- Solo diagnósticos **diferenciales** con probabilidad cualitativa (`baja|media|alta`, nunca numérica); CIE-10 siempre "a verificar"; triage siempre orientativo (`esOrientativo: z.literal(true)`).
- `limitaciones` nunca vacía (`.min(1)`); `disclaimer` obligatorio; toda sección IA lleva badge "requiere validación médica".

### Compatibilidad de datos

`consultations.structured_data` tiene dos formatos conviviendo: legacy pre-Sesión 5 (strings planos) y el nuevo con `CampoClinico<T>`. La UI de listado debe tolerar ambos (ver `lib/consultations/types.ts`).

### Continuidad clínica implementada en la rama (2026-09-23)

Contratos v2/v3, contexto y episodios, cierre versionado y PDF seleccionado, citas IANA, cuidador/tareas y outbox simulado; métricas poblacionales separadas. No ampliar analytics técnico con contenido clínico. Entidades clínicas se operan bajo sesión/RLS y médico activo. CIE-11 MMS 2026-01 se comprueba server-side antes de firmar; sin configuración, usar código manual no verificado o sin código. Correo normal no configurado: no encolar. Migraciones aditivas con activación cerrada. Ver la matriz antes de modificar contratos o activar entornos.
