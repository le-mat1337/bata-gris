-- Fresh server attestations. Authenticated clients cannot issue their own attestations.
create table public.clinical_term_attestations(doctor_id uuid references public.doctors(id),code jsonb not null,verified_at timestamptz not null,primary key(doctor_id,code));
alter table public.clinical_term_attestations enable row level security;
revoke all on public.clinical_term_attestations from public,anon,authenticated,service_role;
create function public.clinical_term_attest(p_code jsonb,p_secret text) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not public.clinical_active() or length(p_secret)<32 or not exists(select 1 from public.clinical_runtime where verification_secret_hash=encode(extensions.digest(p_secret,'sha256'),'hex')) then return false; end if;
 if p_code->>'sistema'<>'CIE-11-MMS' or p_code->>'version'<>'2026-01' or p_code->>'estado'<>'verificado' then return false; end if;
 insert into public.clinical_term_attestations values(auth.uid(),p_code,clock_timestamp()) on conflict(doctor_id,code) do update set verified_at=excluded.verified_at;
 return true;
end $$;
revoke all on function public.clinical_term_attest(jsonb,text) from public,anon,service_role;
grant execute on function public.clinical_term_attest(jsonb,text) to authenticated;
create function public.clinical_result_references_valid(c public.consultations,r jsonb) returns boolean language plpgsql stable security definer set search_path='' as $$
declare o jsonb; h public.consultations%rowtype; s public.clinical_contexts%rowtype;
begin
 if (select count(distinct x->>'id') from jsonb_array_elements(r->'diagnosticos') x)<>jsonb_array_length(r->'diagnosticos') or (select count(distinct x->>'id') from jsonb_array_elements(r->'observaciones') x)<>jsonb_array_length(r->'observaciones') then return false; end if;
 for o in select value->'codificacion' from jsonb_array_elements(r->'diagnosticos') where value->'codificacion'->>'estado'='verificado' loop
  if not exists(select 1 from public.clinical_term_attestations where doctor_id=c.doctor_id and code=o and verified_at>clock_timestamp()-interval '5 minutes') then return false; end if;
 end loop;
 select * into s from public.clinical_contexts where id=c.analysis_context_id and doctor_id=c.doctor_id and consultation_id=c.id;
 for o in select value from jsonb_array_elements(r->'observaciones') loop
  if o->>'evolucion'='nuevo' then
   if o->>'referenciaConsulta' is not null or o->>'referenciaObservacion' is not null then return false; end if;
  else
   if c.patient_id is null or s.id is null or o->>'referenciaConsulta' is null or o->>'referenciaObservacion' is null then return false; end if;
   select * into h from public.consultations where id=(o->>'referenciaConsulta')::uuid and id<>c.id and patient_id=c.patient_id and doctor_id=c.doctor_id and status='validated';
   if not found or not exists(select 1 from jsonb_array_elements(s.sources) x where x->>'consultationId'=h.id::text and (x->>'signedAt')::timestamptz=h.validated_at) then return false; end if;
   if not exists(select 1 from jsonb_array_elements(h.doctor_validated_output->'medicalResult'->'observaciones') x where x->>'id'=o->>'referenciaObservacion') then return false; end if;
  end if;
 end loop;
 return true;
exception when others then return false;
end $$;
revoke all on function public.clinical_result_references_valid(public.consultations,jsonb) from public,anon,authenticated,service_role;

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
    if not public.clinical_result_references_valid(c,p_output->'medicalResult') then return '{"status":400}'::jsonb; end if;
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
