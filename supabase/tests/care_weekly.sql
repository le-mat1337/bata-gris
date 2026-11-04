-- C2 (ADR-038): check-in semanal de la cuidadora, privado por cuenta. Fixtures ficticias locales, rollback.
begin;
insert into auth.users(id,email) values
 ('99100000-0000-4000-8000-000000000001','cs-owner@example.invalid'),
 ('99100000-0000-4000-8000-000000000002','cs-other@example.invalid'),
 ('99100000-0000-4000-8000-000000000003','cs-noprofile@example.invalid');
insert into public.care_profiles(user_id,name) values('99100000-0000-4000-8000-000000000001','Dueña CS'),('99100000-0000-4000-8000-000000000002','Otra CS');
create function pg_temp.as_user(u text) returns void language sql as $$ select set_config('request.jwt.claim.sub',u,true); select set_config('request.jwt.claims',json_build_object('sub',u,'role','authenticated')::text,true); $$;

-- Puntaje en SQL: la semana de la maqueta, los extremos y uno intermedio (el resto lo compara el script con TypeScript).
do $$ begin
 assert public.care_weekly_score(0::smallint,4::smallint,2::smallint,0::smallint,false)=10;
 assert public.care_weekly_score(0::smallint,5::smallint,1::smallint,0::smallint,false)=0;
 assert public.care_weekly_score(2::smallint,1::smallint,5::smallint,2::smallint,true)=100;
 assert public.care_weekly_score(1::smallint,3::smallint,3::smallint,1::smallint,true)=60;
end $$;

set local role authenticated;
do $$ declare r jsonb; a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); semana date; begin
 -- Sin perfil de cuidado: nada.
 perform pg_temp.as_user('99100000-0000-4000-8000-000000000003');
 assert public.care_weekly_list('America/Argentina/Buenos_Aires')->>'status'='404';
 assert public.care_weekly_write(a,'America/Argentina/Buenos_Aires',0::smallint,4::smallint,2::smallint,0::smallint,false,true)->>'status'='404';

 perform pg_temp.as_user('99100000-0000-4000-8000-000000000001');
 -- Consentimiento y rangos: el servidor valida y calcula; el cliente no dicta el puntaje.
 r:=public.care_weekly_write(a,'America/Argentina/Buenos_Aires',0::smallint,4::smallint,2::smallint,0::smallint,false,false); assert r->>'code'='consent_required',r::text;
 r:=public.care_weekly_write(a,'America/Argentina/Buenos_Aires',3::smallint,4::smallint,2::smallint,0::smallint,false,true); assert r->>'code'='invalid','sueño 3: '||r::text;
 r:=public.care_weekly_write(a,'America/Argentina/Buenos_Aires',0::smallint,0::smallint,2::smallint,0::smallint,false,true); assert r->>'code'='invalid','cansancio 0: '||r::text;
 r:=public.care_weekly_write(a,'America/Argentina/Buenos_Aires',0::smallint,4::smallint,6::smallint,0::smallint,false,true); assert r->>'code'='invalid','ánimo 6: '||r::text;
 r:=public.care_weekly_write(a,'America/Argentina/Buenos_Aires',0::smallint,4::smallint,2::smallint,null,false,true); assert r->>'code'='invalid','sin responder: '||r::text;
 r:=public.care_weekly_write(null,'America/Argentina/Buenos_Aires',0::smallint,4::smallint,2::smallint,0::smallint,false,true); assert r->>'code'='invalid','sin id: '||r::text;

 -- Zona: sin zona confirmada en Bienestar usa la que manda el dispositivo si existe; si no, Buenos Aires.
 r:=public.care_weekly_write(a,'Zona/Inventada',0::smallint,4::smallint,2::smallint,0::smallint,false,true);
 assert r->>'status'='200' and (r->>'score')::int=10 and not (r->>'replayed')::boolean,r::text;
 semana:=date_trunc('week',(now() at time zone 'America/Argentina/Buenos_Aires'))::date;
 assert (r->>'week')::date=semana,'semana en Buenos Aires: '||r::text;
 assert public.care_weekly_list('Zona/Inventada')->>'zone'='America/Argentina/Buenos_Aires','zona por defecto';
 -- Mismo id y mismas respuestas: recibo; otras respuestas con el mismo id: 409.
 r:=public.care_weekly_write(a,'America/Argentina/Buenos_Aires',0::smallint,4::smallint,2::smallint,0::smallint,false,true); assert (r->>'replayed')::boolean and (r->>'score')::int=10,'reintento: '||r::text;
 r:=public.care_weekly_write(a,'America/Argentina/Buenos_Aires',2::smallint,4::smallint,2::smallint,0::smallint,false,true); assert r->>'status'='409' and r->>'code'='identity_used',r::text;
 -- Rehacer la semana con otro id la reemplaza: queda uno solo por semana.
 r:=public.care_weekly_write(b,'America/Argentina/Buenos_Aires',2::smallint,1::smallint,5::smallint,2::smallint,true,true); assert (r->>'score')::int=100,r::text;
 r:=public.care_weekly_write(c,'America/Argentina/Buenos_Aires',1::smallint,3::smallint,3::smallint,1::smallint,true,true); assert (r->>'score')::int=60,r::text;
 r:=public.care_weekly_list('America/Argentina/Buenos_Aires');
 assert r->>'status'='200' and (r->>'week')::date=semana and jsonb_array_length(r->'items')=1 and (r->'items'->0->>'score')::int=60,r::text;
 assert r->'items'->0 ?& array['id','weekStart','sueno','cansancio','animo','tiempo','ayuda','score','savedAt'],r::text;
 assert not (r->'items'->0 ? 'owner_id'),'sin dueño en la respuesta';

 -- Otra cuenta no ve ni borra nada ajeno.
 perform pg_temp.as_user('99100000-0000-4000-8000-000000000002');
 r:=public.care_weekly_list('America/Argentina/Buenos_Aires'); assert jsonb_array_length(r->'items')=0,r::text;
 r:=public.care_weekly_delete_all(); assert (r->>'deleted')::int=0,r::text;
 perform pg_temp.as_user('99100000-0000-4000-8000-000000000001');
 assert jsonb_array_length(public.care_weekly_list('America/Argentina/Buenos_Aires')->'items')=1;
end $$;

-- Sin acceso directo a la tabla para ningún rol de la API.
do $$ begin
 begin perform 1 from public.care_weekly_checkins; raise exception 'authenticated leyó la tabla'; exception when insufficient_privilege then null; end;
end $$;
reset role;

-- Zona confirmada en Bienestar: manda sobre la del dispositivo.
insert into public.care_wellbeing_settings(owner_id,zone,version) values('99100000-0000-4000-8000-000000000002','Pacific/Kiritimati',1);
set local role authenticated;
do $$ declare r jsonb; begin
 perform pg_temp.as_user('99100000-0000-4000-8000-000000000002');
 r:=public.care_weekly_write(gen_random_uuid(),'America/Argentina/Buenos_Aires',1::smallint,3::smallint,3::smallint,1::smallint,true,true);
 assert (r->>'week')::date=date_trunc('week',(now() at time zone 'Pacific/Kiritimati'))::date,r::text;
 assert public.care_weekly_list('America/Argentina/Buenos_Aires')->>'zone'='Pacific/Kiritimati';
 -- Borrar el historial borra de verdad.
 perform pg_temp.as_user('99100000-0000-4000-8000-000000000001');
 r:=public.care_weekly_delete_all(); assert (r->>'deleted')::int=1,r::text;
 assert jsonb_array_length(public.care_weekly_list('America/Argentina/Buenos_Aires')->'items')=0;
end $$;
reset role;
do $$ begin assert not exists(select 1 from public.care_weekly_checkins where owner_id='99100000-0000-4000-8000-000000000001'); end $$;
rollback;
