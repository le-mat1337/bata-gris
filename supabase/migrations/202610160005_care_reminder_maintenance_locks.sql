-- CU-06: maintenance/generation skip devices held by an in-flight authorization or finish.
-- Never wait for a device after locking jobs; subsequent cycles reconcile skipped rows.
begin;
create or replace function public.care_reminder_materialize(n timestamptz) returns int language plpgsql security definer set search_path='' as $$
declare p public.care_reminder_preferences; s public.care_schedules; d public.care_reminder_devices; o record; lo date; floor_at timestamptz; count_rows int:=0;
begin
 for p in select pr.* from public.care_reminder_preferences pr where pr.enabled and (pr.generated_at is null or pr.generated_at<n-interval '30 seconds')
  order by pr.generated_at nulls first,pr.id limit 50 for update skip locked loop
  update public.care_reminder_preferences set generated_at=n where id=p.id;
  if not public.care_assist_member(p.actor_id,p.circle_id,p.membership_id) then continue; end if;
  if not exists(select 1 from public.care_reminder_accounts where actor_id=p.actor_id and enabled) or
   not exists(select 1 from public.care_reminder_patients where actor_id=p.actor_id and circle_id=p.circle_id and membership_id=p.membership_id and enabled) then continue; end if;
  select * into s from public.care_schedules where id=p.schedule_id;
  if not public.care_reminder_times_valid(s,p.times) or exists(select 1 from public.care_schedule_closures where schedule_id=s.id and at<=n) then continue; end if;
  lo:=(n at time zone (s.config->>'zone'))::date;
  for d in select * from public.care_reminder_devices where id=any(p.devices) and actor_id=p.actor_id and enabled for share skip locked loop
   floor_at:=greatest(p.since,d.since,(select since from public.care_reminder_accounts where actor_id=p.actor_id),(select since from public.care_reminder_patients where actor_id=p.actor_id and circle_id=p.circle_id));
   for o in select * from public.care_reminder_occasions(s,p.times,lo-1,lo+6) loop
    if o.due_at is null or o.anomaly or o.due_at<floor_at or o.due_at+interval '15 minutes'<=n or (o.occasion->>'cancelled')::boolean or o.occasion->'history'->0->>'outcome' is not null then continue; end if;
    insert into public.care_reminder_jobs(preference_id,preference_version,actor_id,circle_id,membership_id,instruction_id,source_version,schedule_id,occasion_key,day,device_id,due_at,expires_at,state,next_attempt)
    values(p.id,p.version,p.actor_id,p.circle_id,p.membership_id,s.instruction_id,s.source_version,s.id,o.occasion->>'key',(o.occasion->>'date')::date,d.id,o.due_at,o.due_at+interval '15 minutes','scheduled',o.due_at)
    on conflict(schedule_id,occasion_key,actor_id,device_id) do update set preference_id=excluded.preference_id,preference_version=excluded.preference_version,
     membership_id=excluded.membership_id,due_at=excluded.due_at,expires_at=excluded.expires_at,next_attempt=excluded.due_at,state='scheduled',reason=null,updated_at=n
    where care_reminder_jobs.attempts=0 and care_reminder_jobs.authorized_at is null and excluded.due_at>n and
     (care_reminder_jobs.state in ('scheduled','temporary_failure') or (care_reminder_jobs.state='cancelled' and care_reminder_jobs.reason in ('preference_changed','result_recorded','account_paused','patient_paused','selection_disabled','device_removed','before_activation','access_revoked')))
     and (care_reminder_jobs.membership_id=excluded.membership_id or care_reminder_jobs.preference_id<>excluded.preference_id);
    count_rows:=count_rows+1;
   end loop;
  end loop;
 end loop;
 return count_rows;
end $$;

create or replace function public.care_reminder_maintenance(n timestamptz) returns void language plpgsql security definer set search_path='' as $$
declare j public.care_reminder_jobs; why text;
begin
 for j in select * from public.care_reminder_jobs where state in ('scheduled','processing','temporary_failure') order by updated_at limit 2000 for update skip locked loop
  why:=public.care_reminder_reason(j,n);
  if why is not null then
   update public.care_reminder_jobs set state=case when authorized_at is not null and state='processing' then 'uncertain' when why='expired' then 'expired' else 'cancelled' end,reason=why,updated_at=n where id=j.id;
  elsif j.state='processing' and j.lease_until<=n then
   update public.care_reminder_jobs set state=case when authorized_at is null then 'scheduled' else 'uncertain' end,
    reason=case when authorized_at is null then null else 'lease_lost' end,next_attempt=n,updated_at=n where id=j.id;
  else
   update public.care_reminder_jobs set updated_at=n where id=j.id;
  end if;
 end loop;
 update public.care_reminder_devices set enabled=false,endpoint=null,p256dh=null,auth_key=null,version=version+1,updated_at=n where id in(select id from public.care_reminder_devices where enabled and expires_at<=n for update skip locked);
 -- Secrets disappear at deactivation; only bounded technical metadata remains.
 update public.care_reminder_devices set name='Dispositivo desvinculado' where id in(select id from public.care_reminder_devices where not enabled and updated_at<n-interval '30 days' and name<>'Dispositivo desvinculado' for update skip locked);
 delete from public.care_reminder_jobs where id in (select id from public.care_reminder_jobs where expires_at<n-interval '90 days' and state not in ('scheduled','processing','temporary_failure') limit 1000);
 delete from public.care_reminder_revisions where (preference_id,version) in (select preference_id,version from public.care_reminder_revisions where at<n-interval '90 days' limit 1000);
 delete from public.care_reminder_operations where (actor_id,operation_id) in (select actor_id,operation_id from public.care_reminder_operations where at<n-interval '90 days' limit 1000);
 delete from public.care_reminder_devices where id in(select d.id from public.care_reminder_devices d where not enabled and updated_at<n-interval '90 days' and not exists(select 1 from public.care_reminder_jobs where device_id=d.id) for update skip locked);
end $$;
commit;
