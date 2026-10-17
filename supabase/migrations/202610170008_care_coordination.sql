-- CU-08. Coordination is independent of declarations, notifications and medical snapshots.
begin;
create table public.care_coordination_events(
 schedule_id uuid not null references public.care_schedules, version integer not null check(version>0),
 circle_id uuid not null references public.care_circles, actor_id uuid not null references auth.users,
 membership_id uuid not null references public.care_memberships, name text not null,
 action text not null check(action in ('assume','propose','accept','reject','cancel','handover','resign')),
 at timestamptz not null, holder jsonb, proposal jsonb, primary key(schedule_id,version)
);
create index care_coordination_circle on public.care_coordination_events(circle_id,schedule_id,version desc);
create table public.care_coordination_operations(
 actor_id uuid not null references auth.users, operation_id uuid not null, circle_id uuid not null references public.care_circles,
 request_hash text not null, receipt jsonb not null, at timestamptz not null, primary key(actor_id,operation_id)
);
-- Record only loss instant and opaque identity, never a private blocking reason.
create table public.care_coordination_access_losses(
 id bigint generated always as identity primary key, account_id uuid references auth.users,
 hospital_id uuid references public.hospitals, at timestamptz not null,
 check(num_nonnulls(account_id,hospital_id)=1)
);
create index care_coordination_account_loss on public.care_coordination_access_losses(account_id,at);
create index care_coordination_hospital_loss on public.care_coordination_access_losses(hospital_id,at);
do $$ declare t text; begin
 foreach t in array array['care_coordination_events','care_coordination_operations','care_coordination_access_losses'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon,authenticated,service_role',t);
 execute format('create trigger immutable_history before update or delete on public.%I for each row execute function public.care_instruction_immutable()',t);
 end loop;
end $$;
revoke all on sequence public.care_coordination_access_losses_id_seq from public,anon,authenticated,service_role;
create function public.care_coordination_loss() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_table_schema='auth' then
  if (new.deleted_at is not null and old.deleted_at is null) or
     (new.banned_until is distinct from old.banned_until and new.banned_until>clock_timestamp()) then
   insert into public.care_coordination_access_losses(account_id,at) values(new.id,clock_timestamp());
  end if;
 elsif old.active and not new.active then
  insert into public.care_coordination_access_losses(hospital_id,at) values(new.id,clock_timestamp());
 end if;
 return new;
end $$;
create trigger care_coordination_account_loss after update of banned_until,deleted_at on auth.users for each row execute function public.care_coordination_loss();
create trigger care_coordination_hospital_loss after update of active on public.hospitals for each row execute function public.care_coordination_loss();
create function public.care_coordination_member(p_circle uuid,p_member uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.care_memberships m join public.care_circles c on c.id=m.circle_id join public.hospitals h on h.id=c.hospital_id
 where m.id=p_member and m.circle_id=p_circle and m.revoked_at is null and h.active and public.care_account_enabled(m.user_id));
$$;
create function public.care_coordination_stop(p_member uuid,p_since timestamptz) returns timestamptz language sql stable security definer set search_path='' as $$
 select min(t.at) from public.care_memberships m join public.care_circles c on c.id=m.circle_id cross join lateral (
 select m.revoked_at as at union all select l.at from public.care_coordination_access_losses l
 where (l.account_id=m.user_id or l.hospital_id=c.hospital_id) and l.at>=p_since
 ) t where m.id=p_member;
$$;
create function public.care_coordination_state(s public.care_schedules,n timestamptz) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare e public.care_coordination_events; h jsonb; p jsonb; reason text; closed timestamptz; ending timestamptz; available boolean;
begin
 select * into e from public.care_coordination_events where schedule_id=s.id order by version desc limit 1;
 h:=e.holder; p:=e.proposal;
 select at into closed from public.care_delivery_closure(s);
 ending:=case when s.config->>'end' is not null then (((s.config->>'end')::date+1)::timestamp at time zone (s.config->>'zone')) end;
 if s.config->>'mode'='once' then ending:=least(ending,(((s.config->>'start')::date+1)::timestamp at time zone (s.config->>'zone'))); end if;
 closed:=least(closed,ending);
 available:=closed is null or closed>n;
 if not available then reason:='No disponible por cierre o cambio de fuente.'; h:=null;p:=null;
 else
  if h is not null and ((h->>'until')::timestamptz<=n or public.care_coordination_stop((h->>'member')::uuid,(h->>'acceptedAt')::timestamptz)<=n
    or not public.care_coordination_member(s.circle_id,(h->>'member')::uuid)) then
   reason:='Sin responsable: terminó la vigencia o cambió el acceso.'; h:=null;
  end if;
  if p is not null and ((p->>'expires')::timestamptz<=n or (p->>'until')::timestamptz<=n
    or not public.care_coordination_member(s.circle_id,(p->>'target')::uuid)
    or not public.care_coordination_member(s.circle_id,(p->>'proposer')::uuid)
    or public.care_coordination_stop((p->>'target')::uuid,(p->>'proposedAt')::timestamptz)<=n
    or public.care_coordination_stop((p->>'proposer')::uuid,(p->>'proposedAt')::timestamptz)<=n
    or ((p->>'handover')::boolean and h is null)) then
   reason:=coalesce(reason,'Propuesta vencida o no disponible por cambio de acceso.'); p:=null;
  end if;
 end if;
 return jsonb_build_object('version',coalesce(e.version,0),'holder',h,'proposal',p,'reason',reason,'available',available);
end $$;
create function public.care_coordination_read(p_circle uuid,p_schedule uuid default null,p_before integer default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare members jsonb; schedules jsonb; history jsonb:='[]'; nxt integer; n timestamptz:=statement_timestamp();
begin
 if not public.care_instruction_access(p_circle) then return null; end if;
 if p_schedule is not null and not exists(select 1 from public.care_schedules where id=p_schedule and circle_id=p_circle) then return null; end if;
 if (select count(*) from public.care_schedules where circle_id=p_circle)>1000 or (select count(*) from public.care_memberships where circle_id=p_circle)>500 then raise exception 'Coordination volume limit' using errcode='54000'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'name',p.name,'role',m.role,'enabled',public.care_coordination_member(p_circle,m.id),'self',m.user_id=auth.uid() and m.revoked_at is null) order by m.created_at,m.id),'[]') into members
 from public.care_memberships m join public.care_profiles p on p.user_id=m.user_id where m.circle_id=p_circle;
 select coalesce(jsonb_agg(jsonb_build_object('scheduleId',s.id,'instructionId',s.instruction_id,'sourceVersion',s.source_version,'state',public.care_coordination_state(s,n)) order by s.created_at desc,s.id),'[]') into schedules
 from public.care_schedules s where s.circle_id=p_circle and (p_schedule is null or s.id=p_schedule);
 if p_schedule is not null then
  select coalesce(jsonb_agg(jsonb_build_object('version',version,'action',action,'actor',membership_id,'name',name,'at',at,'holder',holder,'proposal',proposal) order by version desc),'[]') into history
  from (select * from public.care_coordination_events where schedule_id=p_schedule and (p_before is null or version<p_before) order by version desc limit 50) e;
  nxt:=(history->-1->>'version')::int;
  if not exists(select 1 from public.care_coordination_events where schedule_id=p_schedule and version<nxt) then nxt:=null; end if;
 end if;
 return jsonb_build_object('now',n,'members',members,'schedules',schedules,'history',history,'next',nxt);
end $$;
create function public.care_coordination_receipt(p_circle uuid,p_operation uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare r jsonb; begin
 if not public.care_instruction_access(p_circle) then return '{"status":404}'; end if;
 select receipt||'{"replayed":true}'::jsonb into r from public.care_coordination_operations where actor_id=auth.uid() and operation_id=p_operation and circle_id=p_circle;
 return coalesce(r,'{"status":200,"pending":true}');
end $$;
create function public.care_coordination_command(p_circle uuid,p_command jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); mid uuid; nm text; target uuid; act text; op uuid; sid uuid; rh text; prior public.care_coordination_operations;
 s public.care_schedules; st jsonb; h jsonb; p jsonb; n timestamptz; ending timestamptz; closed timestamptz; d date; today date; ver int; r jsonb;
begin
 if not public.care_instruction_access(p_circle) then return '{"status":404}'; end if;
 if not public.care_instruction_valid('coordination',p_command) then return '{"status":400,"code":"invalid"}'; end if;
 act:=p_command->>'action'; op:=(p_command->>'operationId')::uuid; sid:=(p_command->>'scheduleId')::uuid; target:=(p_command->>'target')::uuid;
 perform 1 from public.care_circles where id=p_circle for update;
 perform 1 from public.hospitals where id=(select hospital_id from public.care_circles where id=p_circle) for share;
 -- Stable order across circles. Include every participant, including the previous holder/proposer.
 perform 1 from auth.users where id in (select user_id from public.care_memberships where circle_id=p_circle) order by id for share;
 perform 1 from public.care_memberships where circle_id=p_circle order by id for share;
 if not public.care_instruction_access(p_circle) then return '{"status":404}'; end if;
 n:=clock_timestamp();
 select m.id,cp.name into mid,nm from public.care_memberships m join public.care_profiles cp on cp.user_id=m.user_id where m.circle_id=p_circle and m.user_id=uid and m.revoked_at is null;
 perform pg_advisory_xact_lock(hashtextextended(uid::text||op::text,8));
 rh:=encode(extensions.digest(p_command::text,'sha256'),'hex');
 select * into prior from public.care_coordination_operations where actor_id=uid and operation_id=op;
 if found then
  if prior.circle_id<>p_circle or prior.request_hash<>rh then return '{"status":409,"code":"operation_conflict"}'; end if;
  return prior.receipt||'{"replayed":true}'::jsonb;
 end if;
 select * into s from public.care_schedules where id=sid and circle_id=p_circle;
 if not found then return '{"status":404}'; end if;
 if s.instruction_id<>(p_command->>'instructionId')::uuid or s.source_version<>(p_command->>'sourceVersion')::int then return '{"status":409,"code":"source_conflict"}'; end if;
 st:=public.care_coordination_state(s,n); ver:=(st->>'version')::int;
 if ver<>(p_command->>'expectedVersion')::int then return '{"status":409,"code":"version_conflict"}'; end if;
 if not (st->>'available')::boolean then return '{"status":409,"code":"coordination_unavailable"}'; end if;
 h:=nullif(st->'holder','null'); p:=nullif(st->'proposal','null');
 if act in ('assume','propose') then
  if h is not null or p is not null then return '{"status":409,"code":"state_conflict"}'; end if;
  if p_command->>'through' is null then return '{"status":400,"code":"invalid"}'; end if;
  d:=(p_command->>'through')::date; today:=(n at time zone (s.config->>'zone'))::date;
  if d::text<>p_command->>'through' or d<today or d>today+30 or d<(s.config->>'start')::date then return '{"status":400,"code":"invalid_scope"}'; end if;
  ending:=(d+1)::timestamp at time zone (s.config->>'zone');
  if s.config->>'end' is not null and d>(s.config->>'end')::date then return '{"status":400,"code":"invalid_scope"}'; end if;
  if s.config->>'mode'='once' and d<>(s.config->>'start')::date then return '{"status":400,"code":"invalid_scope"}'; end if;
  if act='assume' then
   if target is not null then return '{"status":400,"code":"invalid"}'; end if;
   h:=jsonb_build_object('member',mid,'name',nm,'acceptedAt',n,'since',greatest(n,(s.config->>'start')::date::timestamp at time zone (s.config->>'zone')),'until',ending);
  end if;
 elsif p_command->>'through' is not null then return '{"status":400,"code":"invalid"}';
 end if;
 if act in ('propose','handover') then
  if act='handover' then
   if h is null or h->>'member'<>mid::text or p is not null then return '{"status":409,"code":"state_conflict"}'; end if;
   ending:=(h->>'until')::timestamptz;
  end if;
  if target is null or target=mid or not public.care_coordination_member(p_circle,target) then return '{"status":409,"code":"recipient_unavailable"}'; end if;
  select at into closed from public.care_delivery_closure(s);
  p:=jsonb_build_object('id',op,'target',target,'name',(select cp.name from public.care_profiles cp join public.care_memberships m on m.user_id=cp.user_id where m.id=target),
   'proposer',mid,'proposedAt',n,'expires',least(n+interval '48 hours',ending,closed),'until',ending,'handover',act='handover');
 elsif target is not null then return '{"status":400,"code":"invalid"}'; end if;
 if act in ('accept','reject','cancel') then
  if p is null then return '{"status":409,"code":"proposal_unavailable"}'; end if;
  if (act='cancel' and p->>'proposer'<>mid::text) or (act<>'cancel' and p->>'target'<>mid::text) then return '{"status":409,"code":"actor_conflict"}'; end if;
  if act='accept' then
   h:=jsonb_build_object('member',mid,'name',nm,'acceptedAt',n,'since',greatest(n,(s.config->>'start')::date::timestamp at time zone (s.config->>'zone')),'until',p->>'until');
  end if;
  p:=null;
 elsif act='resign' then
  if h is null or h->>'member'<>mid::text then return '{"status":409,"code":"actor_conflict"}'; end if;
  h:=null;p:=null;
 end if;
 insert into public.care_coordination_events values(sid,ver+1,p_circle,uid,mid,nm,act,n,h,p);
 r:=jsonb_build_object('status',200,'scheduleId',sid,'version',ver+1,'at',n,'replayed',false);
 insert into public.care_coordination_operations values(uid,op,p_circle,rh,r,n);
 return r;
exception when invalid_datetime_format or datetime_field_overflow then return '{"status":400,"code":"invalid_scope"}';
end $$;
revoke all on function public.care_coordination_loss(),public.care_coordination_member(uuid,uuid),public.care_coordination_stop(uuid,timestamptz),public.care_coordination_state(public.care_schedules,timestamptz),public.care_coordination_read(uuid,uuid,integer),public.care_coordination_receipt(uuid,uuid),public.care_coordination_command(uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.care_coordination_read(uuid,uuid,integer),public.care_coordination_receipt(uuid,uuid),public.care_coordination_command(uuid,jsonb) to authenticated;
commit;
