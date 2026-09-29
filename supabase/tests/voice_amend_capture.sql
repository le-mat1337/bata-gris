\set ON_ERROR_STOP on
begin;
insert into auth.users(id) values('aaaaaaaa-0033-4000-8000-000000000001');
insert into public.doctors(id,name,email,license_number) values('aaaaaaaa-0033-4000-8000-000000000001','Prueba captura','capture@example.invalid','TEST');
select set_config('request.jwt.claim.sub','aaaaaaaa-0033-4000-8000-000000000001',true);
create function pg_temp.command(id uuid,payload jsonb) returns jsonb language sql as $$
 select public.voice_command(id,payload||jsonb_build_object('operationId',gen_random_uuid(),'version',(public.voice_read(id)->'record'->>'version')::int));
$$;
do $$ declare id uuid:=gen_random_uuid(); cap uuid:=gen_random_uuid(); r jsonb;
begin
 r:=public.voice_start(id,null,'{"first_name":"Prueba","last_name":"Captura","full_name":"Prueba Captura","no_last_name":false,"dni":"32998123","document_type":"dni","document_country":"AR","birth_date":null}');
 if r->>'status'<>'200' then raise exception 'start failed'; end if;
 perform pg_temp.command(id,jsonb_build_object('kind','save','document',jsonb_set(public.voice_empty(),'{summary}','"Caso ficticio manual"')));
 perform pg_temp.command(id,'{"kind":"finalize","reviewed":true}');
 perform pg_temp.command(id,'{"kind":"amend"}');
 r:=pg_temp.command(id,jsonb_build_object('kind','capture','captureId',cap,'consent',true));
 if r->>'status'<>'200' or (r->'record'->>'capture_sealed')::boolean then raise exception 'New capture remained sealed'; end if;
 r:=public.voice_segment(id,jsonb_build_object('captureId',cap,'index',0,'samples',16000,'sha256',repeat('a',64)));
 if r->>'status'<>'200' then raise exception 'Cannot reserve audio after manual amendment'; end if;
 if (select count(*) from public.voice_revisions where consultation_id=id)<>1 then raise exception 'Original revision lost'; end if;
 r:=pg_temp.command(id,jsonb_build_object('kind','capture','captureId',gen_random_uuid(),'consent',true));
 if r->>'code'<>'capture_exists' then raise exception 'Existing capture replaced'; end if;
end $$;
rollback;
