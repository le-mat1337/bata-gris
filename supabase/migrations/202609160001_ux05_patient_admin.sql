-- UX-05: edición explícita versionada y coincidencias exactas visibles.
-- No unicidad ni limpieza/fusión de duplicados históricos. No cambia RLS.
alter table public.patients add column admin_version integer not null default 1;

create function public.guard_patient_admin_write() returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  if TG_OP = 'INSERT' then
    new.admin_version := 1;
  else
    new.admin_version := old.admin_version + 1;
  end if;
  return new;
end;
$$;
create trigger guard_patient_admin_write before insert or update on public.patients
for each row execute function public.guard_patient_admin_write();

-- Desempate estable en páginas e historial por paciente.
create index idx_patients_doctor_order on public.patients (doctor_id, created_at desc, id desc);
create index idx_consultations_patient_order on public.consultations (doctor_id, patient_id, created_at desc, id desc);

-- RPC por POST: búsquedas identificatorias en cuerpo, no en URLs de PostgREST.
create function public.ux05_search_patients(p_query text, p_before timestamptz,
  p_cursor_date timestamptz default null, p_cursor_id uuid default null)
returns setof jsonb language sql stable security invoker set search_path = public as $$
  select jsonb_build_object('id', p.id, 'full_name', p.full_name,
    'first_name', p.first_name, 'last_name', p.last_name, 'dni', p.dni,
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
create function public.ux05_search_consultations(p_query text, p_before timestamptz,
  p_cursor_date timestamptz default null, p_cursor_id uuid default null,
  p_patient_id uuid default null, p_status text default null,
  p_from timestamptz default null, p_until timestamptz default null)
returns setof jsonb language sql stable security invoker set search_path = public as $$
  select jsonb_build_object('id', c.id, 'status', c.status, 'created_at', c.created_at,
    'follow_up_required', c.follow_up_required, 'interconsultation_decision', c.interconsultation_decision,
    'patient', case when p.id is null then null else jsonb_build_object('id', p.id,
      'full_name', p.full_name, 'first_name', p.first_name, 'last_name', p.last_name,
      'dni', p.dni, 'birth_date', p.birth_date, 'created_at', p.created_at) end)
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
revoke all on function public.ux05_search_patients(text,timestamptz,timestamptz,uuid) from public;
grant execute on function public.ux05_search_patients(text,timestamptz,timestamptz,uuid) to authenticated;
revoke all on function public.ux05_search_consultations(text,timestamptz,timestamptz,uuid,uuid,text,timestamptz,timestamptz) from public;
grant execute on function public.ux05_search_consultations(text,timestamptz,timestamptz,uuid,uuid,text,timestamptz,timestamptz) to authenticated;

-- Escritura administrativa explícita. Coincidencia no implica identidad.
create function public.ux05_write_patient(p_data jsonb, p_patient_id uuid default null,
  p_version integer default null, p_confirm_document_match boolean default false)
returns jsonb language plpgsql security invoker set search_path = public as $$
declare
  v public.patients%rowtype;
  previous_dni text;
begin
  if auth.uid() is null then return jsonb_build_object('code','unavailable'); end if;
  if jsonb_typeof(p_data) <> 'object' or exists (select 1 from jsonb_object_keys(p_data) k
    where k not in ('full_name','first_name','last_name','dni','birth_date','age','gender',
      'nationality','address','locality','country','postal_code','phone','email',
      'coverage','coverage_status','complementary_studies')) then
    return jsonb_build_object('code','invalid');
  end if;
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text, 505));
  if p_patient_id is not null then
    select * into v from public.patients where id = p_patient_id and doctor_id = auth.uid() for update;
    if not found then return jsonb_build_object('code','unavailable'); end if;
    if p_version is null or v.admin_version <> p_version then return jsonb_build_object('code','version_conflict'); end if;
    previous_dni := v.dni;
  end if;
  v := jsonb_populate_record(v, p_data);
  if v.dni is not null and btrim(v.dni) <> '' and
    (p_patient_id is null or v.dni is distinct from previous_dni) and not p_confirm_document_match then
    if exists (select 1 from public.patients p where p.doctor_id = auth.uid()
      and p.dni = v.dni and (p_patient_id is null or p.id <> p_patient_id)) then
      return jsonb_build_object('code','document_match');
    end if;
  end if;
  if p_patient_id is null then
    insert into public.patients (doctor_id,full_name,first_name,last_name,dni,birth_date,age,gender,
      nationality,address,locality,country,postal_code,phone,email,coverage,coverage_status,complementary_studies)
    values (auth.uid(),v.full_name,v.first_name,v.last_name,v.dni,v.birth_date,v.age,coalesce(v.gender,'unknown'),
      v.nationality,v.address,v.locality,v.country,v.postal_code,v.phone,v.email,v.coverage,v.coverage_status,v.complementary_studies)
    returning * into v;
  else
    update public.patients set full_name=v.full_name,first_name=v.first_name,last_name=v.last_name,
      dni=v.dni,birth_date=v.birth_date,age=v.age,gender=v.gender,nationality=v.nationality,
      address=v.address,locality=v.locality,country=v.country,postal_code=v.postal_code,phone=v.phone,
      email=v.email,coverage=v.coverage,coverage_status=v.coverage_status,complementary_studies=v.complementary_studies
    where id=p_patient_id and doctor_id=auth.uid() returning * into v;
  end if;
  return jsonb_build_object('patient', to_jsonb(v) - 'doctor_id');
end;
$$;
revoke all on function public.ux05_write_patient(jsonb,uuid,integer,boolean) from public;
grant execute on function public.ux05_write_patient(jsonb,uuid,integer,boolean) to authenticated;
