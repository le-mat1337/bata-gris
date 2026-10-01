begin;
create function public.consultation_appointment(p_id uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('appointment',(select jsonb_build_object('id',a.id,'version',a.version,'state',a.state) from public.schedule_appointments a where a.consultation_id=c.id and a.doctor_id=auth.uid()),
 'waiting',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'version',a.version,'label',case when a.starts_at is null then 'Llegada sin turno' else to_char(a.starts_at at time zone h.zone,'HH24:MI') end))
 from public.schedule_appointments a join public.hospitals h on h.id=a.hospital_id where a.patient_id=c.patient_id and a.doctor_id=auth.uid() and a.state='waiting' and a.consultation_id is null and a.service_day=(now() at time zone h.zone)::date),'[]'))
 from public.consultations c where c.id=p_id and c.doctor_id=auth.uid() and c.hospital_id=public.current_hospital() and public.clinical_active()
$$;
revoke all on function public.consultation_appointment(uuid) from public,anon,service_role;
grant execute on function public.consultation_appointment(uuid) to authenticated;
-- Every local profile update is reflected in the global account lifecycle.
create function public.secretary_profile_name(p_name text) returns void language plpgsql security definer set search_path='' as $$
begin
 if coalesce(public.staff_role(),'')<>'secretary' or length(btrim(p_name)) not between 2 and 120 then raise exception 'Perfil no disponible'; end if;
 update public.staff_profiles set name=btrim(p_name) where user_id=auth.uid();
end $$;
revoke all on function public.secretary_profile_name(text) from public,anon,service_role;
grant execute on function public.secretary_profile_name(text) to authenticated;
-- Administrative mutations are audited without patient or clinical data.
create function public.hospital_admin_audit() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_table_name='hospitals' then
  if not exists(select 1 from pg_catalog.pg_timezone_names where name=new.zone) then raise exception 'Zona horaria inválida'; end if;
  if tg_op='UPDATE' and new.zone<>old.zone and exists(select 1 from public.schedule_appointments where hospital_id=new.id) then raise exception 'La zona horaria de una agenda en uso no se modifica'; end if;
 end if;
 return new;
end $$;
create trigger hospital_zone before insert or update on public.hospitals for each row execute function public.hospital_admin_audit();
revoke all on function public.hospital_admin_audit() from public,anon,authenticated,service_role;

-- Cross-entity invariants hold even for maintenance writes, not only API validation.
alter table public.staff_profiles add unique(user_id,hospital_id);
alter table public.patients add unique(id,hospital_id);
alter table public.consultations add unique(id,hospital_id,patient_id);
alter table public.consultations add unique(id,hospital_id,patient_id,doctor_id);
alter table public.schedule_appointments add unique(id,hospital_id,patient_id);
alter table public.schedule_appointments add foreign key(doctor_id,hospital_id) references public.staff_profiles(user_id,hospital_id);
alter table public.schedule_appointments add foreign key(patient_id,hospital_id) references public.patients(id,hospital_id);
alter table public.schedule_appointments add foreign key(source_consultation_id,hospital_id,patient_id) references public.consultations(id,hospital_id,patient_id);
alter table public.schedule_appointments add foreign key(consultation_id,hospital_id,patient_id,doctor_id) references public.consultations(id,hospital_id,patient_id,doctor_id);
alter table public.schedule_rules add foreign key(doctor_id,hospital_id) references public.staff_profiles(user_id,hospital_id);
alter table public.schedule_exceptions add foreign key(doctor_id,hospital_id) references public.staff_profiles(user_id,hospital_id);
alter table public.schedule_requests add foreign key(source_consultation_id,hospital_id,patient_id,requester_id) references public.consultations(id,hospital_id,patient_id,doctor_id);
alter table public.schedule_requests add foreign key(appointment_id,hospital_id,patient_id) references public.schedule_appointments(id,hospital_id,patient_id);

create function public.schedule_impact(p_request jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb; response jsonb;
begin
 if p_request->>'kind' not in ('rule','exception','remove_rule','remove_exception') then return '{"status":400}'; end if;
 begin
  result:=public.schedule_command(p_request);
  if result->>'status'<>'200' then return result; end if;
  select jsonb_build_object('status',200,'total',count(*),'affected',coalesce(jsonb_agg(jsonb_build_object('id',a.id,'patient',p.full_name,'day',a.service_day,'start',a.starts_at)),'[]')) into response
  from public.schedule_appointments a join public.patients p on p.id=a.patient_id
  where a.hospital_id=public.current_hospital() and a.doctor_id=(p_request->'data'->>'doctorId')::uuid and a.needs_rescheduling and a.state in ('scheduled','waiting') and a.starts_at>=now();
  raise exception using errcode='P9301',message='rollback preview';
 exception when sqlstate 'P9301' then return response;
 end;
end $$;
revoke all on function public.schedule_impact(jsonb) from public,anon,service_role;
grant execute on function public.schedule_impact(jsonb) to authenticated;
commit;
