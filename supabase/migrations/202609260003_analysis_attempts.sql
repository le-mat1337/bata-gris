-- Technical coordination only: no audio, transcription, summary or provider output retained here.
create table public.consultation_analysis_attempts (
 consultation_id uuid primary key references public.consultations(id) on delete cascade,
 doctor_id uuid not null references public.doctors(id), token uuid not null,
 state text not null check(state in ('processing','failed')), started_at timestamptz not null default clock_timestamp()
);
alter table public.consultation_analysis_attempts enable row level security;
revoke all on public.consultation_analysis_attempts from public,anon,authenticated,service_role;
grant select on public.consultation_analysis_attempts to authenticated;
create policy own_analysis_attempt on public.consultation_analysis_attempts for select to authenticated using(doctor_id=auth.uid() and public.clinical_active());
create function public.consultation_analysis_claim(p_id uuid,p_summary_at timestamptz,p_context uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare c public.consultations%rowtype; attempt public.consultation_analysis_attempts%rowtype; token uuid:=gen_random_uuid();
begin
 if not public.clinical_active() then return '{"status":403}'; end if;
 select * into c from public.consultations where id=p_id and doctor_id=auth.uid() for update;
 if not found then return '{"status":404}'; end if;
 if c.status<>'summarized' or c.summary_confirmed_at is distinct from p_summary_at or c.analysis_context_id is distinct from p_context then return '{"status":409}'; end if;
 select * into attempt from public.consultation_analysis_attempts where consultation_id=p_id;
 if found and attempt.state='processing' then return '{"status":409,"code":"ANALYSIS_IN_PROGRESS"}'; end if;
 insert into public.consultation_analysis_attempts(consultation_id,doctor_id,token,state) values(p_id,auth.uid(),token,'processing') on conflict(consultation_id) do update set token=excluded.token,state='processing',started_at=clock_timestamp();
 return jsonb_build_object('status',200,'token',token);
end $$;
create function public.consultation_analysis_failed(p_id uuid,p_token uuid) returns void language sql security definer set search_path='' as $$
 update public.consultation_analysis_attempts set state='failed' where consultation_id=p_id and doctor_id=auth.uid() and token=p_token and public.clinical_active();
$$;
revoke all on function public.consultation_analysis_claim(uuid,timestamptz,uuid),public.consultation_analysis_failed(uuid,uuid) from public,anon,service_role;
grant execute on function public.consultation_analysis_claim(uuid,timestamptz,uuid),public.consultation_analysis_failed(uuid,uuid) to authenticated;
create function public.consultation_generation_guard() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.status='summarized' and new.status='summarized' and
 (new.summary_confirmed_at is distinct from old.summary_confirmed_at or new.analysis_context_id is distinct from old.analysis_context_id) and
 exists(select 1 from public.consultation_analysis_attempts where consultation_id=old.id and state='processing') then raise exception 'Analisis en proceso'; end if;
 return new;
end $$;
revoke all on function public.consultation_generation_guard() from public,anon,authenticated,service_role;
create trigger consultation_generation_guard before update on public.consultations for each row execute function public.consultation_generation_guard();
