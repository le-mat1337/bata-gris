-- Alta en tres pasos. Columnas aditivas; fichas históricas permanecen editables.
alter table public.patients add column document_type text not null default 'dni' check (document_type in ('dni','passport','other'));
alter table public.patients add column document_country text default 'AR';
alter table public.patients add column document_unknown boolean not null default false;
alter table public.patients add column no_last_name boolean not null default false;
alter table public.patients add column birth_date_unknown boolean not null default false;
alter table public.patients add column nationalities text[] not null default '{}';
alter table public.patients add column phone_country text;
alter table public.patients add column no_contact boolean not null default false;
alter table public.patients add column contact_owner text not null default 'patient' check (contact_owner in ('patient','responsible'));
alter table public.patients add column responsible_name text;
alter table public.patients add column responsible_relationship text;
alter table public.patients add column apartment text;
alter table public.patients add column coverage_name_unknown boolean not null default false;

create function public.patient_document_key(value text) returns text
language sql immutable strict set search_path = public as $$
  select upper(regexp_replace(value, '[.[:space:]-]', '', 'g'));
$$;
create function public.patient_document_matches(p_type text, p_country text, p_number text)
returns setof jsonb language sql stable security invoker set search_path = public as $$
  select jsonb_build_object('id',id,'full_name',full_name,'birth_date',birth_date,
    'dni',dni,'document_type',document_type,'document_country',document_country)
  from public.patients where doctor_id=auth.uid() and document_type=p_type
    and document_country=p_country and public.patient_document_key(dni)=public.patient_document_key(p_number)
    and nullif(public.patient_document_key(p_number),'') is not null
  order by created_at,id limit 101;
$$;
revoke all on function public.patient_document_key(text) from public, anon, service_role;
grant execute on function public.patient_document_key(text) to authenticated;
revoke all on function public.patient_document_matches(text,text,text) from public, anon, service_role;
grant execute on function public.patient_document_matches(text,text,text) to authenticated;
create or replace function public.ux05_write_patient(p_data jsonb, p_patient_id uuid default null,
  p_version integer default null, p_confirm_document_match boolean default false)
returns jsonb language plpgsql security invoker set search_path = public as $$
declare
  v public.patients%rowtype;
  previous_dni text; previous_type text; previous_country text;
begin
  if auth.uid() is null then return jsonb_build_object('code','unavailable'); end if;
  if jsonb_typeof(p_data) <> 'object' or exists (select 1 from jsonb_object_keys(p_data) k
    where k not in ('full_name','first_name','last_name','dni','birth_date','age','gender',
      'nationality','address','locality','country','postal_code','phone','email',
      'coverage','coverage_status','complementary_studies','document_type','document_country','document_unknown','no_last_name','birth_date_unknown','nationalities','phone_country','no_contact','contact_owner','responsible_name','responsible_relationship','apartment','coverage_name_unknown')) then
    return jsonb_build_object('code','invalid');
  end if;
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text, 505));
  if p_patient_id is not null then
    select * into v from public.patients where id = p_patient_id and doctor_id = auth.uid() for update;
    if not found then return jsonb_build_object('code','unavailable'); end if;
    if p_version is null or v.admin_version <> p_version then return jsonb_build_object('code','version_conflict'); end if;
    previous_dni := v.dni; previous_type := v.document_type; previous_country := v.document_country;
  end if;
  if p_patient_id is null then v.document_type := 'dni'; v.document_country := 'AR'; v.nationalities := '{}'; v.contact_owner := 'patient'; v.document_unknown := false; v.no_last_name := false; v.birth_date_unknown := false; v.no_contact := false; v.coverage_name_unknown := false; end if;
  v := jsonb_populate_record(v, p_data);
  if p_data ? 'dni' then v.document_unknown := v.dni is null; end if;
  if p_data ? 'birth_date' then v.birth_date_unknown := v.birth_date is null; end if;
  if v.last_name is not null then v.no_last_name := false; end if;
  if v.phone is not null or v.email is not null then v.no_contact := false; end if;
  if (p_data ? 'coverage_status') and v.coverage_status <> 'with_coverage' then v.coverage := null; end if;
  if v.coverage is not null then v.coverage_name_unknown := false; end if;
  if v.dni is not null and btrim(v.dni) <> '' and
    (p_patient_id is null or v.dni is distinct from previous_dni or v.document_type is distinct from previous_type or v.document_country is distinct from previous_country) and not p_confirm_document_match then
    if exists (select 1 from public.patients p where p.doctor_id = auth.uid()
      and public.patient_document_key(p.dni) = public.patient_document_key(v.dni) and p.document_type = v.document_type and p.document_country = v.document_country and (p_patient_id is null or p.id <> p_patient_id)) then
      return jsonb_build_object('code','document_match');
    end if;
  end if;
  if p_patient_id is null then
    insert into public.patients (doctor_id,full_name,first_name,last_name,dni,birth_date,age,gender,
      nationality,address,locality,country,postal_code,phone,email,coverage,coverage_status,complementary_studies,document_type,document_country,document_unknown,no_last_name,birth_date_unknown,nationalities,phone_country,no_contact,contact_owner,responsible_name,responsible_relationship,apartment,coverage_name_unknown)
    values (auth.uid(),v.full_name,v.first_name,v.last_name,v.dni,v.birth_date,v.age,coalesce(v.gender,'unknown'),
      v.nationality,v.address,v.locality,v.country,v.postal_code,v.phone,v.email,v.coverage,v.coverage_status,v.complementary_studies,v.document_type,v.document_country,v.document_unknown,v.no_last_name,v.birth_date_unknown,v.nationalities,v.phone_country,v.no_contact,v.contact_owner,v.responsible_name,v.responsible_relationship,v.apartment,v.coverage_name_unknown)
    returning * into v;
  else
    update public.patients set full_name=v.full_name,first_name=v.first_name,last_name=v.last_name,
      dni=v.dni,birth_date=v.birth_date,age=v.age,gender=v.gender,nationality=v.nationality,
      address=v.address,locality=v.locality,country=v.country,postal_code=v.postal_code,phone=v.phone,
      email=v.email,coverage=v.coverage,coverage_status=v.coverage_status,complementary_studies=v.complementary_studies,document_type=v.document_type,document_country=v.document_country,document_unknown=v.document_unknown,no_last_name=v.no_last_name,birth_date_unknown=v.birth_date_unknown,nationalities=v.nationalities,phone_country=v.phone_country,no_contact=v.no_contact,contact_owner=v.contact_owner,responsible_name=v.responsible_name,responsible_relationship=v.responsible_relationship,apartment=v.apartment,coverage_name_unknown=v.coverage_name_unknown
    where id=p_patient_id and doctor_id=auth.uid() returning * into v;
  end if;
  return jsonb_build_object('patient', to_jsonb(v) - 'doctor_id');
end;
$$;
revoke all on function public.ux05_write_patient(jsonb,uuid,integer,boolean) from public, anon, service_role;
grant execute on function public.ux05_write_patient(jsonb,uuid,integer,boolean) to authenticated;

-- La clave se conserva sin guardar datos personales en el navegador.
create table public.patient_registration_attempts (
  doctor_id uuid not null references public.doctors(id),
  attempt_id uuid not null,
  patient_id uuid not null references public.patients(id),
  primary key (doctor_id, attempt_id)
);
alter table public.patient_registration_attempts enable row level security;
create policy read_own_registration_attempts on public.patient_registration_attempts for select to authenticated
using (doctor_id=auth.uid());
create policy insert_own_registration_attempts on public.patient_registration_attempts for insert to authenticated
with check (doctor_id=auth.uid() and exists(select 1 from public.patients p where p.id=patient_id and p.doctor_id=auth.uid()));
revoke all on public.patient_registration_attempts from public, anon, authenticated;
grant select,insert on public.patient_registration_attempts to authenticated;

create function public.register_patient(p_data jsonb, p_attempt_id uuid, p_confirmed_ids uuid[] default '{}')
returns jsonb language plpgsql security invoker set search_path = public as $$
declare existing uuid; matches jsonb; result jsonb;
begin
  if auth.uid() is null then return jsonb_build_object('code','unavailable'); end if;
  -- Comparte el cerrojo con altas/ediciones históricas para evitar carreras.
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,505));
  select patient_id into existing from public.patient_registration_attempts
    where doctor_id=auth.uid() and attempt_id=p_attempt_id;
  if found then return jsonb_build_object('patientId',existing); end if;
  select coalesce(jsonb_agg(m), '[]'::jsonb) into matches
    from public.patient_document_matches(p_data->>'document_type',p_data->>'document_country',p_data->>'dni') m;
  if exists(select 1 from jsonb_array_elements(matches) m where not ((m->>'id')::uuid=any(coalesce(p_confirmed_ids,'{}'::uuid[])))) then
    return jsonb_build_object('code','document_match','matches',matches);
  end if;
  result := public.ux05_write_patient(p_data,null,null,true);
  if result ? 'code' then return result; end if;
  existing := (result->'patient'->>'id')::uuid;
  insert into public.patient_registration_attempts values(auth.uid(),p_attempt_id,existing);
  return jsonb_build_object('patientId',existing);
end;
$$;
revoke all on function public.register_patient(jsonb,uuid,uuid[]) from public, anon, service_role;
grant execute on function public.register_patient(jsonb,uuid,uuid[]) to authenticated;
create or replace function public.patient_directory(
  p_query text, p_filter text, p_sort text, p_day date, p_before timestamptz,
  p_pending text[], p_cursor jsonb default null
) returns jsonb language sql stable security invoker set search_path = public as $$
with own as materialized (
  select id, full_name, first_name, last_name, dni, document_type, document_country, birth_date, age,
    coverage, coverage_status, created_at
  from public.patients where doctor_id = auth.uid()
), counts as (
  select patient_id, count(*) filter (where status::text = any(p_pending)) as pending_count,
    bool_or(follow_up_required = true and follow_up_date >= p_day) as has_followup
  from public.consultations where doctor_id = auth.uid() and created_at <= p_before
  group by patient_id
), latest as (
  select distinct on (patient_id) patient_id, id, created_at, status
  from public.consultations where doctor_id = auth.uid() and created_at <= p_before
  order by patient_id, created_at desc, id desc
), filtered as materialized (
  select p.*, coalesce(c.pending_count,0) as pending_count,
    case when l.id is not null then jsonb_build_object('id',l.id,'created_at',l.created_at,'status',l.status) end as latest,
    case when p_sort = 'recent' then p.created_at else l.created_at end as sort_date,
    nullif(lower(btrim(coalesce(p.full_name, concat_ws(' ',p.first_name,p.last_name)))), '') collate "C" as sort_name
  from own p left join counts c on c.patient_id = p.id left join latest l on l.patient_id = p.id
  where p.created_at <= p_before
    and (p_filter = 'all' or (p_filter = 'pending' and c.pending_count > 0)
      or (p_filter = 'followup' and c.has_followup))
    and (p_query = '' or strpos(lower(coalesce(p.full_name,'')),lower(p_query)) > 0
      or strpos(lower(coalesce(p.first_name,'')),lower(p_query)) > 0
      or strpos(lower(coalesce(p.last_name,'')),lower(p_query)) > 0
      or strpos(lower(coalesce(p.dni,'')),lower(p_query)) > 0)
), page as (
  select * from filtered f where p_cursor is null or
    case when p_sort = 'name' then
      ((p_cursor->>'name') is not null and (f.sort_name > (p_cursor->>'name') collate "C" or f.sort_name is null))
      or (f.sort_name is not distinct from (p_cursor->>'name') collate "C" and f.id > (p_cursor->>'id')::uuid)
    else
      ((p_cursor->>'date') is not null and (f.sort_date < (p_cursor->>'date')::timestamptz or f.sort_date is null))
      or (f.sort_date is not distinct from (p_cursor->>'date')::timestamptz and f.id > (p_cursor->>'id')::uuid)
    end
  order by case when p_sort = 'name' then sort_name end collate "C" asc nulls last,
    case when p_sort <> 'name' then sort_date end desc nulls last, id asc
  limit 11
)
select jsonb_build_object('total', (select count(*) from own),
  'filtered', (select count(*) from filtered),
  'patients', coalesce((select jsonb_agg(to_jsonb(page) order by
    case when p_sort = 'name' then sort_name end collate "C" asc nulls last,
    case when p_sort <> 'name' then sort_date end desc nulls last, id asc) from page),'[]'::jsonb));
$$;
revoke all on function public.patient_directory(text,text,text,date,timestamptz,text[],jsonb) from public, anon, service_role;
grant execute on function public.patient_directory(text,text,text,date,timestamptz,text[],jsonb) to authenticated;
create or replace function public.ux05_search_patients(p_query text, p_before timestamptz,
  p_cursor_date timestamptz default null, p_cursor_id uuid default null)
returns setof jsonb language sql stable security invoker set search_path = public as $$
  select jsonb_build_object('id', p.id, 'full_name', p.full_name,
    'first_name', p.first_name, 'last_name', p.last_name, 'dni', p.dni, 'document_type', p.document_type, 'document_country', p.document_country,
    'birth_date', p.birth_date, 'created_at', p.created_at)
  from public.patients p
  where p.doctor_id = auth.uid() and p.created_at <= p_before
    and (p_cursor_date is null or (p.created_at, p.id) < (p_cursor_date, p_cursor_id))
    and (p_query = '' or strpos(lower(coalesce(p.full_name,'')), lower(p_query)) > 0
      or strpos(lower(coalesce(p.first_name,'')), lower(p_query)) > 0
      or strpos(lower(coalesce(p.last_name,'')), lower(p_query)) > 0
      or strpos(lower(coalesce(p.dni,'')), lower(p_query)) > 0)
  order by p.created_at desc, p.id desc limit 21;
$$;
create or replace function public.ux05_search_consultations(p_query text, p_before timestamptz,
  p_cursor_date timestamptz default null, p_cursor_id uuid default null,
  p_patient_id uuid default null, p_status text default null,
  p_from timestamptz default null, p_until timestamptz default null)
returns setof jsonb language sql stable security invoker set search_path = public as $$
  select jsonb_build_object('id', c.id, 'status', c.status, 'created_at', c.created_at,
    'follow_up_required', c.follow_up_required, 'interconsultation_decision', c.interconsultation_decision,
    'patient', case when p.id is null then null else jsonb_build_object('id', p.id,
      'full_name', p.full_name, 'first_name', p.first_name, 'last_name', p.last_name,
      'dni', p.dni, 'document_type', p.document_type, 'document_country', p.document_country, 'birth_date', p.birth_date, 'created_at', p.created_at) end)
  from public.consultations c left join public.patients p on p.id = c.patient_id
  where c.doctor_id = auth.uid() and c.created_at <= p_before
    and (p_cursor_date is null or (c.created_at, c.id) < (p_cursor_date, p_cursor_id))
    and (p_patient_id is null or c.patient_id = p_patient_id)
    and (p_status is null or (p_status = 'pending' and c.status <> 'validated') or c.status::text = p_status)
    and (p_from is null or c.created_at >= p_from) and (p_until is null or c.created_at < p_until)
    and (p_query = '' or strpos(lower(coalesce(p.full_name,'')), lower(p_query)) > 0
      or strpos(lower(coalesce(p.first_name,'')), lower(p_query)) > 0
      or strpos(lower(coalesce(p.last_name,'')), lower(p_query)) > 0
      or strpos(lower(coalesce(p.dni,'')), lower(p_query)) > 0)
  order by c.created_at desc, c.id desc limit 21;
$$;
revoke all on function public.ux05_search_patients(text,timestamptz,timestamptz,uuid) from public, anon, service_role;
grant execute on function public.ux05_search_patients(text,timestamptz,timestamptz,uuid) to authenticated;
revoke all on function public.ux05_search_consultations(text,timestamptz,timestamptz,uuid,uuid,text,timestamptz,timestamptz) from public, anon, service_role;
grant execute on function public.ux05_search_consultations(text,timestamptz,timestamptz,uuid,uuid,text,timestamptz,timestamptz) to authenticated;


-- Conserva metadatos también al copiar una ficha desde un borrador histórico.
create or replace function public.update_draft_patient(consultation_id_input uuid, patient_input jsonb)
returns void language plpgsql security invoker set search_path = public
as $$
declare
  consultation_row public.consultations%rowtype;
  old_patient public.patients%rowtype;
  new_patient public.patients%rowtype;
  target_patient_id uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,505));
  select * into consultation_row from public.consultations
    where id = consultation_id_input and doctor_id = auth.uid() for update;
  if not found then raise exception 'Consultation not found' using errcode = 'P0002'; end if;
  if consultation_row.status <> 'draft' then
    raise exception 'Consultation is not a draft' using errcode = 'P0001';
  end if;

  -- Solo se escriben las columnas enumeradas abajo; nunca IDs del payload.
  new_patient := jsonb_populate_record(null::public.patients, patient_input);
  new_patient.gender := coalesce(new_patient.gender, 'unknown');
  if new_patient.coverage_status = 'without_coverage' then new_patient.coverage := null; end if;
  target_patient_id := consultation_row.patient_id;
  if target_patient_id is not null then
    select * into old_patient from public.patients
      where id = target_patient_id and doctor_id = auth.uid() for update;
    if not found then raise exception 'Patient not found' using errcode = 'P0002'; end if;
    new_patient.document_type := old_patient.document_type;
    new_patient.document_country := old_patient.document_country;
    new_patient.document_unknown := old_patient.document_unknown;
    new_patient.no_last_name := old_patient.no_last_name;
    new_patient.birth_date_unknown := old_patient.birth_date_unknown;
    new_patient.nationalities := old_patient.nationalities;
    new_patient.phone_country := old_patient.phone_country;
    new_patient.no_contact := old_patient.no_contact;
    new_patient.contact_owner := old_patient.contact_owner;
    new_patient.responsible_name := old_patient.responsible_name;
    new_patient.responsible_relationship := old_patient.responsible_relationship;
    new_patient.apartment := old_patient.apartment;
    new_patient.coverage_name_unknown := old_patient.coverage_name_unknown;
    if new_patient.nationality is distinct from old_patient.nationality then new_patient.nationalities := '{}'; end if;
    -- Conservar la edad legacy si nunca hubo fecha de nacimiento.
    if old_patient.birth_date is null and new_patient.birth_date is null then
      new_patient.age := old_patient.age;
    end if;
    if row(new_patient.full_name, new_patient.first_name, new_patient.last_name, new_patient.dni, new_patient.birth_date, new_patient.age, new_patient.gender, new_patient.nationality, new_patient.address, new_patient.locality, new_patient.country, new_patient.postal_code, new_patient.phone, new_patient.email, new_patient.coverage, new_patient.coverage_status, new_patient.complementary_studies)
      is not distinct from row(old_patient.full_name, old_patient.first_name, old_patient.last_name, old_patient.dni, old_patient.birth_date, old_patient.age, old_patient.gender, old_patient.nationality, old_patient.address, old_patient.locality, old_patient.country, old_patient.postal_code, old_patient.phone, old_patient.email, old_patient.coverage, old_patient.coverage_status, old_patient.complementary_studies) then
      return;
    end if;
    if exists (select 1 from public.consultations
      where patient_id = target_patient_id and id <> consultation_id_input) then
      target_patient_id := null;
    end if;
  end if;

  if target_patient_id is null then
    insert into public.patients (doctor_id, full_name, first_name, last_name, dni, birth_date, age, gender, nationality, address, locality, country, postal_code, phone, email, coverage, coverage_status, complementary_studies, document_type, document_country, document_unknown, no_last_name, birth_date_unknown, nationalities, phone_country, no_contact, contact_owner, responsible_name, responsible_relationship, apartment, coverage_name_unknown)
      values (auth.uid(), new_patient.full_name, new_patient.first_name, new_patient.last_name, new_patient.dni, new_patient.birth_date, new_patient.age, new_patient.gender, new_patient.nationality, new_patient.address, new_patient.locality, new_patient.country, new_patient.postal_code, new_patient.phone, new_patient.email, new_patient.coverage, new_patient.coverage_status, new_patient.complementary_studies, coalesce(new_patient.document_type,'dni'), case when old_patient.id is null then 'AR' else new_patient.document_country end, coalesce(new_patient.document_unknown,false), coalesce(new_patient.no_last_name,false), coalesce(new_patient.birth_date_unknown,false), coalesce(new_patient.nationalities,'{}'::text[]), new_patient.phone_country, coalesce(new_patient.no_contact,false), coalesce(new_patient.contact_owner,'patient'), new_patient.responsible_name, new_patient.responsible_relationship, new_patient.apartment, coalesce(new_patient.coverage_name_unknown,false))
      returning id into target_patient_id;
  else
    update public.patients set full_name = new_patient.full_name,
      first_name = new_patient.first_name,
      last_name = new_patient.last_name,
      dni = new_patient.dni,
      birth_date = new_patient.birth_date,
      age = new_patient.age,
      gender = new_patient.gender,
      nationality = new_patient.nationality,
      address = new_patient.address,
      locality = new_patient.locality,
      country = new_patient.country,
      postal_code = new_patient.postal_code,
      phone = new_patient.phone,
      email = new_patient.email,
      coverage = new_patient.coverage,
      coverage_status = new_patient.coverage_status,
      complementary_studies = new_patient.complementary_studies
      where id = target_patient_id and doctor_id = auth.uid();
  end if;
  update public.consultations set patient_id = target_patient_id, last_activity_at = now()
    where id = consultation_id_input;
  insert into public.audit_logs (consultation_id, actor_id, action, before, after)
    values (consultation_id_input, auth.uid(), 'draft_patient_updated', null,
      jsonb_build_object('status', 'draft', 'patient_linked', true));
end;
$$;
revoke all on function public.update_draft_patient(uuid, jsonb) from public, anon, service_role;
grant execute on function public.update_draft_patient(uuid, jsonb) to authenticated;

-- Los editores históricos no pueden dejar una excepción contradiciendo un valor real.
create function public.patient_information_coherence() returns trigger
language plpgsql security invoker set search_path=public as $$
begin
  if new.dni is not null then new.document_unknown := false; end if;
  if new.birth_date is not null then new.birth_date_unknown := false; end if;
  if new.last_name is not null then new.no_last_name := false; end if;
  if new.phone is not null or new.email is not null then new.no_contact := false; end if;
  if new.coverage is not null then new.coverage_name_unknown := false; end if;
  if TG_OP='UPDATE' and new.nationality is distinct from old.nationality and new.nationalities is not distinct from old.nationalities then new.nationalities := '{}'; end if;
  return new;
end;
$$;
create trigger patient_information_coherence before insert or update on public.patients
for each row execute function public.patient_information_coherence();
