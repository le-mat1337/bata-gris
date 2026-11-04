-- Fase B (ADR-036): consultas del formulario de la landing. Fixtures ficticias locales, rollback.
begin;
insert into auth.users(id,email) values
 ('98000000-0000-4000-8000-000000000001','wc-admin@example.invalid'),
 ('98000000-0000-4000-8000-000000000002','wc-otra@example.invalid');
insert into public.admin_users(user_id,email) values('98000000-0000-4000-8000-000000000001','wc-admin@example.invalid');
create function pg_temp.as_user(u text) returns void language sql as $$ select set_config('request.jwt.claim.sub',u,true); select set_config('request.jwt.claims',json_build_object('sub',u,'role','authenticated')::text,true) $$;
create function pg_temp.h(n int) returns text language sql as $$ select encode(sha256(convert_to('ip-'||n,'UTF8')),'hex') $$;
-- La prueba cuenta sobre una tabla vacía: las consultas existentes no cuentan para los topes de esta transacción.
delete from public.web_consultas;

-- Como el visitante anónimo de la landing.
set local role anon;
do $$ declare r jsonb; begin
 assert public.web_consulta_crear('otro','Ana','ana@example.test','{}',null,pg_temp.h(1))->>'status'='400','perfil inválido';
 assert public.web_consulta_crear('familiar','  ','ana@example.test','{}',null,pg_temp.h(1))->>'status'='400','nombre vacío';
 assert public.web_consulta_crear('familiar','Ana','  ','{}',null,pg_temp.h(1))->>'status'='400','contacto vacío';
 assert public.web_consulta_crear('familiar','Ana','ana@example.test',jsonb_build_object('x',repeat('a',5000)),null,pg_temp.h(1))->>'status'='400','datos de más de 4 KB';
 assert public.web_consulta_crear('familiar','Ana','ana@example.test','{}',repeat('m',1001),pg_temp.h(1))->>'status'='400','mensaje de más de 1000';
 assert public.web_consulta_crear('familiar','Ana','ana@example.test','[]',null,pg_temp.h(1))->>'status'='400','datos que no son objeto';
 assert public.web_consulta_crear('familiar','Ana','ana@example.test','{"x":{"y":1}}',null,pg_temp.h(1))->>'status'='400','valores que no son texto';
 assert public.web_consulta_crear('familiar','Ana','ana@example.test','{"x":1}',null,pg_temp.h(1))->>'status'='400','número en vez de texto';
 assert public.web_consulta_crear('familiar','Ana','ana@example.test',(select jsonb_object_agg('k'||g,'v') from generate_series(1,13) g),null,pg_temp.h(1))->>'status'='400','más de 12 campos';
 assert public.web_consulta_crear('familiar','Ana','ana@example.test',jsonb_build_object(repeat('k',81),'v'),null,pg_temp.h(1))->>'status'='400','etiqueta de más de 80';
 assert public.web_consulta_crear('familiar','Ana','ana@example.test',jsonb_build_object('k',repeat('v',201)),null,pg_temp.h(1))->>'status'='400','valor de más de 200';
 assert public.web_consulta_crear('familiar','Ana','ana@example.test','{}',null,'no-es-hash')->>'status'='400','hash inválido';
 r:=public.web_consulta_crear('profesional','Ana Pérez','ana@example.test',jsonb_build_object('Especialidad','Clínica'),'Hola',pg_temp.h(1));
 assert r->>'status'='200' and (r->>'id')::uuid is not null, r::text;
 -- Sin hash (sin sal en el servidor) también se acepta.
 assert public.web_consulta_crear('empresa','Acme','rrhh@acme.example','{}',null,null)->>'status'='200';
end $$;
do $$ begin
 perform 1 from public.web_consultas;
 raise exception 'anon no debe leer la tabla';
exception when insufficient_privilege then null;
end $$;
do $$ begin
 perform public.web_consultas_list();
 raise exception 'anon no debe listar';
exception when insufficient_privilege then null;
end $$;
reset role;

-- Tope por IP: 5 por hora por hash; otro hash pasa.
set local role anon;
do $$ declare i int; begin
 for i in 1..4 loop assert public.web_consulta_crear('familiar','Ana '||i,'ana@example.test','{}',null,pg_temp.h(1))->>'status'='200'; end loop;
 assert public.web_consulta_crear('familiar','Ana 6','ana@example.test','{}',null,pg_temp.h(1))->>'status'='429','sexta de la misma IP en la hora';
 assert public.web_consulta_crear('familiar','Bea','bea@example.test','{}',null,pg_temp.h(2))->>'status'='200','otra IP';
end $$;
reset role;

-- Tope global: 300 por día.
insert into public.web_consultas(perfil,nombre,contacto,datos)
 select 'familiar','Relleno '||g,'r@example.test','{}' from generate_series(1,300-(select count(*) from public.web_consultas)::int) g;
set local role anon;
do $$ begin
 assert public.web_consulta_crear('familiar','Cata','cata@example.test','{}',null,pg_temp.h(3))->>'status'='429','tope global';
end $$;
reset role;

-- Retención: lo de más de 12 meses se borra al crear otra.
delete from public.web_consultas;
insert into public.web_consultas(perfil,nombre,contacto,datos,created_at) values('familiar','Vieja','v@example.test','{}',clock_timestamp()-interval '13 months');
set local role anon;
do $$ begin assert public.web_consulta_crear('familiar','Nueva','n@example.test','{}',null,pg_temp.h(4))->>'status'='200'; end $$;
reset role;
do $$ begin
 assert not exists(select 1 from public.web_consultas where nombre='Vieja'),'retención de 12 meses';
 assert exists(select 1 from public.web_consultas where nombre='Nueva');
end $$;

-- Administración lista y marca como vista; otra cuenta autenticada no.
set local role authenticated;
do $$ declare r jsonb; id uuid; begin
 perform pg_temp.as_user('98000000-0000-4000-8000-000000000002');
 assert public.web_consultas_list()->>'status'='404';
 select (public.web_consultas_list()->'items'->0->>'id')::uuid into id;
 perform pg_temp.as_user('98000000-0000-4000-8000-000000000001');
 r:=public.web_consultas_list();
 assert r->>'status'='200' and jsonb_array_length(r->'items')=1 and r->'items'->0->>'nombre'='Nueva', r::text;
 assert r->'items'->0 ? 'at' and r->'items'->0 ? 'perfil' and r->'items'->0 ? 'contacto' and r->'items'->0 ? 'datos';
 assert not (r->'items'->0 ? 'ip_hash'),'el listado no expone el hash de IP';
 id:=(r->'items'->0->>'id')::uuid;
 perform pg_temp.as_user('98000000-0000-4000-8000-000000000002');
 assert public.web_consulta_vista(id)->>'status'='404','otra cuenta no marca';
 perform pg_temp.as_user('98000000-0000-4000-8000-000000000001');
 assert public.web_consulta_vista(id)->>'status'='200';
 assert jsonb_array_length(public.web_consultas_list()->'items')=0,'la vista sale de la lista';
 assert public.web_consulta_vista(gen_random_uuid())->>'status'='404','id inexistente';
end $$;
reset role;
rollback;
