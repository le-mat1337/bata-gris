-- Permisos explícitos: instalación reproducible, sin depender de defaults de la CLI.
revoke all on public.doctors from anon, authenticated;
grant select on public.doctors to authenticated;
grant update(name,license_number) on public.doctors to authenticated;
grant select,insert,update on public.patients to authenticated;
grant select,insert,update,delete on public.consultations to authenticated;
grant select,insert on public.audit_logs,public.consultation_usage_events to authenticated;
grant select,insert,update on public.doctor_dashboard_preferences to authenticated;
grant select on public.admin_users to authenticated;
grant select,insert,update on public.doctor_invitations,public.password_reset_requests to authenticated;
grant select,insert on public.admin_audit_logs to authenticated;
grant all on public.doctors,public.patients,public.consultations,public.audit_logs,public.consultation_usage_events,public.admin_users,public.doctor_invitations,public.password_reset_requests,public.admin_audit_logs to service_role;

create function public.clinical_active() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.doctors where id=auth.uid() and deactivated_at is null);
$$;
revoke all on function public.clinical_active() from public,anon,service_role;
grant execute on function public.clinical_active() to authenticated;
create policy clinical_active_patients on public.patients as restrictive for all to authenticated using(public.clinical_active()) with check(public.clinical_active());
create policy clinical_active_consultations on public.consultations as restrictive for all to authenticated using(public.clinical_active()) with check(public.clinical_active() and (patient_id is null or exists(select 1 from public.patients p where p.id=patient_id and p.doctor_id=auth.uid())));

create table public.clinical_contexts(
 id uuid primary key, consultation_id uuid not null references public.consultations(id), doctor_id uuid not null references public.doctors(id), patient_id uuid references public.patients(id),
 created_at timestamptz not null default clock_timestamp(), original_summary text not null, prepared_summary text not null, sources jsonb not null,
 request jsonb not null
);
alter table public.consultations add column analysis_context_id uuid references public.clinical_contexts(id);
alter table public.clinical_contexts enable row level security;
revoke all on public.clinical_contexts from public,anon,authenticated,service_role;
grant select on public.clinical_contexts to authenticated;
create policy own_context on public.clinical_contexts for select to authenticated using(doctor_id=auth.uid() and public.clinical_active());
create index clinical_context_consultation on public.clinical_contexts(consultation_id,created_at desc);

-- Representación clínica sin datos administrativos, idéntica en previa y snapshot.
create function public.clinical_source_text(c public.consultations) returns text language plpgsql stable set search_path='' as $$
declare r jsonb:=c.doctor_validated_output->'medicalResult'; k text; f jsonb; lines text[]:='{}'; d jsonb;
begin
 if c.doctor_validated_output->>'validationVersion' is distinct from 'clinical-validation.v2' or not public.clinical_result_valid(r,false) then
  return coalesce(c.clinical_summary,'Sin resumen clínico interpretable.');
 end if;
 foreach k in array array['motivo','antecedentes','hallazgos','indicaciones','pautasAlarma','seguimiento'] loop
  f:=r->k; lines:=array_append(lines,k||': '||case f->>'estado' when 'informado' then f->>'valor' when 'negado_explicitamente' then 'Negado explícitamente' else 'No informado' end);
 end loop;
 lines:=array_append(lines,'Triage final: '||coalesce(r->'triage'->>'nivel','Sin clasificación')||'. '||(r->'triage'->>'fundamento'));
 for d in select value from jsonb_array_elements(r->'diagnosticos') loop lines:=array_append(lines,'Diagnóstico médico ('||(d->>'estado')||'): '||(d->>'descripcion')); end loop;
 for d in select value from jsonb_array_elements(r->'observaciones') loop lines:=array_append(lines,'Observación ('||(d->>'evolucion')||'): '||(d->>'texto')); end loop;
 return array_to_string(lines,E'\n\n');
end $$;
revoke all on function public.clinical_source_text(public.consultations) from public,anon,authenticated,service_role;
create function public.clinical_source(c public.consultations) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('consultationId',c.id,'signedAt',c.validated_at,'date',c.created_at,
 'kind',case when c.doctor_validated_output->>'validationVersion'='clinical-validation.v2' and public.clinical_result_valid(c.doctor_validated_output->'medicalResult',false) then 'structured' else 'uncertain' end,
 'text',public.clinical_source_text(c),'observations',coalesce((select jsonb_agg(jsonb_build_object('id',v->>'id','texto',v->>'texto')) from jsonb_array_elements(case when c.doctor_validated_output->>'validationVersion'='clinical-validation.v2' and public.clinical_result_valid(c.doctor_validated_output->'medicalResult',false) then c.doctor_validated_output->'medicalResult'->'observaciones' else '[]'::jsonb end) v),'[]'));
$$;
revoke all on function public.clinical_source(public.consultations) from public,anon,authenticated,service_role;

create function public.clinical_history(p_id uuid,p_page int default 0) returns jsonb language plpgsql security definer set search_path='' as $$
declare c public.consultations%rowtype; items jsonb;
begin
 if not public.clinical_active() then return '{"status":403}'; end if;
 select * into c from public.consultations where id=p_id and doctor_id=auth.uid();
 if not found then return '{"status":404}'; end if;
 if p_page<0 or p_page>100000 then return '{"status":400}'; end if;
 select coalesce(jsonb_agg(public.clinical_source(h) order by h.created_at desc,h.id desc),'[]') into items from
 (select x.* from public.consultations x where x.doctor_id=auth.uid() and x.patient_id=c.patient_id and x.id<>c.id and x.status='validated' and x.validated_at is not null order by x.created_at desc,x.id desc limit 20 offset p_page*20) h;
 return jsonb_build_object('status',200,'items',items,'page',p_page,'context',(select to_jsonb(s)-'request' from public.clinical_contexts s where s.id=c.analysis_context_id));
end $$;
revoke all on function public.clinical_history(uuid,int) from public,anon,service_role;
grant execute on function public.clinical_history(uuid,int) to authenticated;

create function public.clinical_context_save(p_id uuid,p_request jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare c public.consultations%rowtype; h public.consultations%rowtype; existing public.clinical_contexts%rowtype; ref jsonb; source jsonb; sources jsonb:='[]'; redaction text; prepared text; seen uuid[]:='{}'; sid uuid;
begin
 if not public.clinical_active() then return '{"status":403}'; end if;
 select * into c from public.consultations where id=p_id and doctor_id=auth.uid() for update;
 if not found then return '{"status":404}'; end if;
 if not public.clinical_result_available() then return '{"status":503}'; end if;
 if not public.clinical_context_request_valid(p_request) then return '{"status":400}'; end if;
 sid:=(p_request->>'operationId')::uuid;
 select * into existing from public.clinical_contexts where id=sid;
 if found then
  if existing.consultation_id<>p_id or existing.doctor_id<>auth.uid() or existing.request<>p_request then return '{"status":409}'; end if;
  return jsonb_build_object('status',200,'context',to_jsonb(existing)-'request');
 end if;
 if c.status<>'summarized' or c.summary_confirmed_at is distinct from (p_request->>'expectedSummaryAt')::timestamptz or c.analysis_context_id is distinct from (p_request->>'expectedContextId')::uuid then return '{"status":409}'; end if;
 for ref in select value from jsonb_array_elements(p_request->'references') loop
  if c.patient_id is null or (ref->>'consultationId')::uuid=any(seen) then return '{"status":400}'; end if;
  select * into h from public.consultations where id=(ref->>'consultationId')::uuid and id<>p_id and doctor_id=auth.uid() and patient_id=c.patient_id and status='validated' and validated_at=(ref->>'signedAt')::timestamptz;
  if not found then return '{"status":409}'; end if;
  seen:=array_append(seen,h.id); source:=public.clinical_source(h); prepared:=source->>'text';
  for redaction in select jsonb_array_elements_text(ref->'redactions') loop
   if position(redaction in prepared)=0 then return '{"status":400}'; end if;
   prepared:=replace(prepared,redaction,'[dato omitido]');
  end loop;
  sources:=sources||jsonb_build_array(source||jsonb_build_object('preparedText',prepared,'redactions',ref->'redactions'));
 end loop;
 insert into public.clinical_contexts(id,consultation_id,doctor_id,patient_id,original_summary,prepared_summary,sources,request)
 values(sid,p_id,auth.uid(),c.patient_id,c.clinical_summary,p_request->>'preparedSummary',sources,p_request) returning * into existing;
 update public.consultations set analysis_context_id=sid where id=p_id;
 return jsonb_build_object('status',200,'context',to_jsonb(existing)-'request');
exception when invalid_text_representation or datetime_field_overflow then return '{"status":400}';
end $$;
revoke all on function public.clinical_context_save(uuid,jsonb) from public,anon,service_role;
grant execute on function public.clinical_context_save(uuid,jsonb) to authenticated;

create function public.clinical_context_guard() returns trigger language plpgsql security definer set search_path='' as $$
declare s public.clinical_contexts%rowtype;
begin
 if old.status in ('ai_generated','validated') and (new.ai_output is distinct from old.ai_output or new.structured_data is distinct from old.structured_data or new.prompt_version is distinct from old.prompt_version or new.model_used is distinct from old.model_used or new.ai_generated_at is distinct from old.ai_generated_at or new.clinical_summary is distinct from old.clinical_summary or new.summary_confirmed_at is distinct from old.summary_confirmed_at or new.created_at is distinct from old.created_at or new.analysis_context_id is distinct from old.analysis_context_id or new.patient_id is distinct from old.patient_id) then raise exception 'Análisis inmutable'; end if;
 if new.analysis_context_id is not null then
  select * into s from public.clinical_contexts where id=new.analysis_context_id;
  if s.consultation_id is distinct from new.id or s.doctor_id is distinct from new.doctor_id or s.patient_id is distinct from new.patient_id then raise exception 'Contexto no disponible'; end if;
 end if;
 if old.status='summarized' and new.status='ai_generated' and new.ai_output->'metadata'->>'promptVersion'='clinical-analysis.v3' then
  if s.id is null or s.original_summary is distinct from old.clinical_summary or new.ai_output->'longitudinalContext' is distinct from public.clinical_analysis_context(s) then raise exception 'Contexto obsoleto'; end if;
 end if;
 return new;
end $$;
revoke all on function public.clinical_context_guard() from public,anon,authenticated,service_role;
create trigger clinical_context_guard before update on public.consultations for each row execute function public.clinical_context_guard();
create function public.clinical_analysis_context(s public.clinical_contexts) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('snapshotId',s.id,'antecedentesConfirmados',coalesce((select jsonb_agg(jsonb_build_object('consulta',v->>'consultationId','fecha',v->>'date','texto',v->>'preparedText')) from jsonb_array_elements(s.sources) v where v->>'kind'='structured'),'[]'),
 'historicosInciertos',coalesce((select jsonb_agg(jsonb_build_object('consulta',v->>'consultationId','fecha',v->>'date','texto',v->>'preparedText')) from jsonb_array_elements(s.sources) v where v->>'kind'='uncertain'),'[]'));
$$;
revoke all on function public.clinical_analysis_context(public.clinical_contexts) from public,anon,authenticated,service_role;
