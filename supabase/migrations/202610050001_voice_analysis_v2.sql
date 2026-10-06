-- Deploy the worker with both profiles BEFORE applying this migration.
-- Only new jobs change profile. Existing jobs and confirmed revisions stay intact.
create or replace function public.voice_job_metadata() returns trigger
language plpgsql set search_path='' as $$
begin
 if new.kind='transcribe' then
  new.model:='gpt-4o-transcribe';
  new.prompt_version:='voice-consultation.v1';
 else
  new.model:='gpt-6.1-sol';
  new.prompt_version:='voice-consultation.v2';
 end if;
 return new;
end $$;
revoke all on function public.voice_job_metadata() from public,anon,authenticated,service_role;
