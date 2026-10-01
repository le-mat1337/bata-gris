-- Run through MCP after enabling maintenance. Contains fingerprints, never clinical text.
do $$ begin
 if not (select maintenance from deployment_private.voice_rollout) then raise exception 'Maintenance required'; end if;
 if exists(select 1 from public.voice_jobs where state in ('queued','processing')) then raise exception 'Wait for voice jobs'; end if;
 if (select checkpoint is not null from deployment_private.hospital_rollout) then raise exception 'Checkpoint already exists'; end if;
 update deployment_private.hospital_rollout set started_at=now(),checkpoint=jsonb_build_object(
  'doctors',(select jsonb_object_agg(id,md5((to_jsonb(d)-'organization_id'-'updated_at')::text)) from public.doctors d),
  'patients',(select jsonb_object_agg(id,md5((to_jsonb(p)-'hospital_id'-'updated_at')::text)) from public.patients p),
  'consultations',(select jsonb_object_agg(id,md5((to_jsonb(c)-'hospital_id'-'updated_at')::text)) from public.consultations c),
  'credentials',(select jsonb_object_agg(id,md5(coalesce(encrypted_password,''))) from auth.users),
  'counts',jsonb_build_object('doctors',(select count(*) from public.doctors),'patients',(select count(*) from public.patients),'consultations',(select count(*) from public.consultations))
 );
end $$;
