-- CU-10: evaluaciones de sobrecarga del cuidador, privadas por cuenta. Fixtures ficticias locales, rollback.
begin;
insert into auth.users(id,email) values
 ('99000000-0000-4000-8000-000000000001','zb-owner@example.invalid'),
 ('99000000-0000-4000-8000-000000000002','zb-other@example.invalid'),
 ('99000000-0000-4000-8000-000000000003','zb-noprofile@example.invalid');
insert into public.care_profiles(user_id,name) values('99000000-0000-4000-8000-000000000001','Dueña ZB'),('99000000-0000-4000-8000-000000000002','Otra ZB');
create function pg_temp.as_user(u text) returns void language sql as $$ select set_config('request.jwt.claim.sub',u,true); select set_config('request.jwt.claims',json_build_object('sub',u,'role','authenticated')::text,true); $$;
create function pg_temp.r(n int) returns smallint[] language sql as $$ select array(select greatest(0,least(4,n-i*4))::smallint from generate_series(0,21) i) $$;

-- Cortes en SQL: los mismos bordes que lib/care/content/zarit_scoring.json.
do $$ begin
 assert public.care_burden_level(24,'es_martin_1996')='sin_sobrecarga' and public.care_burden_level(25,'es_martin_1996')='leve';
 assert public.care_burden_level(33,'es_martin_1996')='leve' and public.care_burden_level(34,'es_martin_1996')='intensa';
 assert public.care_burden_level(0,'es_martin_1996')='sin_sobrecarga' and public.care_burden_level(88,'es_martin_1996')='intensa';
 assert public.care_burden_level(20,'zarit_original')='poca' and public.care_burden_level(21,'zarit_original')='leve_moderada';
 assert public.care_burden_level(40,'zarit_original')='leve_moderada' and public.care_burden_level(41,'zarit_original')='moderada_severa';
 assert public.care_burden_level(60,'zarit_original')='moderada_severa' and public.care_burden_level(61,'zarit_original')='severa';
 assert public.care_burden_level(10,'inventado') is null;
end $$;

set local role authenticated;
do $$ declare r jsonb; a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); begin
 -- Sin sesión o sin perfil de cuidado: nada.
 perform pg_temp.as_user('99000000-0000-4000-8000-000000000003');
 assert public.care_burden_list()->>'status'='404';
 assert public.care_burden_write(a,pg_temp.r(28),'es_martin_1996',true)->>'status'='404';
 perform pg_temp.as_user('99000000-0000-4000-8000-000000000001');
 -- Consentimiento y respuestas: el servidor valida y calcula; el cliente no dicta el puntaje.
 r:=public.care_burden_write(a,pg_temp.r(28),'es_martin_1996',false); assert r->>'code'='consent_required',r::text;
 r:=public.care_burden_write(a,array[1,2]::smallint[],'es_martin_1996',true); assert r->>'code'='invalid',r::text;
 r:=public.care_burden_write(a,array_append(pg_temp.r(0)::smallint[],0::smallint),'es_martin_1996',true); assert r->>'code'='invalid','23 respuestas: '||r::text;
 r:=public.care_burden_write(a,(pg_temp.r(0))[1:21]||array[5]::smallint[],'es_martin_1996',true); assert r->>'code'='invalid','valor 5: '||r::text;
 r:=public.care_burden_write(a,(pg_temp.r(0))[1:21]||array[null]::smallint[],'es_martin_1996',true); assert r->>'code'='invalid','sin responder: '||r::text;
 r:=public.care_burden_write(a,pg_temp.r(28),'inventado',true); assert r->>'code'='invalid',r::text;
 r:=public.care_burden_write(a,pg_temp.r(28),'es_martin_1996',true);
 assert r->>'status'='200' and (r->>'total')::int=28 and r->>'level'='leve' and not (r->>'replayed')::boolean,r::text;
 r:=public.care_burden_write(a,pg_temp.r(28),'es_martin_1996',true); assert (r->>'replayed')::boolean and (r->>'total')::int=28,'Reintento idéntico: '||r::text;
 r:=public.care_burden_write(a,pg_temp.r(40),'es_martin_1996',true); assert r->>'status'='409' and r->>'code'='identity_used',r::text;
 r:=public.care_burden_write(b,pg_temp.r(61),'zarit_original',true); assert r->>'level'='severa',r::text;
 r:=public.care_burden_list(); assert jsonb_array_length(r->'items')=2,r::text;
 assert (r->'items'->0->>'id')=b::text,'Más reciente primero';
 assert jsonb_array_length(r->'items'->1->'answers')=22;
 -- Otra cuenta no ve ni borra nada ajeno.
 perform pg_temp.as_user('99000000-0000-4000-8000-000000000002');
 assert jsonb_array_length(public.care_burden_list()->'items')=0,'Aislamiento';
 assert (public.care_burden_delete_all()->>'deleted')::int=0;
 r:=public.care_burden_write(a,pg_temp.r(10),'es_martin_1996',true); assert r->>'status'='200','El mismo id es otra identidad para otra cuenta: '||r::text;
 perform pg_temp.as_user('99000000-0000-4000-8000-000000000001');
 assert jsonb_array_length(public.care_burden_list()->'items')=2,'La otra cuenta no tocó lo propio';
end $$;
-- Sin acceso directo a la tabla.
do $$ begin
 begin perform 1 from public.care_burden_assessments limit 1; assert false,'Lectura directa debería fallar'; exception when insufficient_privilege then null; end;
end $$;
-- Límite de 500 por cuenta.
reset role;
insert into public.care_burden_assessments(owner_id,id,answers,total,level,profile,consent)
 select '99000000-0000-4000-8000-000000000002',gen_random_uuid(),pg_temp.r(5),5,'sin_sobrecarga','es_martin_1996',true from generate_series(1,499);
set local role authenticated;
do $$ declare r jsonb; begin
 perform pg_temp.as_user('99000000-0000-4000-8000-000000000002');
 r:=public.care_burden_write(gen_random_uuid(),pg_temp.r(5),'es_martin_1996',true); assert r->>'status'='413' and r->>'code'='volume_limit',r::text;
 -- Borrar todo: borrado real, solo lo propio.
 r:=public.care_burden_delete_all(); assert (r->>'deleted')::int=500,r::text;
 assert jsonb_array_length(public.care_burden_list()->'items')=0;
 perform pg_temp.as_user('99000000-0000-4000-8000-000000000001');
 assert jsonb_array_length(public.care_burden_list()->'items')=2;
end $$;
reset role;
do $$ begin assert (select count(*) from public.care_burden_assessments where owner_id='99000000-0000-4000-8000-000000000002')=0,'Borrado real'; end $$;
rollback;
