-- CU-05: isolated assistance, private expiring proposals and immutable provenance.
-- Published CU-02/03/04 contracts and snapshots are deliberately unchanged.
begin;
create table public.care_assist_operations (
 id uuid primary key, actor_id uuid not null references auth.users,
 circle_id uuid not null references public.care_circles,
 membership_id uuid not null references public.care_memberships,
 context jsonb not null, kind text not null check(kind in ('image','transcribe','structure')),
 request_hash text not null check(request_hash ~ '^[a-f0-9]{64}$'), lease uuid not null,
 state text not null check(state in ('processing','ready','error','cancelled','expired')),
 result jsonb, created_at timestamptz not null default now(),
 expires_at timestamptz not null default now()+interval '30 minutes'
);
create index care_assist_rate on public.care_assist_operations(actor_id,created_at);
create index care_assist_retention on public.care_assist_operations(expires_at) where result is not null;
create table public.care_assist_provenance (
 actor_id uuid not null references auth.users, operation_id uuid not null,
 circle_id uuid not null references public.care_circles,
 target text not null check(target in ('instruction','news','follow')),
 entity_id uuid not null, version integer not null, occasion_key text,
 request_hash text not null, evidence jsonb not null, confirmed jsonb not null,
 receipt jsonb not null, created_at timestamptz not null default now(),
 primary key(actor_id,operation_id)
);
create index care_assist_entity on public.care_assist_provenance(circle_id,target,entity_id,version);
create table public.care_assist_preferences (
 actor_id uuid primary key references auth.users,
 locale text not null check(locale in ('es-AR','es-MX','es-ES'))
);
alter table public.care_assist_operations enable row level security;
alter table public.care_assist_provenance enable row level security;
alter table public.care_assist_preferences enable row level security;
revoke all on public.care_assist_operations,public.care_assist_provenance,public.care_assist_preferences from public,anon,authenticated,service_role;
create trigger immutable_provenance before update or delete on public.care_assist_provenance for each row execute function public.care_instruction_immutable();

create function public.care_assist_member(p_actor uuid,p_circle uuid,p_membership uuid default null) returns boolean
language sql stable security definer set search_path='' as $$
 select public.care_account_enabled(p_actor) and exists(
  select 1 from public.care_memberships m join public.care_profiles cp on cp.user_id=m.user_id
  join public.care_circles c on c.id=m.circle_id join public.hospitals h on h.id=c.hospital_id
  where m.circle_id=p_circle and m.user_id=p_actor and m.revoked_at is null and h.active
   and (p_membership is null or m.id=p_membership));
$$;

-- Server-only. The route has already authenticated the actor; these RPCs do not
-- expose privileged content reads. Idempotency/limits also hold across instances.
create function public.care_assist_begin(p_actor uuid,p_circle uuid,p_request jsonb,p_hash text,p_lease uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare o public.care_assist_operations; mid uuid; oid uuid;
begin
 if not public.care_assist_member(p_actor,p_circle) then return '{"status":404,"code":"unavailable"}'; end if;
 if not public.care_instruction_valid('assist_request',p_request) or p_hash !~ '^[a-f0-9]{64}$' or p_lease is null
 then return '{"status":400,"code":"invalid"}'; end if;
 if (p_request->>'kind' in ('image','structure') and p_request->'context'->>'form'<>'instruction')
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

create function public.care_assist_complete(p_id uuid,p_lease uuid,p_result jsonb) returns boolean
language plpgsql security definer set search_path='' as $$
declare o public.care_assist_operations;
begin
 select * into o from public.care_assist_operations where id=p_id and lease=p_lease;
 if not found then return false; end if;
 -- Same order as member revocation/incorporation, then the operation.
 perform 1 from public.care_circles where id=o.circle_id for update;
 perform 1 from public.hospitals where id=(select hospital_id from public.care_circles where id=o.circle_id) for share;
 perform 1 from auth.users where id=o.actor_id for share;
 select * into o from public.care_assist_operations where id=p_id and lease=p_lease for update;
 if o.state<>'processing' then return false; end if;
 if o.expires_at<=now() or not public.care_assist_member(o.actor_id,o.circle_id,o.membership_id) then
  update public.care_assist_operations set state='expired',result=null where id=p_id; return false;
 end if;
 if p_result is null then
  update public.care_assist_operations set state='error',result=null where id=p_id; return true;
 end if;
 if not public.care_instruction_valid('assist_result',p_result) or octet_length(p_result::text)>262144
  or p_result->>'operationId'<>p_id::text or p_result->'context'<>o.context then return false; end if;
 update public.care_assist_operations set state='ready',result=p_result where id=p_id;
 return true;
end $$;

create function public.care_assist_read(p_circle uuid,p_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare o public.care_assist_operations; st text;
begin
 if not public.care_instruction_access(p_circle) then return '{"status":404,"code":"unavailable"}'; end if;
 select * into o from public.care_assist_operations where id=p_id and actor_id=auth.uid() and circle_id=p_circle;
 if not found or not public.care_assist_member(auth.uid(),p_circle,o.membership_id) then return '{"status":404,"code":"unavailable"}'; end if;
 st:=case when o.expires_at<=now() then 'expired' when o.state='processing' and o.created_at<=now()-interval '60 seconds' then 'error' else o.state end;
 return jsonb_build_object('status',200,'state',st,'result',case when st='ready' then o.result else null end,'expiresAt',o.expires_at);
end $$;
create function public.care_assist_cancel(p_circle uuid,p_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 if not public.care_instruction_access(p_circle) then return '{"status":404,"code":"unavailable"}'; end if;
 update public.care_assist_operations set state='cancelled',result=null where id=p_id and actor_id=auth.uid() and circle_id=p_circle;
 if not found then return '{"status":404,"code":"unavailable"}'; end if;
 return '{"status":200}';
end $$;

create function public.care_assist_command(p_circle uuid,p_input jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); target text:=p_input->>'target'; c jsonb:=p_input->'command';
 eid uuid; op uuid; rh text; prior public.care_assist_provenance; ref jsonb; o public.care_assist_operations;
 ev jsonb:='[]'; proposed jsonb; receipt jsonb; idx integer; ver integer;
begin
 if not public.care_instruction_access(p_circle) then return '{"status":404,"code":"unavailable"}'; end if;
 if not public.care_instruction_valid('assist_command',p_input) then return '{"status":400,"code":"invalid"}'; end if;
 eid:=(case target when 'instruction' then c->>'instructionId' when 'news' then c->>'newsId' else c->>'scheduleId' end)::uuid;
 op:=(c->>'operationId')::uuid; rh:=encode(extensions.digest(p_input::text,'sha256'),'hex');
 perform public.care_summary_lock(p_circle);
 if not public.care_instruction_access(p_circle) then return '{"status":404,"code":"unavailable"}'; end if;
 perform pg_advisory_xact_lock(hashtextextended(uid::text||op::text,505));
 select * into prior from public.care_assist_provenance where actor_id=uid and operation_id=op;
 if found then
  if prior.circle_id<>p_circle or prior.request_hash<>rh then return '{"status":409,"code":"operation_conflict"}'; end if;
  return prior.receipt||'{"replayed":true}'::jsonb;
 end if;
 if target='follow' and c->>'action'='preview' then return '{"status":400,"code":"invalid"}'; end if;
 for ref in select value from jsonb_array_elements(p_input->'evidence') loop
  select * into o from public.care_assist_operations where id=(ref->>'operationId')::uuid and actor_id=uid and circle_id=p_circle for share;
  if not found or o.state<>'ready' or o.expires_at<=now() or not public.care_assist_member(uid,p_circle,o.membership_id)
   then return '{"status":409,"code":"assist_expired"}'; end if;
  if o.context->>'form'<>target or (o.context->>'draftId'<>eid::text and not (o.result->'targets' ? eid::text))
   then return '{"status":409,"code":"assist_context"}'; end if;
  idx:=(ref->>'item')::integer;
  if idx is null then
   if o.kind<>'transcribe' then return '{"status":400,"code":"invalid"}'; end if;
   proposed:=jsonb_build_object('text',o.result->'text');
  else
   proposed:=o.result->'items'->idx;
   if proposed is null then return '{"status":400,"code":"invalid"}'; end if;
  end if;
  ev:=ev||jsonb_build_array(jsonb_build_object('operationId',o.id,'channel',o.result->'channel',
   'model',o.result->'model','prompt',o.result->'prompt','field',o.context->'field','item',idx,
   'original','discarded','inputHash',o.request_hash,'proposal',proposed));
 end loop;
 -- Reuse the original commands and their validation/version/idempotency locks.
 if target='instruction' then receipt:=public.care_instruction_command(p_circle,c);
 elsif target='news' then receipt:=public.care_news_command(p_circle,c);
 else receipt:=public.care_follow_command(p_circle,c); end if;
 if receipt->>'status'<>'200' then return receipt; end if;
 if coalesce((receipt->>'replayed')::boolean,false) then return '{"status":409,"code":"operation_conflict"}'; end if;
 ver:=coalesce((receipt->>'version')::integer,(c->>'expectedVersion')::integer+1);
 insert into public.care_assist_provenance(actor_id,operation_id,circle_id,target,entity_id,version,occasion_key,request_hash,evidence,confirmed,receipt)
 values(uid,op,p_circle,target,eid,ver,c->>'key',rh,ev,c,receipt);
 return receipt;
end $$;
create function public.care_assist_history(p_circle uuid,p_target text,p_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.care_instruction_access(p_circle) then return null; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('version',a.version,'key',a.occasion_key,'actorId',a.actor_id,
  'name',cp.name,'at',a.created_at,'evidence',a.evidence,'confirmed',a.confirmed) order by a.created_at desc)
  from public.care_assist_provenance a join public.care_profiles cp on cp.user_id=a.actor_id
  where a.circle_id=p_circle and a.target=p_target and a.entity_id=p_id),'[]'::jsonb);
end $$;
create function public.care_assist_preference(p_locale text default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare chosen text;
begin
 if not public.care_account_enabled(auth.uid()) or not exists(select 1 from public.care_profiles where user_id=auth.uid()) then return null; end if;
 if p_locale is not null then
  if p_locale not in ('es-AR','es-MX','es-ES') then return null; end if;
  insert into public.care_assist_preferences(actor_id,locale) values(auth.uid(),p_locale)
   on conflict(actor_id) do update set locale=excluded.locale;
 end if;
 select locale into chosen from public.care_assist_preferences where actor_id=auth.uid();
 return jsonb_build_object('locale',coalesce(chosen,'es-AR'),'now',now());
end $$;
create function public.care_assist_cleanup() returns void language sql security definer set search_path='' as $$
 update public.care_assist_operations set result=null,state='expired'
 where (result is not null or state='processing') and (expires_at<=now() or not public.care_assist_member(actor_id,circle_id,membership_id));
 update public.care_assist_operations set state='error',result=null where state='processing' and created_at<=now()-interval '60 seconds';
$$;
revoke all on function public.care_assist_member(uuid,uuid,uuid),public.care_assist_begin(uuid,uuid,jsonb,text,uuid),
 public.care_assist_complete(uuid,uuid,jsonb),public.care_assist_read(uuid,uuid),public.care_assist_cancel(uuid,uuid),
 public.care_assist_command(uuid,jsonb),public.care_assist_history(uuid,text,uuid),public.care_assist_preference(text),public.care_assist_cleanup()
 from public,anon,authenticated,service_role;
grant execute on function public.care_assist_begin(uuid,uuid,jsonb,text,uuid),public.care_assist_complete(uuid,uuid,jsonb) to service_role;
grant execute on function public.care_assist_read(uuid,uuid),public.care_assist_cancel(uuid,uuid),public.care_assist_command(uuid,jsonb),public.care_assist_history(uuid,text,uuid),public.care_assist_preference(text) to authenticated;
select cron.schedule('care-assist-retention','* * * * *','select public.care_assist_cleanup()');
commit;
