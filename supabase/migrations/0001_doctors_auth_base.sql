-- Sesión 2: base mínima de auth — SOLO la tabla `doctors` y su RLS.
-- Compatible con el SQL completo propuesto en docs/DATA_MODEL.md.
-- La Sesión 3 agrega el schema clínico (patients, consultations, audit_logs,
-- enums e índices) en una migración siguiente; NO incluirlo acá.

-- Médicos (1:1 con auth.users)
create table doctors (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null,
  license_number text not null,
  email text not null,
  organization_id uuid,
  created_at timestamptz not null default now()
);

-- RLS: cada médico ve y administra únicamente su propia fila.
alter table doctors enable row level security;

create policy "doctor reads own profile"   on doctors for select using (id = auth.uid());
create policy "doctor updates own profile" on doctors for update using (id = auth.uid());
create policy "doctor inserts own profile" on doctors for insert with check (id = auth.uid());
