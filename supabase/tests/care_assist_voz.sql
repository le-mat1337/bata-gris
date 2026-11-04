-- C3 (ADR-039): la reserva de asistencia acepta estructurar gastos y turnos dictados; la foto sigue siendo solo de
-- indicaciones. Usa la cuidadora y el círculo ficticios locales que pasa scripts/check-care-voz-sql.mjs. Rollback.
begin;
create function pg_temp.req(p_form text,p_kind text,p_text text) returns jsonb language sql as $$
 select jsonb_build_object('operationId',gen_random_uuid(),'context',jsonb_build_object('form',p_form,'draftId',gen_random_uuid(),'revision',0,'field','voz'),
  'kind',p_kind,'locale','es-AR','text',p_text,'parentId',null,'consent',true)
$$;
-- Cada reserva queda «processing»; se cierra para que la siguiente no choque con el límite de una a la vez.
create function pg_temp.begin(p_req jsonb) returns jsonb language plpgsql as $$
declare r jsonb;
begin
 r:=public.care_assist_begin(current_setting('test.actor')::uuid,current_setting('test.circle')::uuid,p_req,repeat('a',64),gen_random_uuid());
 update public.care_assist_operations set state='cancelled' where id=(p_req->>'operationId')::uuid;
 return r;
end $$;
select set_config('test.actor',:'actor',true), set_config('test.circle',:'circle',true);
do $$ declare r jsonb; begin
 r:=pg_temp.begin(pg_temp.req('expense','structure','Gasté cinco mil pesos en la farmacia')); assert r->>'status'='200' and (r->>'execute')::boolean,'gasto: '||r::text;
 r:=pg_temp.begin(pg_temp.req('appointment','structure','Turno con el cardiólogo el miércoles a las tres y media')); assert r->>'status'='200','turno: '||r::text;
 r:=pg_temp.begin(pg_temp.req('expense','transcribe',null)); assert r->>'status'='200','transcribir un gasto: '||r::text;
 r:=pg_temp.begin(pg_temp.req('instruction','structure','Paracetamol 500 mg cada 8 horas')); assert r->>'status'='200','indicación: '||r::text;
 r:=pg_temp.begin(pg_temp.req('expense','image',null)); assert r->>'code'='invalid','la foto es solo de indicaciones: '||r::text;
 r:=pg_temp.begin(pg_temp.req('news','structure','Hoy durmió mal')); assert r->>'code'='invalid','novedades no se estructuran: '||r::text;
 r:=pg_temp.begin(pg_temp.req('inventado','structure','x')); assert r->>'code'='invalid','formulario inventado: '||r::text;
 r:=pg_temp.begin(pg_temp.req('expense','structure','  ')); assert r->>'code'='invalid','sin texto: '||r::text;
end $$;
rollback;
