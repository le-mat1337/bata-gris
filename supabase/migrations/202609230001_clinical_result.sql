-- Additive v2 compatibility. Does not activate writes or rewrite historical results.
create or replace function public.ux04b_matches_contract(v jsonb, spec jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
declare child jsonb; prop text; allowed text[];
begin
  if v is null then return false; end if;
  if spec ? 'any' then
    for child in select jsonb_array_elements(spec->'any') loop
      if public.ux04b_matches_contract(v,child) then return true; end if;
    end loop;
    return false;
  end if;
  if spec ? 'enum' then return (spec->'enum') @> jsonb_build_array(v); end if;
  if jsonb_typeof(v) is distinct from spec->>'type' then return false; end if;
  if spec->>'type'='object' then
    select coalesce(array_agg(key),'{}') into allowed from jsonb_object_keys(spec->'props') key;
    if v-allowed <> '{}'::jsonb then return false; end if;
    for prop,child in select key,value from jsonb_each(spec->'props') loop
      if not v ? prop then
        if not coalesce((child->>'optional')::boolean,false) then return false; end if;
      elsif not public.ux04b_matches_contract(v->prop,child) then return false; end if;
    end loop;
  elsif spec->>'type'='array' then
    if jsonb_array_length(v)<coalesce((spec->>'min')::int,0) then return false; end if;
    if spec ? 'max' and jsonb_array_length(v)>(spec->>'max')::int then return false; end if;
    for child in select jsonb_array_elements(v) loop
      if not public.ux04b_matches_contract(child,spec->'item') then return false; end if;
    end loop;
  elsif spec->>'type'='string' then
    if spec ? 'max' and length(v#>>'{}')>(spec->>'max')::int then return false; end if;
    if spec ? 'uuid' and (v#>>'{}') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return false; end if;
    if length(v#>>'{}')<coalesce((spec->>'min')::int,0) then return false; end if;
  end if;
  return true;
exception when others then return false;
end $$;
create function public.clinical_result_valid(v jsonb, pending boolean default false) returns boolean
language sql immutable set search_path = '' as $$
 select (pending and v = 'null'::jsonb) or public.ux04b_matches_contract(v, case when pending then '{"type":"object","props":{"motivo":{"any":[{"any":[{"type":"object","props":{"estado":{"enum":["informado"]},"valor":{"type":"string","min":1,"max":20000}}},{"type":"object","props":{"estado":{"enum":["negado_explicitamente"]}}},{"type":"object","props":{"estado":{"enum":["no_informado"]}}}]},{"type":"object","props":{"estado":{"enum":["informado"]},"valor":{"enum":[""]}}}]},"antecedentes":{"any":[{"any":[{"type":"object","props":{"estado":{"enum":["informado"]},"valor":{"type":"string","min":1,"max":20000}}},{"type":"object","props":{"estado":{"enum":["negado_explicitamente"]}}},{"type":"object","props":{"estado":{"enum":["no_informado"]}}}]},{"type":"object","props":{"estado":{"enum":["informado"]},"valor":{"enum":[""]}}}]},"hallazgos":{"any":[{"any":[{"type":"object","props":{"estado":{"enum":["informado"]},"valor":{"type":"string","min":1,"max":20000}}},{"type":"object","props":{"estado":{"enum":["negado_explicitamente"]}}},{"type":"object","props":{"estado":{"enum":["no_informado"]}}}]},{"type":"object","props":{"estado":{"enum":["informado"]},"valor":{"enum":[""]}}}]},"triage":{"any":[{"any":[{"type":"object","props":{"origen":{"enum":["sin_clasificacion"]},"fundamento":{"type":"string","min":1,"max":20000}}},{"type":"object","props":{"origen":{"enum":["medico","ia_aceptada"]},"nivel":{"enum":["bajo","moderado","alto","emergencia"]},"fundamento":{"type":"string","min":1,"max":20000}}}]},{"type":"object","props":{"origen":{"enum":["sin_clasificacion"]},"fundamento":{"enum":[""]}}},{"type":"object","props":{"origen":{"enum":["medico","ia_aceptada"]},"nivel":{"enum":["bajo","moderado","alto","emergencia"]},"fundamento":{"enum":[""]}}}]},"diagnosticos":{"type":"array","min":0,"max":100,"item":{"type":"object","props":{"id":{"type":"string","min":0,"uuid":true},"descripcion":{"type":"string","min":0,"max":2000},"estado":{"enum":["provisional","confirmado","descartado"]},"codificacion":{"any":[{"type":"object","props":{"sistema":{"enum":["CIE-11-MMS","CIE-10"]},"codigo":{"type":"string","min":1,"max":200},"descripcion":{"type":"string","min":0,"max":1000},"version":{"type":"string","min":1,"max":100},"entidad":{"any":[{"type":"string","min":0,"max":500},{"type":"null"}]},"estado":{"enum":["verificado","no_verificado","invalido"]}}},{"type":"null"}]}}}},"indicaciones":{"any":[{"any":[{"type":"object","props":{"estado":{"enum":["informado"]},"valor":{"type":"string","min":1,"max":20000}}},{"type":"object","props":{"estado":{"enum":["negado_explicitamente"]}}},{"type":"object","props":{"estado":{"enum":["no_informado"]}}}]},{"type":"object","props":{"estado":{"enum":["informado"]},"valor":{"enum":[""]}}}]},"pautasAlarma":{"any":[{"any":[{"type":"object","props":{"estado":{"enum":["informado"]},"valor":{"type":"string","min":1,"max":20000}}},{"type":"object","props":{"estado":{"enum":["negado_explicitamente"]}}},{"type":"object","props":{"estado":{"enum":["no_informado"]}}}]},{"type":"object","props":{"estado":{"enum":["informado"]},"valor":{"enum":[""]}}}]},"seguimiento":{"any":[{"any":[{"type":"object","props":{"estado":{"enum":["informado"]},"valor":{"type":"string","min":1,"max":20000}}},{"type":"object","props":{"estado":{"enum":["negado_explicitamente"]}}},{"type":"object","props":{"estado":{"enum":["no_informado"]}}}]},{"type":"object","props":{"estado":{"enum":["informado"]},"valor":{"enum":[""]}}}]},"observaciones":{"type":"array","min":0,"max":100,"item":{"type":"object","props":{"id":{"type":"string","min":0,"uuid":true},"referenciaConsulta":{"type":"string","min":0,"uuid":true},"referenciaObservacion":{"type":"string","min":0,"uuid":true},"evolucion":{"enum":["nuevo","persistente","resuelto"]},"texto":{"type":"string","min":1,"max":2000}}}}}}'::jsonb else '{"type":"object","props":{"motivo":{"any":[{"type":"object","props":{"estado":{"enum":["informado"]},"valor":{"type":"string","min":1,"max":20000}}},{"type":"object","props":{"estado":{"enum":["negado_explicitamente"]}}},{"type":"object","props":{"estado":{"enum":["no_informado"]}}}]},"antecedentes":{"any":[{"type":"object","props":{"estado":{"enum":["informado"]},"valor":{"type":"string","min":1,"max":20000}}},{"type":"object","props":{"estado":{"enum":["negado_explicitamente"]}}},{"type":"object","props":{"estado":{"enum":["no_informado"]}}}]},"hallazgos":{"any":[{"type":"object","props":{"estado":{"enum":["informado"]},"valor":{"type":"string","min":1,"max":20000}}},{"type":"object","props":{"estado":{"enum":["negado_explicitamente"]}}},{"type":"object","props":{"estado":{"enum":["no_informado"]}}}]},"triage":{"any":[{"type":"object","props":{"origen":{"enum":["sin_clasificacion"]},"fundamento":{"type":"string","min":1,"max":20000}}},{"type":"object","props":{"origen":{"enum":["medico","ia_aceptada"]},"nivel":{"enum":["bajo","moderado","alto","emergencia"]},"fundamento":{"type":"string","min":1,"max":20000}}}]},"diagnosticos":{"type":"array","min":0,"max":100,"item":{"type":"object","props":{"id":{"type":"string","min":0,"uuid":true},"descripcion":{"type":"string","min":1,"max":2000},"estado":{"enum":["provisional","confirmado","descartado"]},"codificacion":{"any":[{"type":"object","props":{"sistema":{"enum":["CIE-11-MMS","CIE-10"]},"codigo":{"type":"string","min":1,"max":200},"descripcion":{"type":"string","min":0,"max":1000},"version":{"type":"string","min":1,"max":100},"entidad":{"any":[{"type":"string","min":0,"max":500},{"type":"null"}]},"estado":{"enum":["verificado","no_verificado","invalido"]}}},{"type":"null"}]}}}},"indicaciones":{"any":[{"type":"object","props":{"estado":{"enum":["informado"]},"valor":{"type":"string","min":1,"max":20000}}},{"type":"object","props":{"estado":{"enum":["negado_explicitamente"]}}},{"type":"object","props":{"estado":{"enum":["no_informado"]}}}]},"pautasAlarma":{"any":[{"type":"object","props":{"estado":{"enum":["informado"]},"valor":{"type":"string","min":1,"max":20000}}},{"type":"object","props":{"estado":{"enum":["negado_explicitamente"]}}},{"type":"object","props":{"estado":{"enum":["no_informado"]}}}]},"seguimiento":{"any":[{"type":"object","props":{"estado":{"enum":["informado"]},"valor":{"type":"string","min":1,"max":20000}}},{"type":"object","props":{"estado":{"enum":["negado_explicitamente"]}}},{"type":"object","props":{"estado":{"enum":["no_informado"]}}}]},"observaciones":{"type":"array","min":0,"max":100,"item":{"type":"object","props":{"id":{"type":"string","min":0,"uuid":true},"referenciaConsulta":{"type":"string","min":0,"uuid":true},"referenciaObservacion":{"type":"string","min":0,"uuid":true},"evolucion":{"enum":["nuevo","persistente","resuelto"]},"texto":{"type":"string","min":1,"max":2000}}}}}}'::jsonb end);
$$;
revoke all on function public.clinical_result_valid(jsonb,boolean) from public, anon, authenticated, service_role;

create or replace function public.ux04b_content_valid(p jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
declare s jsonb; keys text[] := array['resumenClinico','datosClinicosEstructurados','triage',
'diagnosticosDiferenciales','pautasAlarma','preguntasFaltantes','sugerenciasMedicas','limitaciones','disclaimer'];
seen text[] := '{}';
begin
  if p->>'schemaVersion' = 'partial-review.v2' then
    if not p ? 'medicalResult' or not public.clinical_result_valid(p->'medicalResult', true) then return false; end if;
    p := jsonb_set(p-'medicalResult','{schemaVersion}','"partial-review.v1"');
  end if;
  if jsonb_typeof(p) is distinct from 'object' or not p ?& array['schemaVersion','sections','validationNotes']
    or p - array['schemaVersion','sections','validationNotes'] <> '{}'::jsonb
    or p->>'schemaVersion' <> 'partial-review.v1'
    or jsonb_typeof(p->'validationNotes') <> 'string' or length(p->>'validationNotes') > 5000
    or jsonb_typeof(p->'sections') <> 'array' then return false; end if;
  if jsonb_array_length(p->'sections') > 9 then return false; end if;
  for s in select value from jsonb_array_elements(p->'sections') loop
    if jsonb_typeof(s) is distinct from 'object' or not s ?& array['sectionKey','action','editedText','note']
      or s - array['sectionKey','action','editedText','note'] <> '{}'::jsonb
      or jsonb_typeof(s->'sectionKey') <> 'string' or not (s->>'sectionKey' = any(keys)) or s->>'sectionKey' = any(seen)
      or jsonb_typeof(s->'action') not in ('null','string') or (s->'action' <> 'null'::jsonb and s->>'action' not in ('accepted','edited','rejected'))
      or jsonb_typeof(s->'note') <> 'string' or length(s->>'note') > 2000
      or jsonb_typeof(s->'editedText') <> 'object' then return false; end if;
    seen := array_append(seen, s->>'sectionKey');
    if s->'editedText'->>'kind' = 'original' then
      if s->'editedText' <> '{"kind":"original"}'::jsonb then return false; end if;
    elsif s->'editedText'->>'kind' = 'text' then
      if not (s->'editedText') ? 'value' or (s->'editedText') - array['kind','value'] <> '{}'::jsonb
        or jsonb_typeof(s->'editedText'->'value') <> 'string'
        or length(s->'editedText'->>'value') > 20000 then return false; end if;
    else return false; end if;
  end loop;
  return true;
exception when others then return false;
end $$;
create or replace function public.ux04b_validate(p_id uuid, p_token jsonb, p_output jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c public.consultations%rowtype; cyc public.partial_review_cycles%rowtype;
  r public.partial_reviews%rowtype; s jsonb; d jsonb; original jsonb; ref text;
  seen text[] := '{}'; k text; stamp timestamptz; result jsonb; counts jsonb;
  final_sections jsonb := '[]';
  section_labels jsonb := '{"resumenClinico":"Resumen clínico","datosClinicosEstructurados":"Datos clínicos estructurados","triage":"Triage orientativo","diagnosticosDiferenciales":"Diagnósticos diferenciales sugeridos","pautasAlarma":"Pautas de alarma","preguntasFaltantes":"Preguntas faltantes","sugerenciasMedicas":"Sugerencias médicas a considerar","limitaciones":"Limitaciones","disclaimer":"Disclaimer"}';
  keys text[] := array['resumenClinico','datosClinicosEstructurados','triage','diagnosticosDiferenciales',
    'pautasAlarma','preguntasFaltantes','sugerenciasMedicas','limitaciones','disclaimer'];
begin
  -- Lectura bajo el mismo bloqueo y con expiración oportunista; devuelve códigos sin contenido en errores.
  result := public.ux04b_review(p_id);
  if result->>'status' <> '200' then return result - 'analysis'; end if;
  select * into c from public.consultations where id=p_id;
  select * into cyc from public.partial_review_cycles where consultation_id=p_id;
  select * into r from public.partial_reviews where consultation_id=p_id;
  ref := result->>'originalRef';
  if jsonb_typeof(p_token) is distinct from 'object' or p_token - array['generation','version','originalRef'] <> '{}'::jsonb
    or not p_token ?& array['generation','version','originalRef'] then return '{"status":400}'::jsonb; end if;
  if c.status <> 'ai_generated' or cyc.state is distinct from 'active'
    or p_token->>'generation' is distinct from cyc.generation::text
    or p_token->'version' is distinct from to_jsonb(cyc.version)
    or p_token->>'originalRef' is distinct from ref or r.original_ref is distinct from ref
    then return '{"status":409}'::jsonb; end if;
  if p_output->>'validationVersion' = 'clinical-validation.v2' then
    if r.content->>'schemaVersion' is distinct from 'partial-review.v2'
      or not public.clinical_result_valid(p_output->'medicalResult',false)
      or p_output->'medicalResult' is distinct from r.content->'medicalResult'
      then return '{"status":400}'::jsonb; end if;
    -- Only server verified terminology may carry verified status (catalogue integration follows).
    if exists(select 1 from jsonb_array_elements(p_output->'medicalResult'->'diagnosticos') diagnosis
      where diagnosis->'codificacion'->>'estado'='verificado') then return '{"status":400}'::jsonb; end if;
    -- Longitudinal references are not accepted until their resolver is installed.
    if jsonb_array_length(p_output->'medicalResult'->'observaciones') <> 0 then return '{"status":400}'::jsonb; end if;
    if p_output->'medicalResult'->'triage'->>'origen' = 'ia_aceptada' and
      (p_output->'medicalResult'->'triage'->>'nivel' is distinct from c.ai_output->'analysis'->'triage'->>'nivel'
       or p_output->'medicalResult'->'triage'->>'fundamento' is distinct from c.ai_output->'analysis'->'triage'->>'fundamento'
       or not exists(select 1 from jsonb_array_elements(p_output->'sections') x where x->>'sectionKey'='triage' and x->>'action'='accepted'))
       then return '{"status":400}'::jsonb; end if;
  elsif p_output ? 'medicalResult' or r.content->>'schemaVersion'='partial-review.v2' then return '{"status":400}'::jsonb;
  end if;
  if jsonb_typeof(p_output) is distinct from 'object'
    or p_output - array['sourceAiMetadata','sections','validationNotes','validatedByDoctorAt','validationVersion','medicalResult'] <> '{}'::jsonb
    or not p_output ?& array['sourceAiMetadata','sections','validatedByDoctorAt','validationVersion']
    or p_output->>'validationVersion' not in ('clinical-validation.v1','clinical-validation.v2')
    or p_output->'sourceAiMetadata' is distinct from c.ai_output->'metadata'
    or jsonb_typeof(p_output->'sections') <> 'array'
    or (p_output ? 'validationNotes' and (jsonb_typeof(p_output->'validationNotes') <> 'string' or length(p_output->>'validationNotes')>5000))
    or coalesce(p_output->>'validationNotes','') <> public.ux04b_trim(r.content->>'validationNotes')
    then return '{"status":400}'::jsonb; end if;
  if jsonb_array_length(p_output->'sections') <> 9 or jsonb_array_length(r.content->'sections') <> 9 then return '{"status":400}'::jsonb; end if;
  for s in select value from jsonb_array_elements(p_output->'sections') loop
    k := s->>'sectionKey';
    if k is null or not k = any(keys) or k = any(seen)
      or jsonb_typeof(s) <> 'object' or s - array['sectionKey','label','action','original','final','note'] <> '{}'::jsonb
      or not s ?& array['sectionKey','label','action','original','final']
      or s->>'action' is null or s->>'action' not in ('accepted','edited','rejected')
      or (s ? 'note' and (jsonb_typeof(s->'note') <> 'string' or length(s->>'note') > 2000))
      then return '{"status":400}'::jsonb; end if;
    seen := array_append(seen,k);
    select value into d from jsonb_array_elements(r.content->'sections') where value->>'sectionKey'=k;
    if d->>'action' is distinct from s->>'action' then return '{"status":409}'::jsonb; end if;
    original := case when k='datosClinicosEstructurados' then c.ai_output->'structuredData' else c.ai_output->'analysis'->k end;
    if original is null or s->'original' is distinct from original then return '{"status":400}'::jsonb; end if;
    if s->>'action'='accepted' and s->'final' is distinct from original then return '{"status":400}'::jsonb; end if;
    if s->>'action'='edited' then
      if jsonb_typeof(s->'final') <> 'string' or length(public.ux04b_trim(s->>'final')) not between 1 and 20000
        or (d->'editedText'->>'kind'='text' and s->>'final' <> public.ux04b_trim(d->'editedText'->>'value'))
        or (d->'editedText'->>'kind'='original' and s->>'final' is distinct from public.ux04b_trim(public.ux04b_original_text(k,c.ai_output)))
        or coalesce(s->>'note','') <> public.ux04b_trim(d->>'note') then return '{"status":400}'::jsonb; end if;
    end if;
    if s->>'action'='rejected' and (s->'final' <> 'null'::jsonb or length(public.ux04b_trim(coalesce(s->>'note',''))) not between 1 and 2000
      or s->>'note' <> public.ux04b_trim(d->>'note')) then return '{"status":400}'::jsonb; end if;
    if s->>'action'='accepted' then s:=s-'note'; end if;
    final_sections:=final_sections||jsonb_build_array(jsonb_set(s,'{label}',section_labels->k));
  end loop;
  p_output:=jsonb_set(p_output,'{sections}',final_sections);
  stamp := clock_timestamp();
  -- Verificar otra vez el borde luego de validar el payload.
  if stamp >= r.expires_at then return '{"status":409}'::jsonb; end if;
  delete from public.partial_reviews where consultation_id=p_id;
  update public.partial_review_cycles set state='validated',closed_at=stamp where consultation_id=p_id;
  update public.consultations set status='validated',
    doctor_validated_output=jsonb_set(p_output,'{validatedByDoctorAt}',to_jsonb(stamp)),
    validation_notes=nullif(p_output->>'validationNotes',''),validated_at=stamp,last_activity_at=stamp where id=p_id;
  select jsonb_object_agg(action,n) into counts from (
    select action,count(*) n from jsonb_to_recordset(p_output->'sections') as x(action text) group by action
  ) a;
  insert into public.audit_logs(consultation_id,actor_id,action,before,after) values
    (p_id,auth.uid(),'clinical_analysis_validated','{"status":"ai_generated"}',jsonb_build_object('status','validated','sections',counts,'validationVersion',p_output->>'validationVersion')),
    (p_id,auth.uid(),'partial_review_validated',null,jsonb_build_object('generation',cyc.generation,'version',cyc.version));
  insert into public.audit_logs(consultation_id,actor_id,action,before,after)
    select p_id,auth.uid(),'clinical_section_validated',jsonb_build_object('sectionKey',value->>'sectionKey','action','ai_generated'),
      jsonb_build_object('sectionKey',value->>'sectionKey','action',value->>'action') from jsonb_array_elements(p_output->'sections');
  return '{"status":200}'::jsonb;
end $$;

create table public.clinical_result_activation (id boolean primary key default true check(id), enabled boolean not null default false);
insert into public.clinical_result_activation values(true,false);
alter table public.clinical_result_activation enable row level security;
revoke all on public.clinical_result_activation from public, anon, authenticated, service_role;
create function public.clinical_result_available() returns boolean
language sql stable security definer set search_path = '' as $$
 select coalesce((select enabled from public.clinical_result_activation where id),false) and public.ux04b_available();
$$;
revoke all on function public.clinical_result_available() from public, anon, service_role;
grant execute on function public.clinical_result_available() to authenticated;

create table public.clinical_results (
 consultation_id uuid primary key references public.consultations(id) on delete cascade,
 doctor_id uuid not null references public.doctors(id), patient_id uuid references public.patients(id),
 consultation_at timestamptz not null, signed_at timestamptz not null,
 result jsonb not null check(public.clinical_result_valid(result,false))
);
alter table public.clinical_results enable row level security;
revoke all on public.clinical_results from public, anon, authenticated, service_role;
grant select on public.clinical_results to authenticated;
create policy clinical_results_owner on public.clinical_results for select to authenticated using (
 doctor_id=auth.uid() and exists(select 1 from public.doctors where id=auth.uid() and deactivated_at is null));
create index clinical_results_period on public.clinical_results(doctor_id,consultation_at,consultation_id);
create function public.clinical_result_project() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
 if old.status='validated' and (new.patient_id is distinct from old.patient_id or new.doctor_id is distinct from old.doctor_id or new.created_at is distinct from old.created_at or new.validated_at is distinct from old.validated_at or new.status is distinct from old.status or new.doctor_validated_output is distinct from old.doctor_validated_output or new.ai_output is distinct from old.ai_output)
 then raise exception 'Resultado firmado inmutable'; end if;
 if new.status='validated' and old.status<>'validated' and new.doctor_validated_output->>'validationVersion'='clinical-validation.v2' then
  if not public.clinical_result_available() then raise exception 'Resultado v2 no habilitado'; end if;
  if new.patient_id is not null and not exists(select 1 from public.patients p where p.id=new.patient_id and p.doctor_id=new.doctor_id) then raise exception 'Paciente no disponible'; end if;
  insert into public.clinical_results values(new.id,new.doctor_id,new.patient_id,new.created_at,new.validated_at,new.doctor_validated_output->'medicalResult');
 end if;
 return new;
end $$;
revoke all on function public.clinical_result_project() from public, anon, authenticated, service_role;
create trigger clinical_result_project after update on public.consultations for each row execute function public.clinical_result_project();

-- El resultado v2 se firma por transición transaccional; no admite INSERT directo.
create function public.clinical_result_insert_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
 if new.doctor_validated_output->>'validationVersion'='clinical-validation.v2' then
  raise exception 'La firma v2 requiere una revisión vigente';
 end if;
 return new;
end $$;
revoke all on function public.clinical_result_insert_guard() from public, anon, authenticated, service_role;
create trigger clinical_result_insert_guard before insert on public.consultations for each row execute function public.clinical_result_insert_guard();
