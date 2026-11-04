-- C3 (minuta UX de la CEO del 29/10, ADR-039): «Cargar por voz» de gastos y turnos sobre la asistencia de CU-05.
-- Solo cambia la condición de qué se puede estructurar; el resto de care_assist_begin (permiso, contrato, topes de
-- 30 por hora y 120 por día, una a la vez, idempotencia) queda igual. Los contratos JSON nuevos van en
-- 202611050002_care_assist_voz_contracts.sql. Aditiva: el código anterior nunca pide estos formularios.
begin;
create or replace function public.care_assist_begin(p_actor uuid,p_circle uuid,p_request jsonb,p_hash text,p_lease uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare o public.care_assist_operations; mid uuid; oid uuid;
begin
 if not public.care_assist_member(p_actor,p_circle) then return '{"status":404,"code":"unavailable"}'; end if;
 if not public.care_instruction_valid('assist_request',p_request) or p_hash !~ '^[a-f0-9]{64}$' or p_lease is null
 then return '{"status":400,"code":"invalid"}'; end if;
 -- C3 (ADR-039): la foto es solo de indicaciones; estructurar acepta además gastos y turnos dictados.
 if (p_request->>'kind'='image' and p_request->'context'->>'form'<>'instruction')
  or (p_request->>'kind'='structure' and p_request->'context'->>'form' not in ('instruction','expense','appointment'))
  or (p_request->>'kind'='structure' and coalesce(btrim(p_request->>'text'),'')='')
  or (p_request->>'kind'<>'structure' and p_request->>'text' is not null)
 then return '{"status":400,"code":"invalid"}'; end if;
 oid:=(p_request->>'operationId')::uuid;
 perform 1 from public.care_circles where id=p_circle for update;
 perform 1 from public.hospitals where id=(select hospital_id from public.care_circles where id=p_circle) for share;
 perform 1 from auth.users where id=p_actor for share;
 perform pg_advisory_xact_lock(hashtextextended(p_actor::text,505));
 if not public.care_assist_member(p_actor,p_circle) then return '{"status":404,"code":"unavailable"}'; end if;
 select * into o from public.care_assist_operations where id=oid;
 if found then
  if o.actor_id<>p_actor or o.circle_id<>p_circle or o.request_hash<>p_hash then return '{"status":409,"code":"operation_conflict"}'; end if;
  return '{"status":200,"execute":false}';
 end if;
 if exists(select 1 from public.care_assist_operations where actor_id=p_actor and state='processing' and created_at>now()-interval '60 seconds')
 then return '{"status":429,"code":"busy"}'; end if;
 if (select count(*) from public.care_assist_operations where actor_id=p_actor and created_at>now()-interval '1 hour')>=30
  or (select count(*) from public.care_assist_operations where actor_id=p_actor and created_at>now()-interval '1 day')>=120
 then return '{"status":429,"code":"limit"}'; end if;
 select id into mid from public.care_memberships where user_id=p_actor and circle_id=p_circle and revoked_at is null;
 insert into public.care_assist_operations(id,actor_id,circle_id,membership_id,context,kind,request_hash,lease,state)
 values(oid,p_actor,p_circle,mid,p_request->'context',p_request->>'kind',p_hash,p_lease,'processing');
 return '{"status":200,"execute":true}';
end $$;

revoke all on function public.care_assist_begin(uuid,uuid,jsonb,text,uuid) from public,anon,authenticated;
grant execute on function public.care_assist_begin(uuid,uuid,jsonb,text,uuid) to service_role;
commit;
