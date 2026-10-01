-- Month views include the complete six-week grid. Existing role checks remain unchanged.
begin;
create or replace function public.schedule_read(p_day date,p_days int default 1,p_doctor uuid default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare h uuid:=public.current_hospital(); result jsonb;
begin
 if h is null then return '{"status":403}'; end if;
 if p_day is null or p_days not between 1 and 42 then return '{"status":400}'; end if;
 if p_doctor is not null and not public.schedule_allowed(p_doctor) then return '{"status":404}'; end if;
 select jsonb_build_object('status',200,'role',public.staff_role(),'userId',auth.uid(),'hospital',(select to_jsonb(x) from public.hospitals x where id=h),
 'doctors',coalesce((select jsonb_agg(jsonb_build_object('id',s.user_id,'name',s.name,'active',s.deactivated_at is null,'minutes',s.default_minutes) order by s.name) from public.staff_profiles s where s.hospital_id=h and s.role='doctor' and public.schedule_allowed(s.user_id)),'[]'),
 'rules',coalesce((select jsonb_agg(to_jsonb(r)) from public.schedule_rules r where hospital_id=h and public.schedule_allowed(doctor_id) and (p_doctor is null or doctor_id=p_doctor)),'[]'),
 'exceptions',coalesce((select jsonb_agg(to_jsonb(e)) from public.schedule_exceptions e where hospital_id=h and public.schedule_allowed(doctor_id) and (p_doctor is null or doctor_id=p_doctor) and day>=p_day and day<p_day+p_days),'[]'),
 'appointments',coalesce((select jsonb_agg(to_jsonb(a)||jsonb_build_object('patient_name',p.full_name,'patient_document',p.dni,'doctor_name',s.name,'needs_rescheduling',a.needs_rescheduling or s.deactivated_at is not null) order by a.service_day,a.starts_at nulls last,a.created_at)
 from public.schedule_appointments a join public.patients p on p.id=a.patient_id join public.staff_profiles s on s.user_id=a.doctor_id where a.hospital_id=h and public.schedule_allowed(a.doctor_id) and (p_doctor is null or a.doctor_id=p_doctor) and service_day>=p_day and service_day<p_day+p_days),'[]'),
 'requests',coalesce((select jsonb_agg(to_jsonb(r)||jsonb_build_object('patient_name',p.full_name,'requester_name',s.name) order by r.due_date,r.id)
 from public.schedule_requests r join public.patients p on p.id=r.patient_id join public.staff_profiles s on s.user_id=r.requester_id
 where r.hospital_id=h and (public.staff_role()='secretary' or r.requester_id=auth.uid()) and r.state in ('pending','in_progress')),'[]')) into result;
 return result;
end $$;


commit;
