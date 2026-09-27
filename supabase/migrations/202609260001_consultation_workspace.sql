-- Idempotent initiation with an authorized patient identity. No clinical content in the operation key.
create function public.consultation_start(p_operation uuid, p_patient uuid default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare c public.consultations%rowtype;
begin
 if not public.clinical_active() then return '{"status":403,"error":"Cuenta no habilitada"}'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_operation::text,0));
 select * into c from public.consultations where id=p_operation;
 if found then
  if c.doctor_id<>auth.uid() or c.patient_id is distinct from p_patient then return '{"status":409,"error":"El intento corresponde a otra selección"}'; end if;
  return jsonb_build_object('status',200,'consultationId',c.id,'patientId',c.patient_id);
 end if;
 if p_patient is not null and not exists(select 1 from public.patients where id=p_patient and doctor_id=auth.uid()) then return '{"status":404,"error":"Paciente no disponible"}'; end if;
 insert into public.consultations(id,doctor_id,patient_id,status) values(p_operation,auth.uid(),p_patient,'draft');
 insert into public.audit_logs(consultation_id,actor_id,action,after) values(p_operation,auth.uid(),'consultation_created',jsonb_build_object('status','draft','patient_linked',p_patient is not null));
 insert into public.consultation_usage_events(doctor_id,consultation_id,event_type,metadata) values(auth.uid(),p_operation,'consultation_created','{"status":"draft"}');
 return jsonb_build_object('status',200,'consultationId',p_operation,'patientId',p_patient);
end $$;
revoke all on function public.consultation_start(uuid,uuid) from public,anon,service_role;
grant execute on function public.consultation_start(uuid,uuid) to authenticated;
