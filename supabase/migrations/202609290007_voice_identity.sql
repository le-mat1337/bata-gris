-- Validación propia del alta breve, sin depender del flujo retirado.
create function public.voice_identity_valid(v jsonb) returns boolean language plpgsql stable set search_path='' as $$
begin
 if jsonb_typeof(v)<>'object' or not v ?& array['first_name','last_name','full_name','no_last_name','dni','document_type','document_country','birth_date'] or v-array['first_name','last_name','full_name','no_last_name','dni','document_type','document_country','birth_date']<>'{}'::jsonb then return false; end if;
 if jsonb_typeof(v->'first_name')<>'string' or length(btrim(v->>'first_name')) not between 1 and 150 or jsonb_typeof(v->'no_last_name')<>'boolean' then return false; end if;
 if (v->>'no_last_name')::boolean then
  if v->'last_name'<>'null'::jsonb then return false; end if;
 else
  if coalesce(length(btrim(v->>'last_name')),0) not between 1 and 150 then return false; end if;
 end if;
 if v->>'full_name' is distinct from concat_ws(' ',v->>'first_name',v->>'last_name') then return false; end if;
 if v->>'dni' is null and v->>'birth_date' is null then return false; end if;
 if v->>'birth_date' is not null and ((v->>'birth_date')::date>current_date or (v->>'birth_date')::date<current_date-interval '130 years') then return false; end if;
 if v->>'document_type' not in ('dni','passport','other') then return false; end if;
 if v->>'dni' is not null then
  if coalesce(v->>'document_country','') !~ '^[A-Z]{2}$' then return false; end if;
  if v->>'document_type'='dni' and v->>'document_country'='AR' then
   if v->>'dni' !~ '^[0-9]{7,8}$' then return false; end if;
  elsif v->>'dni' !~ '^[[:alnum:]]{3,30}$' then return false; end if;
 end if;
 return true;
exception when others then return false;
end $$;
revoke all on function public.voice_identity_valid(jsonb) from public,anon,authenticated,service_role;

create or replace function public.voice_start(p_operation uuid,p_patient uuid default null,p_identity jsonb default null,p_matches uuid[] default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare pid uuid:=p_patient; result jsonb; existing public.consultations%rowtype; req jsonb;
begin
 if not public.clinical_active() then return '{"status":403}'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_operation::text,0));
 req:=jsonb_build_object('hash',encode(sha256(convert_to(jsonb_build_object('patient',p_patient,'identity',p_identity)::text,'UTF8')),'hex'));
 select * into existing from public.consultations where id=p_operation;
 if found then
  if existing.doctor_id<>auth.uid() or not exists(select 1 from public.voice_operations where consultation_id=p_operation and operation_id=p_operation and request=req) then return '{"status":409}'; end if;
  return jsonb_build_object('status',200,'consultationId',p_operation,'patientId',existing.patient_id);
 end if;
 if p_identity is not null then
  if pid is not null or not public.voice_identity_valid(p_identity) then return '{"status":400}'; end if;
  result:=public.register_patient(p_identity,p_operation,p_matches);
  if result ? 'code' then return result||jsonb_build_object('status',case when result->>'code'='document_match' then 409 else 400 end); end if;
  pid:=(result->>'patientId')::uuid;
 end if;
 if pid is null or not exists(select 1 from public.patients where id=pid and doctor_id=auth.uid()) then return '{"status":404}'; end if;
 insert into public.consultations(id,doctor_id,patient_id) values(p_operation,auth.uid(),pid);
 insert into public.voice_sessions(consultation_id,doctor_id,document) values(p_operation,auth.uid(),public.voice_empty());
 insert into public.voice_operations values(p_operation,p_operation,req);
 insert into public.audit_logs(consultation_id,actor_id,action,after) values(p_operation,auth.uid(),'consultation_created','{"workflow":"voice.v1"}');
 return jsonb_build_object('status',200,'consultationId',p_operation,'patientId',pid);
end $$;
