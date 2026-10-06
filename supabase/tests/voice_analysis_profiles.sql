-- Test the live trigger using isolated rows; all changes roll back.
\set ON_ERROR_STOP on
begin;
create function pg_temp.expect(ok boolean, message text) returns void language plpgsql as $$
begin if ok is distinct from true then raise exception 'FAIL: %',message; end if; end $$;
create temporary table profile_jobs(id integer primary key, kind text, model text, prompt_version text, state text);
-- Existing rows predate the rollout, including a completed result and a queued job.
insert into profile_jobs values
 (1,'analyze','gpt-5.4-mini','voice-consultation.v1','queued'),
 (2,'analyze','gpt-5.4-mini','voice-consultation.v1','completed');
create trigger profile_metadata before insert on profile_jobs for each row execute function public.voice_job_metadata();
insert into profile_jobs values (3,'analyze','caller-model','caller-version','queued'),(4,'transcribe','caller-model','caller-version','queued');
select pg_temp.expect((select model='gpt-6.1-sol' and prompt_version='voice-consultation.v2' from profile_jobs where id=3),'new analysis pins Sol/v2, overriding supplied metadata');
select pg_temp.expect((select model='gpt-4o-transcribe' and prompt_version='voice-consultation.v1' from profile_jobs where id=4),'transcription retains its original profile');
update profile_jobs set state='processing' where id=1;
update profile_jobs set state='queued' where id=1;
select pg_temp.expect((select count(*)=2 from profile_jobs where id in (1,2) and model='gpt-5.4-mini' and prompt_version='voice-consultation.v1'),'retry and history retain the original metadata');
select pg_temp.expect(not has_function_privilege('authenticated','public.voice_job_metadata()','execute'),'metadata function is not callable by clinicians');
select pg_temp.expect(not has_table_privilege('authenticated','public.voice_jobs','insert'),'clinicians cannot create arbitrary job profiles');
select pg_temp.expect(exists(select 1 from pg_trigger where tgrelid='public.voice_jobs'::regclass and tgname='voice_job_metadata' and tgfoid='public.voice_job_metadata()'::regprocedure),'production jobs use the tested trigger');
rollback;
