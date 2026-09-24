create function public.clinical_timeline(p_patient uuid,p_page int default 0) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if not public.clinical_active() then return '{"status":403}'; end if;
 if not exists(select 1 from public.patients where id=p_patient and doctor_id=auth.uid()) then return '{"status":404}'; end if;
 if p_page<0 or p_page>100000 then return '{"status":400}'; end if;
 return jsonb_build_object('status',200,'items',coalesce((select jsonb_agg(public.clinical_source(c)||jsonb_build_object('evolution',case when c.doctor_validated_output->>'validationVersion'='clinical-validation.v2' and public.clinical_result_valid(c.doctor_validated_output->'medicalResult',false) then c.doctor_validated_output->'medicalResult'->'observaciones' else '[]'::jsonb end) order by c.created_at desc,c.id desc) from (select * from public.consultations where doctor_id=auth.uid() and patient_id=p_patient and status='validated' and validated_at is not null order by created_at desc,id desc limit 20 offset p_page*20)c),'[]'));
end $$;
revoke all on function public.clinical_timeline(uuid,int) from public,anon,service_role;
grant execute on function public.clinical_timeline(uuid,int) to authenticated;
create table public.clinical_population_preferences(doctor_id uuid primary key references public.doctors(id),enabled jsonb not null check(jsonb_typeof(enabled)='array' and jsonb_array_length(enabled)<=6 and enabled <@ '["cohorte","visitas","triage","diagnosticos","genero","edad"]'::jsonb));
alter table public.clinical_population_preferences enable row level security;
revoke all on public.clinical_population_preferences from public,anon,service_role;
grant select,insert,update on public.clinical_population_preferences to authenticated;
create policy own_preferences on public.clinical_population_preferences for all to authenticated using(doctor_id=auth.uid() and public.clinical_active()) with check(doctor_id=auth.uid() and public.clinical_active());
