create function public.voice_delete(p_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if not public.clinical_active() then return '{"status":403}'; end if;
 perform 1 from public.consultations where id=p_id and doctor_id=auth.uid() and status='draft' for update;
 if not found then return '{"status":404}'; end if;
 if exists(select 1 from public.voice_revisions where consultation_id=p_id) then return '{"status":409,"code":"confirmed_history"}'; end if;
 delete from public.consultations where id=p_id;
 perform public.voice_kick();
 return '{"status":200}';
end $$;
revoke all on function public.voice_delete(uuid) from public,anon,service_role;
grant execute on function public.voice_delete(uuid) to authenticated;

-- Metrics consume the new document directly. No legacy result reader or four-level mapping.
create or replace function public.metrics_cohort(p_start date,p_end date)
returns table(id uuid,patient_id uuid,created_at timestamptz,result jsonb,follow_up_required boolean,follow_up_date date,decision text,specialty text,birth_date date,coverage text,gender text)
language sql stable security invoker set search_path='' as $$
 select c.id,c.patient_id,c.created_at,
 jsonb_build_object('diagnosticos',coalesce((select jsonb_agg(jsonb_build_object('descripcion',d->>'name','estado',d->>'status','codificacion',null)) from jsonb_array_elements(s.final->'document'->'diagnoses') d),'[]'),
 'triage',jsonb_build_object('nivel',s.final->'document'->'triage'->'level','origen',case when s.final->'document'->'triage'->'level'='null'::jsonb then 'sin_clasificacion' else 'orientativo' end)),
 c.follow_up_required,c.follow_up_date,c.interconsultation_decision::text,c.interconsultation_specialty,
 p.birth_date,case when p.coverage_status='without_coverage' then 'Sin cobertura' when p.coverage_status='with_coverage' or nullif(btrim(p.coverage),'') is not null then 'Con cobertura' else 'No informada' end,p.gender::text
 from public.consultations c join public.voice_sessions s on s.consultation_id=c.id
 join public.patients p on p.id=c.patient_id and p.doctor_id=auth.uid()
 where c.doctor_id=auth.uid() and c.status='validated' and public.clinical_active()
 and (p_start is null or c.created_at>=p_start::timestamp at time zone 'America/Argentina/Tucuman')
 and (p_end is null or c.created_at<p_end::timestamp at time zone 'America/Argentina/Tucuman');
$$;
