-- Explicit operator operation, never an automatic schema migration.
begin;
set local lock_timeout='15s';
lock table public.patients,public.doctors,public.consultations in access exclusive mode;
do $$ declare demo uuid; snapshot jsonb; t text; rows jsonb; keep uuid[]:=array[
 '7965ab97-5b76-4045-87db-1db1cb400526','bb0e4575-83b7-4b6c-8c71-4d028016459e',
 '7fc83713-21d4-433b-9c98-b1c695ebb697','79c373fa-dd66-4bb5-a6fd-d5da66f75e22',
 '34a0c0dc-de18-458a-a12b-42eb4c17195f']::uuid[];
begin
 select id into strict demo from public.doctors where email='prueba@batagris.com' and deactivated_at is null;
 if (select reset_at is not null or not maintenance from deployment_private.voice_rollout) then raise exception 'Reset already run or maintenance disabled'; end if;
 if (select count(*) from public.doctors)<>8 or (select count(*) from public.patients)<>28 or
    (select count(*) from public.consultations)<>36 or (select count(*) from public.patients where doctor_id=demo)<>22 or
    (select count(*) from public.patients where doctor_id=demo and id=any(keep))<>5 then raise exception 'Inventory changed; stop and review'; end if;
 snapshot:=jsonb_build_object('capturedAt',now(),'patients',(select jsonb_agg(to_jsonb(p) order by id) from public.patients p),
  'auth',(select jsonb_agg(jsonb_build_object('id',id,'email',email,'passwordHash',md5(encrypted_password),'bannedUntil',banned_until) order by id) from auth.users));
 foreach t in array array['doctors','admin_users','doctor_invitations','password_reset_requests','admin_audit_logs','doctor_dashboard_preferences','clinical_population_preferences'] loop
  execute format('select coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text),''[]'') from public.%I t',t) into rows;
  snapshot:=snapshot||jsonb_build_object(t,rows);
 end loop;
 update deployment_private.voice_rollout set checkpoint=snapshot,demo_id=demo;
 -- RESTRICT is intentional: an unexpected dependency aborts the transaction.
 truncate public.consultations,public.audit_logs,public.consultation_usage_events,
  public.partial_reviews,public.partial_review_cycles,public.clinical_results,public.clinical_contexts,
  public.clinical_episodes,public.clinical_episode_links,public.clinical_closures,public.clinical_appointments,
  public.clinical_caregivers,public.clinical_tasks,public.clinical_outbox,public.clinical_delivery_events,
  public.clinical_operations,public.clinical_term_attestations,public.consultation_analysis_attempts,
  public.consultation_records,public.record_revisions,public.record_operations,public.record_starts;
 delete from public.patient_registration_attempts where patient_id in (select id from public.patients where doctor_id=demo and not(id=any(keep)));
 delete from public.patients where doctor_id=demo and not(id=any(keep));
 if (select count(*) from public.patients)<>11 then raise exception 'Wrong retained patient count'; end if;
 if exists(select 1 from jsonb_array_elements(snapshot->'patients') p where (p->>'doctor_id')::uuid<>demo and not exists(select 1 from public.patients actual where to_jsonb(actual)=p)) then raise exception 'Other patients changed'; end if;
 update deployment_private.voice_rollout set reset_at=now();
end $$;
commit;
