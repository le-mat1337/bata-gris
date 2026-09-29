-- Contrato del género en el alta rápida; sin modificar datos de pacientes.
begin;
do $$
declare
 identity jsonb := '{"first_name":"Paciente","last_name":"Ficticio","full_name":"Paciente Ficticio","no_last_name":false,"dni":"30123456","document_type":"dni","document_country":"AR","birth_date":"2000-01-01"}';
 gender text;
 invalid jsonb;
begin
 foreach gender in array array['female','male','non_binary','other','unknown'] loop
  if public.voice_identity_valid(identity || jsonb_build_object('gender',gender)) is distinct from true then
   raise exception 'Género válido rechazado: %',gender;
  end if;
 end loop;
 for invalid in select value from jsonb_array_elements('[null,"","invalid",1,true,[],{}]'::jsonb) loop
  if public.voice_identity_valid(identity || jsonb_build_object('gender',invalid)) is distinct from false then
   raise exception 'Género inválido aceptado: %',invalid;
  end if;
 end loop;
 if public.voice_identity_valid(identity) is distinct from true then
  raise exception 'Identidad sin género debe conservar No informado';
 end if;
end $$;
rollback;
