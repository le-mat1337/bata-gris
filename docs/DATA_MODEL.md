# Modelo de datos

## Modelo objetivo (conceptual)

```ts
Doctor {
  id: string                 // = auth.users.id
  name: string
  licenseNumber: string      // matrícula
  email: string
  organizationId?: string    // futuro multi-consultorio; nullable en MVP
  createdAt: Date
}

Patient {
  id: string
  doctorId: string           // ownership
  fullName?: string
  dni?: string
  age?: number
  gender?: "female" | "male" | "non_binary" | "other" | "unknown"  // Sesión 9 (reemplaza a `sex`)
  coverage?: string          // obra social / prepaga
  createdAt: Date
}

Consultation {
  id: string
  doctorId: string
  patientId?: string
  status: "draft" | "summarized" | "ai_generated" | "validated"  // "transcribed" = legacy (pre-Sesión 8)
  clinicalSummary?: string        // resumen clínico NO literal validado por el médico (Sesión 8)
  // originalTranscript / correctedTranscript: DEPRECADAS (Sesión 8 — minimización legal).
  // La transcripción literal ya no se persiste; las columnas quedan vacías/null.
  structuredData: object          // datos clínicos estructurados (post-revisión)
  aiOutput: object                // output IA crudo — NUNCA se pisa
  doctorValidatedOutput?: object  // versión aceptada/editada por el médico
  validationNotes?: string
  promptVersion: string
  modelUsed: string
  createdAt: Date
  validatedAt?: Date
}

AuditLog {
  id: string
  consultationId: string
  actorId: string
  action: string             // created | clinical_summary_confirmed | ai_generated | section_edited | validated | rejected | final_report_downloaded...
  before?: object
  after?: object
  createdAt: Date
}
```

### Payload actual de la API (Sesión 5)

`POST /api/consultations` acepta solo `{ patient?: { fullName?, dni?, age?, gender?, coverage? } }` (Zod `.strict()` rechaza cualquier otro campo, incluida PII no modelada y el legacy `sex`):

- `patients`: `fullName`→`full_name`, `dni`→`dni`, `age`→`age`, `gender` (`female`/`male`/`non_binary`/`other`, otro→`unknown`)→`gender`, `coverage`→`coverage`. Desde Sesión 9 el modelo usa `gender`/`patient_gender`; el legacy `sex`/`patient_sex` fue migrado y dropeado. `doctor_id` SIEMPRE de la sesión. El paciente se **reutiliza por DNI** dentro del médico.
- `consultations`: nace `draft` y vacía (`clinical_summary=null`, `structured_data={}`, `ai_output={}`, `doctor_validated_output=null`, `prompt_version`/`model_used` vacíos). Las columnas `*_transcript` quedan en su default (deprecadas, no se escriben).
- `PATCH /api/consultations/:id/summary` (confirmación médica, Sesión 8): guarda `clinical_summary` (resumen clínico NO literal) y pasa a `summarized`. **Reemplaza** al ex `PATCH .../transcription` (eliminado): desde la minimización legal no se persiste transcripción literal. `POST /api/clinical-summary` ayuda a redactar el resumen con IA pero **no persiste nada**.
- `audit_logs`: un insert `consultation_created` por consulta y un `clinical_summary_confirmed` por confirmación (sin PHI: solo transición de status y un flag de presencia del resumen; **nunca** el contenido). Desde Sesión 6/7 se suman `clinical_analysis_generated`, `clinical_analysis_validated` (conteos por acción) y `clinical_section_validated` (sectionKey + acción), siempre sin contenido clínico. Desde Sesión 10 se suma `final_report_downloaded` (descarga del PDF; `after: { status: "validated", format: "pdf" }`, sin contenido del informe).

### Exportación a PDF (Sesión 10)

`GET /api/consultations/:id/final-report` genera **on-demand** un informe clínico validado en PDF y lo devuelve como descarga (`Content-Disposition: attachment`, `Cache-Control: no-store`). El PDF **no se persiste** (ni en disco ni en Supabase): se arma en memoria server-side (sesión + RLS, sin service role) a partir de `clinical_summary` + `doctor_validated_output` (nunca `*_transcript`, deprecadas). Solo se exporta para consultas `validated` (409 en otro estado). Las secciones rechazadas no incluyen el contenido IA; los diferenciales se rotulan como impresión clínica validada, nunca diagnóstico cerrado.

### Shape de `doctor_validated_output` (Sesión 7)

Contrato real: `clinicalValidationSchema` en `lib/schemas/clinical-validation.ts` (versión `clinical-validation.v1`). Lo escribe únicamente `PATCH /api/consultations/:id/validate` y permite reconstruir qué generó la IA vs. qué firmó el médico:

```ts
{
  sourceAiMetadata: { promptVersion: string; modelUsed: string },  // debe coincidir con ai_output.metadata
  sections: [{
    sectionKey: "resumenClinico" | "datosClinicosEstructurados" | "triage"
      | "diagnosticosDiferenciales" | "pautasAlarma" | "preguntasFaltantes"
      | "sugerenciasMedicas" | "limitaciones" | "disclaimer",   // las 9, obligatorias, sin duplicados
    label: string,                       // canónico, fijado por el servidor
    action: "accepted" | "edited" | "rejected",
    original: unknown,                   // SIEMPRE reconstruido server-side desde ai_output
    final: unknown | null,               // accepted ⇒ copia del original; edited ⇒ texto del médico; rejected ⇒ null
    note?: string,                       // obligatoria si rejected (motivo)
  }],
  validationNotes?: string,              // espejo de la columna validation_notes
  validatedByDoctorAt: string,           // ISO; espejo de la columna validated_at
  validationVersion: "clinical-validation.v1",
}
```

Invariantes (forzadas por Zod + endpoint): `rejected` ⇒ `final = null` y `note` no vacía; `edited` ⇒ `final` texto no vacío; `accepted` ⇒ `final` = original copiado por el servidor. **`ai_output` nunca se modifica** — el update de validación no incluye esa columna.

> El mapeo del formulario legacy (campos `nombreApellido`/`pteid`/etc. y clínicos sueltos → `structured_data`) fue eliminado junto con el formulario en Sesión 5. Las filas creadas en Sesión 4 conservan ese `structured_data` legacy y se leen tal cual.

Los strings clínicos se guardan literales: **"no informa" nunca se normaliza a "niega"/"ausente"**.

Principios:

- `aiOutput` y `doctorValidatedOutput` **siempre separados**: trazabilidad de qué dijo la IA vs. qué firmó el médico.
- `clinicalSummary` es la entrada clínica persistida (resumen NO literal). La transcripción literal **no se guarda** (Sesión 8 — minimización legal, ADR-017): solo vive efímera en el cliente durante el flujo.
- `promptVersion` + `modelUsed` obligatorios en toda consulta con IA.
- Campos de paciente opcionales: el MVP funciona incluso con paciente anónimo/ficticio.

## SQL inicial propuesto (Supabase)

> **Implementado en migraciones.** `doctors` (tabla + sus 3 políticas RLS) vive en `supabase/migrations/0001_doctors_auth_base.sql` (Sesión 2). El resto (enums, `patients`, `consultations`, `audit_logs`, índices, RLS y políticas) vive en `supabase/migrations/0002_clinical_schema.sql` (Sesión 3). Las migraciones son la fuente de verdad; el SQL de abajo es la referencia conceptual. Nota: `0002` endurece dos cosas respecto de este borrador — los `with check` de insert/update en `consultations` impiden vincular un paciente de otro médico, y el insert de `audit_logs` exige que la consulta sea propia además de `actor_id = auth.uid()`. Aislamiento verificado localmente (ver [SUPABASE_RLS_TEST_PLAN.md](./SUPABASE_RLS_TEST_PLAN.md)); pendiente repetir contra el proyecto Supabase real.

```sql
-- Extensiones
create extension if not exists "pgcrypto";

-- ENUMs
-- 'summarized' agregado en 0004 (Sesión 8); 'transcribed' queda como legacy.
create type consultation_status as enum ('draft', 'transcribed', 'summarized', 'ai_generated', 'validated');
-- patient_gender agregado en 0005 (Sesión 9); el legacy patient_sex fue dropeado.
create type patient_gender as enum ('female', 'male', 'non_binary', 'other', 'unknown');

-- Médicos (1:1 con auth.users)
create table doctors (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null,
  license_number text not null,
  email text not null,
  organization_id uuid,
  created_at timestamptz not null default now()
);

-- Pacientes
create table patients (
  id uuid primary key default gen_random_uuid(),
  doctor_id uuid not null references doctors (id),
  full_name text,
  dni text,
  age int check (age between 0 and 130),
  gender patient_gender default 'unknown',
  coverage text,
  created_at timestamptz not null default now()
);

-- Consultas
create table consultations (
  id uuid primary key default gen_random_uuid(),
  doctor_id uuid not null references doctors (id),
  patient_id uuid references patients (id),
  status consultation_status not null default 'draft',
  clinical_summary text,                          -- resumen clínico NO literal (Sesión 8, migración 0004)
  original_transcript text not null default '',   -- DEPRECADA (Sesión 8): no se escribe ni se lee
  corrected_transcript text,                      -- DEPRECADA (Sesión 8): no se escribe ni se lee
  structured_data jsonb not null default '{}',
  ai_output jsonb not null default '{}',
  doctor_validated_output jsonb,
  validation_notes text,
  prompt_version text not null default '',
  model_used text not null default '',
  created_at timestamptz not null default now(),
  validated_at timestamptz
);

-- Audit log (append-only)
create table audit_logs (
  id uuid primary key default gen_random_uuid(),
  consultation_id uuid not null references consultations (id),
  actor_id uuid not null references doctors (id),
  action text not null,
  before jsonb,
  after jsonb,
  created_at timestamptz not null default now()
);

create index idx_patients_doctor on patients (doctor_id);
create index idx_consultations_doctor on consultations (doctor_id, created_at desc);
create index idx_audit_consultation on audit_logs (consultation_id, created_at);

-- RLS
alter table doctors enable row level security;
alter table patients enable row level security;
alter table consultations enable row level security;
alter table audit_logs enable row level security;

create policy "doctor reads own profile"  on doctors for select using (id = auth.uid());
create policy "doctor updates own profile" on doctors for update using (id = auth.uid());
create policy "doctor inserts own profile" on doctors for insert with check (id = auth.uid());

create policy "own patients select" on patients for select using (doctor_id = auth.uid());
create policy "own patients insert" on patients for insert with check (doctor_id = auth.uid());
create policy "own patients update" on patients for update using (doctor_id = auth.uid());
-- sin DELETE en MVP

create policy "own consultations select" on consultations for select using (doctor_id = auth.uid());
create policy "own consultations insert" on consultations for insert with check (doctor_id = auth.uid());
create policy "own consultations update" on consultations for update using (doctor_id = auth.uid());
-- sin DELETE en MVP

create policy "audit insert as self" on audit_logs for insert with check (actor_id = auth.uid());
create policy "audit select own consultations" on audit_logs for select
  using (exists (
    select 1 from consultations c
    where c.id = audit_logs.consultation_id and c.doctor_id = auth.uid()
  ));
-- sin UPDATE ni DELETE: append-only
```

## Datos sensibles

Esta base contiene **datos de salud** (categoría especialmente protegida — Ley 25.326 en Argentina) y PII:

| Dato | Dónde vive | Tratamiento |
|---|---|---|
| DNI | `patients.dni` | Opcional en MVP; minimizar; nunca en logs ni prompts |
| Nombre completo | `patients.full_name` | Opcional; no enviarlo a OpenAI (la IA no lo necesita) |
| Domicilio / teléfono / email del paciente | **No modelados en MVP** | Decisión deliberada: el prototipo viejo los pedía y no aportan al flujo clínico del MVP |
| Cobertura | `patients.coverage` | Opcional |
| Datos clínicos (síntomas, antecedentes, alergias, diagnósticos) | `consultations.*` | Núcleo del producto; protegido por RLS; nunca en logs |
| Resumen clínico (NO literal, validado por el médico) | `consultations.clinical_summary` | Dato de salud; protegido por RLS; nunca en logs ni en mensajes de error |
| Transcripción literal | **No se persiste** (Sesión 8) | Efímera/tránsito: vive solo en el cliente durante el flujo y se descarta. Columnas `*_transcript` deprecadas |
| Audio | **No se persiste** | Ver [SECURITY_AND_PRIVACY.md](./SECURITY_AND_PRIVACY.md) |

Reglas:

- **Minimización**: solo se guarda lo que el flujo clínico necesita.
- **No PHI en logs** (server ni browser). Loguear IDs, estados y duraciones, nunca contenido.
- **No PII innecesaria en prompts**: a OpenAI van datos clínicos y edad/género si aportan, no nombre/DNI/contacto.
- Borrado/anonimización: fuera del MVP, pero el modelo (FKs, soft-delete futuro) no lo bloquea.
