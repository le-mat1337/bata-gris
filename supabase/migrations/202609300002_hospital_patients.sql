-- Explicit replacements of patient ownership with hospital scope.
begin;

CREATE OR REPLACE FUNCTION public.metrics_cohort(p_start date, p_end date)
 RETURNS TABLE(id uuid, patient_id uuid, created_at timestamp with time zone, result jsonb, follow_up_required boolean, follow_up_date date, decision text, specialty text, birth_date date, coverage text, gender text)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select c.id,c.patient_id,c.created_at,
 jsonb_build_object('diagnosticos',coalesce((select jsonb_agg(jsonb_build_object('descripcion',d->>'name','estado',d->>'status','codificacion',null)) from jsonb_array_elements(s.final->'document'->'diagnoses') d),'[]'),
 'triage',jsonb_build_object('nivel',s.final->'document'->'triage'->'level','origen',case when s.final->'document'->'triage'->'level'='null'::jsonb then 'sin_clasificacion' else 'orientativo' end)),
 c.follow_up_required,c.follow_up_date,c.interconsultation_decision::text,c.interconsultation_specialty,
 p.birth_date,case when p.coverage_status='without_coverage' then 'Sin cobertura' when p.coverage_status='with_coverage' or nullif(btrim(p.coverage),'') is not null then 'Con cobertura' else 'No informada' end,p.gender::text
 from public.consultations c join public.voice_sessions s on s.consultation_id=c.id
 join public.patients p on p.id=c.patient_id and p.hospital_id=public.current_hospital()
 where c.doctor_id=auth.uid() and c.status='validated' and public.clinical_active()
 and (p_start is null or c.created_at>=p_start::timestamp at time zone 'America/Argentina/Tucuman')
 and (p_end is null or c.created_at<p_end::timestamp at time zone 'America/Argentina/Tucuman');
$function$;

CREATE OR REPLACE FUNCTION public.patient_directory(p_query text, p_filter text, p_sort text, p_day date, p_before timestamp with time zone, p_pending text[], p_cursor jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE sql SECURITY DEFINER
 STABLE
 SET search_path TO 'public'
AS $function$
with own as materialized (
  select id, full_name, first_name, last_name, dni, document_type, document_country, birth_date, age,
    coverage, coverage_status, created_at
  from public.patients where hospital_id = public.current_hospital()
), counts as (
  select patient_id, count(*) filter (where status::text = any(p_pending)) as pending_count,
    bool_or(follow_up_required = true and follow_up_date >= p_day) as has_followup
  from public.consultations where public.clinical_active() and doctor_id = auth.uid() and created_at <= p_before
  group by patient_id
), latest as (
  select distinct on (patient_id) patient_id, id, created_at, status
  from public.consultations where public.clinical_active() and doctor_id = auth.uid() and created_at <= p_before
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
$function$;

CREATE OR REPLACE FUNCTION public.patient_document_matches(p_type text, p_country text, p_number text)
 RETURNS SETOF jsonb
 LANGUAGE sql SECURITY DEFINER
 STABLE
 SET search_path TO 'public'
AS $function$
  select jsonb_build_object('id',id,'full_name',full_name,'birth_date',birth_date,
    'dni',dni,'document_type',document_type,'document_country',document_country)
  from public.patients where hospital_id=public.current_hospital() and document_type=p_type
    and document_country=p_country and public.patient_document_key(dni)=public.patient_document_key(p_number)
    and nullif(public.patient_document_key(p_number),'') is not null
  order by created_at,id limit 101;
$function$;

CREATE OR REPLACE FUNCTION public.register_patient(p_data jsonb, p_attempt_id uuid, p_confirmed_ids uuid[] DEFAULT '{}'::uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare existing uuid; matches jsonb; result jsonb;
begin
  if public.current_hospital() is null then return jsonb_build_object('code','unavailable'); end if;
  -- Comparte el cerrojo con altas/ediciones históricas para evitar carreras.
  perform pg_advisory_xact_lock(hashtextextended(public.current_hospital()::text,505));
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
$function$;

CREATE OR REPLACE FUNCTION public.ux05_search_patients(p_query text, p_before timestamp with time zone, p_cursor_date timestamp with time zone DEFAULT NULL::timestamp with time zone, p_cursor_id uuid DEFAULT NULL::uuid)
 RETURNS SETOF jsonb
 LANGUAGE sql SECURITY DEFINER
 STABLE
 SET search_path TO 'public'
AS $function$
  select jsonb_build_object('id', p.id, 'full_name', p.full_name,
    'first_name', p.first_name, 'last_name', p.last_name, 'dni', p.dni, 'document_type', p.document_type, 'document_country', p.document_country,
    'birth_date', p.birth_date, 'created_at', p.created_at)
  from public.patients p
  where p.hospital_id = public.current_hospital() and p.created_at <= p_before
    and (p_cursor_date is null or (p.created_at, p.id) < (p_cursor_date, p_cursor_id))
    and (p_query = '' or strpos(lower(coalesce(p.full_name,'')), lower(p_query)) > 0
      or strpos(lower(coalesce(p.first_name,'')), lower(p_query)) > 0
      or strpos(lower(coalesce(p.last_name,'')), lower(p_query)) > 0
      or strpos(lower(coalesce(p.dni,'')), lower(p_query)) > 0)
  order by p.created_at desc, p.id desc limit 21;
$function$;

CREATE OR REPLACE FUNCTION public.ux05_write_patient(p_data jsonb, p_patient_id uuid DEFAULT NULL::uuid, p_version integer DEFAULT NULL::integer, p_confirm_document_match boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v public.patients%rowtype;
  previous_dni text; previous_type text; previous_country text;
begin
  if public.current_hospital() is null then return jsonb_build_object('code','unavailable'); end if;
  if not public.clinical_active() and p_data ? 'complementary_studies' then return jsonb_build_object('code','invalid'); end if;
  if jsonb_typeof(p_data) <> 'object' or exists (select 1 from jsonb_object_keys(p_data) k
    where k not in ('full_name','first_name','last_name','dni','birth_date','age','gender',
      'nationality','address','locality','country','postal_code','phone','email',
      'coverage','coverage_status','complementary_studies','document_type','document_country','document_unknown','no_last_name','birth_date_unknown','nationalities','phone_country','no_contact','contact_owner','responsible_name','responsible_relationship','apartment','coverage_name_unknown')) then
    return jsonb_build_object('code','invalid');
  end if;
  perform pg_advisory_xact_lock(hashtextextended(public.current_hospital()::text, 505));
  if p_patient_id is not null then
    select * into v from public.patients where id = p_patient_id and hospital_id = public.current_hospital() for update;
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
    if exists (select 1 from public.patients p where p.hospital_id = public.current_hospital()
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
    where id=p_patient_id and hospital_id=public.current_hospital() returning * into v;
  end if;
  return jsonb_build_object('patient', case when public.clinical_active() then to_jsonb(v)-'doctor_id' else to_jsonb(v)-'doctor_id'-'complementary_studies' end);
end;
$function$;

CREATE OR REPLACE FUNCTION public.voice_context_candidates(p_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select coalesce(jsonb_agg(jsonb_build_object('id',h.id,'date',h.created_at,'revision',v.revision,'doctor',v.snapshot->'doctor','document',v.snapshot->'document') order by h.created_at desc,h.id),'[]')
 from public.consultations c join public.consultations h on h.patient_id=c.patient_id and h.hospital_id=c.hospital_id and h.id<>c.id and h.created_at<=c.created_at
 join lateral (select rv.revision,rv.snapshot from public.voice_revisions rv where rv.consultation_id=h.id order by rv.revision desc limit 1) v on true where c.id=p_id and c.doctor_id=auth.uid() and c.hospital_id=public.current_hospital() and public.clinical_active();
$function$;

CREATE OR REPLACE FUNCTION public.voice_resolve_sources(p_id uuid, p_selected jsonb)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select coalesce(jsonb_agg(jsonb_build_object('id',h.id,'date',h.created_at,'revision',rv.revision,'doctor',rv.snapshot->'doctor','document',rv.snapshot->'document') order by h.created_at desc,h.id),'[]')
 from public.consultations c join public.consultations h on h.patient_id=c.patient_id and h.hospital_id=c.hospital_id and h.id<>c.id
 join jsonb_array_elements(p_selected) r on (r->>'id')::uuid=h.id
 join public.voice_revisions rv on rv.consultation_id=h.id and rv.revision=(r->>'revision')::integer
 where c.id=p_id and c.doctor_id=auth.uid() and c.hospital_id=public.current_hospital() and public.clinical_active();
$function$;

CREATE OR REPLACE FUNCTION public.voice_start(p_operation uuid, p_patient uuid DEFAULT NULL::uuid, p_identity jsonb DEFAULT NULL::jsonb, p_matches uuid[] DEFAULT '{}'::uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare pid uuid:=p_patient; result jsonb; existing public.consultations%rowtype; req jsonb;
begin
 if not public.clinical_active() then return '{"status":403}'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_operation::text,0));
 req:=jsonb_build_object('hash',encode(sha256(convert_to(jsonb_build_object('patient',p_patient,'identity',p_identity)::text,'UTF8')),'hex'));
 select * into existing from public.consultations where id=p_operation;
 if found then
  if existing.doctor_id<>auth.uid() or not exists(select 1 from public.voice_operations where consultation_id=p_operation and operation_id=p_operation and request=req) then return '{"status":409}'; end if;
  return jsonb_build_object('status',200,'consultationId',p_operation,'patientId',existing.patient_id);
 end if;
 if p_identity is not null then
  if pid is not null or not public.voice_identity_valid(p_identity) then return '{"status":400}'; end if;
  result:=public.register_patient(p_identity,p_operation,p_matches);
  if result ? 'code' then return result||jsonb_build_object('status',case when result->>'code'='document_match' then 409 else 400 end); end if;
  pid:=(result->>'patientId')::uuid;
 end if;
 if pid is null or not exists(select 1 from public.patients where id=pid and hospital_id=public.current_hospital()) then return '{"status":404}'; end if;
 insert into public.consultations(id,doctor_id,patient_id) values(p_operation,auth.uid(),pid);
 insert into public.voice_sessions(consultation_id,doctor_id,document) values(p_operation,auth.uid(),public.voice_empty());
 insert into public.voice_operations values(p_operation,p_operation,req);
 insert into public.audit_logs(consultation_id,actor_id,action,after) values(p_operation,auth.uid(),'consultation_created','{"workflow":"voice.v1"}');
 return jsonb_build_object('status',200,'consultationId',p_operation,'patientId',pid);
end $function$;

commit;
