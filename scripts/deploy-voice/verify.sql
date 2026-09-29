do $$ declare s deployment_private.voice_rollout%rowtype; t text; rows jsonb; original jsonb; actual jsonb; k text;
begin
 select * into strict s from deployment_private.voice_rollout;
 if s.seed_at is null then raise exception 'Seed not completed'; end if;
 foreach t in array array['doctors','admin_users','doctor_invitations','password_reset_requests','admin_audit_logs','doctor_dashboard_preferences','clinical_population_preferences'] loop
  execute format('select coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text),''[]'') from public.%I t',t) into rows;
  if rows is distinct from s.checkpoint->t then raise exception 'Preserved table changed: %',t; end if;
 end loop;
 select jsonb_agg(jsonb_build_object('id',id,'email',email,'passwordHash',md5(encrypted_password),'bannedUntil',banned_until) order by id) into rows from auth.users;
 if rows is distinct from s.checkpoint->'auth' then raise exception 'Accounts changed'; end if;
 for original in select value from jsonb_array_elements(s.checkpoint->'patients') loop
  select to_jsonb(p) into actual from public.patients p where id=(original->>'id')::uuid;
  if (original->>'doctor_id')::uuid<>s.demo_id then
   if original is distinct from actual then raise exception 'Other doctor patient changed'; end if;
  elsif actual is not null then
   for k in select jsonb_object_keys(original) loop
    if k in ('admin_version','birth_date_unknown') then continue; end if;
    if original->k not in ('null'::jsonb,'""'::jsonb) and original->k is distinct from actual->k then raise exception 'Existing patient field changed: %',k; end if;
   end loop;
  end if;
 end loop;
 if (select count(*) from public.doctors)<>8 or (select count(*) from public.patients)<>18 or
 (select count(*) from public.patients where doctor_id=s.demo_id)<>12 or
 (select count(*) from public.consultations)<>30 or
 (select count(*) from public.consultations where doctor_id=s.demo_id and status='validated' and workflow_version='voice.v1')<>27 or
 (select count(*) from public.consultations where doctor_id=s.demo_id and status='draft')<>3 then raise exception 'Final inventory mismatch'; end if;
 if exists(select 1 from public.voice_sessions where not public.voice_valid('document',document)) then raise exception 'Invalid document'; end if;
 if exists(select 1 from public.consultations c join public.voice_sessions v on v.consultation_id=c.id where c.status='validated' and (v.final is null or v.final is distinct from c.doctor_validated_output or not exists(select 1 from public.voice_revisions r where r.consultation_id=c.id and r.snapshot=v.final))) then raise exception 'Snapshot projection mismatch'; end if;
 if exists(select 1 from public.voice_jobs where state in ('queued','processing')) then raise exception 'Unfinished provider work'; end if;
 if exists(select 1 from public.voice_segments where transcript is not null) then raise exception 'Unpurged transcript'; end if;
end $$;
select jsonb_build_object('preservation','passed','doctors',(select count(*) from public.doctors),'patients',(select count(*) from public.patients),'consultations',(select count(*) from public.consultations),'validated',(select count(*) from public.consultations where status='validated'),'drafts',(select count(*) from public.consultations where status='draft'),'revisions',(select count(*) from public.voice_revisions)) as verified;
