-- Expiration and failed leases use the same session -> job lock order as medical edits.
create function public.voice_maintenance() returns void language plpgsql security definer set search_path='' as $$
declare s public.voice_sessions%rowtype;
begin
 for s in select * from public.voice_sessions v where
  (v.capture_expires_at<=now() and exists(select 1 from public.voice_segments g where g.consultation_id=v.consultation_id and g.state<>'expired'))
  or exists(select 1 from public.voice_jobs j where j.consultation_id=v.consultation_id and (j.state='processing' and j.lease_until<now() and j.attempts>=3 or j.state in ('failed','cancelled') and v.ai_state in ('queued','processing')))
  for update skip locked loop
  if s.capture_expires_at<=now() then
   update public.voice_segments set transcript=null,state='expired' where consultation_id=s.consultation_id;
   update public.voice_jobs set input=null,state=case when state in ('queued','processing') then 'cancelled' else state end where consultation_id=s.consultation_id and capture_id is not null;
  end if;
  update public.voice_jobs set state='failed',lease=null where consultation_id=s.consultation_id and state='processing' and lease_until<now() and attempts>=3;
  update public.voice_segments seg set state='failed' where consultation_id=s.consultation_id and state='queued' and exists(select 1 from public.voice_jobs j where j.consultation_id=seg.consultation_id and j.segment_index=seg.index and j.kind='transcribe' and j.state='failed');
  update public.voice_sessions set ai_state='failed',error_code='processing_failed' where consultation_id=s.consultation_id and ai_state in ('queued','processing') and exists(select 1 from public.voice_jobs j where j.consultation_id=s.consultation_id and j.generation=s.generation and j.kind='analyze' and j.state in ('failed','cancelled'));
 end loop;
end $$;
revoke all on function public.voice_maintenance() from public,anon,authenticated,service_role;
do $$ declare definition text; begin
 select pg_get_functiondef('public.voice_claim()'::regprocedure) into definition;
 definition:=regexp_replace(definition,'begin\n.*? select j0\.\* into j','begin'||E'\n perform public.voice_maintenance();\n select j0.* into j','s');
 execute definition;
end $$;

-- No clinician can keep writing through a retired RPC.
do $$ declare f record; begin
 for f in select p.oid::regprocedure signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname like 'clinical_%' and p.proname<>'clinical_active' loop
  execute format('revoke execute on function %s from public,anon,authenticated,service_role',f.signature);
 end loop;
end $$;
alter table public.voice_jobs add column model text not null default '';
alter table public.voice_jobs add column prompt_version text not null default 'voice-consultation.v1';
create function public.voice_job_metadata() returns trigger language plpgsql set search_path='' as $$
begin new.model:=case when new.kind='transcribe' then 'gpt-4o-transcribe' else 'gpt-5.4-mini' end; return new; end $$;
create trigger voice_job_metadata before insert on public.voice_jobs for each row execute function public.voice_job_metadata();
revoke all on function public.voice_job_metadata() from public,anon,authenticated,service_role;
