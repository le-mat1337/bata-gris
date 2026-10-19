-- CU-09: account-owned personal space. No patient/circle/staff dependencies.
begin;
create table public.care_wellbeing_contracts(name text primary key, schema json not null);
create table public.care_wellbeing_settings (
 owner_id uuid primary key references public.care_profiles(user_id),
 zone text, version integer not null default 0 check(version>=0),
 receipt_key bytea not null default extensions.gen_random_bytes(32),
 updated_at timestamptz not null default clock_timestamp(),
 check((zone is null and version=0) or (zone is not null and version>0))
);
create table public.care_wellbeing_entries (
 owner_id uuid not null references public.care_profiles(user_id), id uuid not null,
 kind text not null check(kind in ('checkin','note')), version integer not null check(version>0),
 day date, zone text, content jsonb,
 created_at timestamptz not null, updated_at timestamptz not null, deleted_at timestamptz,
 primary key(owner_id,id),
 check((deleted_at is null and day is not null and zone is not null and content is not null)
   or (deleted_at is not null and day is null and zone is null and content is null)),
 check(content is null or jsonb_typeof(content)='object'),
 check(octet_length(content::text)<=24000)
);
create unique index care_wellbeing_daily on public.care_wellbeing_entries(owner_id,day) where kind='checkin' and deleted_at is null;
create index care_wellbeing_notes on public.care_wellbeing_entries(owner_id,id desc) where kind='note' and deleted_at is null;
create table public.care_wellbeing_events (
 owner_id uuid not null, entry_id uuid not null, version integer not null,
 action text not null check(action in ('checkin_create','checkin_correct','note_create','note_correct','delete')),
 at timestamptz not null, primary key(owner_id,entry_id,version),
 foreign key(owner_id,entry_id) references public.care_wellbeing_entries(owner_id,id)
);
create table public.care_wellbeing_operations (
 owner_id uuid not null references public.care_profiles(user_id), operation_id uuid not null,
 request_hash bytea not null, receipt jsonb not null, at timestamptz not null,
 primary key(owner_id,operation_id)
);
create index care_wellbeing_operation_time on public.care_wellbeing_operations(owner_id,at);
do $$ declare t text; begin
 foreach t in array array['care_wellbeing_contracts','care_wellbeing_settings','care_wellbeing_entries','care_wellbeing_events','care_wellbeing_operations'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public,anon,authenticated,service_role',t);
 end loop;
end $$;
-- This lock is acquired BEFORE Auth. Ban triggers never acquire personal locks.
-- Volatile functions use fresh statements after each wait, including read/receipt paths.
create function public.care_wellbeing_guard() returns uuid language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); usable boolean;
begin
 if uid is null then return null; end if;
 perform pg_advisory_xact_lock(hashtextextended('care-wellbeing:'||uid::text,9));
 select deleted_at is null and (banned_until is null or banned_until<=clock_timestamp()) into usable from auth.users where id=uid for share;
 if not coalesce(usable,false) or not exists(select 1 from public.care_profiles where user_id=uid) then return null; end if;
 return uid;
end $$;
create function public.care_wellbeing_context() returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=public.care_wellbeing_guard(); s public.care_wellbeing_settings; n timestamptz; d date;
begin
 if uid is null then return '{"status":404}'; end if;
 select * into s from public.care_wellbeing_settings where owner_id=uid; n:=clock_timestamp(); d:=(n at time zone s.zone)::date;
 return jsonb_build_object('status',200,'contract','care-wellbeing.v1','profile',(select jsonb_build_object('userId',user_id,'name',name) from public.care_profiles where user_id=uid),
  'zone',s.zone,'zoneVersion',coalesce(s.version,0),'locale',coalesce((select locale from public.care_assist_preferences where actor_id=uid),'es-AR'),
  'now',n,'today',d,'earliestDay',d-30);
end $$;
create function public.care_wellbeing_project(e public.care_wellbeing_entries) returns jsonb language sql immutable set search_path='' as $$
 select jsonb_build_object('id',e.id,'kind',e.kind,'version',e.version,'day',e.day,'zone',e.zone,'createdAt',e.created_at,'updatedAt',e.updated_at,'content',e.content);
$$;
create function public.care_wellbeing_list(p_kind text,p_to date default null,p_before uuid default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=public.care_wellbeing_guard(); d date; items jsonb; following uuid; z text;
begin
 if uid is null then return '{"status":404}'; end if;
 if p_kind is null or p_kind not in ('checkin','note') then return '{"status":400,"code":"invalid"}'; end if;
 if p_kind='checkin' then
  if p_before is not null then return '{"status":400,"code":"invalid"}'; end if;
  select zone into z from public.care_wellbeing_settings where owner_id=uid;
  d:=coalesce(p_to,(clock_timestamp() at time zone z)::date);
  if d is null then return '{"status":409,"code":"zone_required"}'; end if;
  if d<'1900-01-07' or d>'2199-12-31' then return '{"status":400,"code":"date_invalid"}'; end if;
  select coalesce(jsonb_agg(public.care_wellbeing_project(e) order by day),'[]') into items from public.care_wellbeing_entries e where owner_id=uid and kind=p_kind and deleted_at is null and day between d-6 and d;
 else
  if p_to is not null then return '{"status":400,"code":"invalid"}'; end if;
  select coalesce(jsonb_agg(public.care_wellbeing_project(e) order by id desc),'[]') into items from
   (select * from public.care_wellbeing_entries where owner_id=uid and kind=p_kind and deleted_at is null and (p_before is null or id<p_before) order by id desc limit 20) e;
  if jsonb_array_length(items)=20 and exists(select 1 from public.care_wellbeing_entries where owner_id=uid and kind=p_kind and deleted_at is null and id<(items->19->>'id')::uuid) then following:=(items->19->>'id')::uuid; end if;
 end if;
 return jsonb_build_object('status',200,'from',d-6,'to',d,'items',items,'next',following);
end $$;
create function public.care_wellbeing_detail(p_id uuid,p_before integer default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=public.care_wellbeing_guard(); e public.care_wellbeing_entries; history jsonb; following integer;
begin
 if uid is null then return '{"status":404}'; end if;
 select * into e from public.care_wellbeing_entries where owner_id=uid and id=p_id and deleted_at is null;
 if not found then return '{"status":404}'; end if;
 if p_before is not null and p_before<1 then return '{"status":400,"code":"invalid"}'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('version',version,'action',action,'at',at) order by version desc),'[]') into history from
  (select * from public.care_wellbeing_events where owner_id=uid and entry_id=p_id and (p_before is null or version<p_before) order by version desc limit 50) h;
 if jsonb_array_length(history)=50 and (history->49->>'version')::int>1 then following:=(history->49->>'version')::int; end if;
 return jsonb_build_object('status',200,'entry',public.care_wellbeing_project(e),'history',history,'next',following);
end $$;
create function public.care_wellbeing_receipt(p_operation uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=public.care_wellbeing_guard(); r jsonb; current_state jsonb;
begin
 if uid is null then return '{"status":404}'; end if;
 select receipt into r from public.care_wellbeing_operations where owner_id=uid and operation_id=p_operation;
 if r is not null then
  if r->>'action'='zone' then select jsonb_build_object('version',version,'deleted',false) into current_state from public.care_wellbeing_settings where owner_id=uid;
  else select jsonb_build_object('version',version,'deleted',deleted_at is not null) into current_state from public.care_wellbeing_entries where owner_id=uid and id=(r->>'id')::uuid; end if;
 end if;
 return jsonb_build_object('status',200,'state',case when r is null then 'pending' else 'confirmed' end,'receipt',r,'current',current_state);
end $$;
create function public.care_wellbeing_command(p_command jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=public.care_wellbeing_guard(); s public.care_wellbeing_settings; e public.care_wellbeing_entries; prior public.care_wellbeing_operations;
 act text; op uuid; eid uuid; rh bytea; n timestamptz; d date; today date; v integer; payload jsonb; kind_value text;
begin
 if uid is null then return '{"status":404}'; end if;
 if p_command is null or octet_length(p_command::text)>24576 or not coalesce((select extensions.jsonb_matches_schema(schema,p_command) from public.care_wellbeing_contracts where name='command'),false) then return '{"status":400,"code":"invalid"}'; end if;
 act:=p_command->>'action'; op:=(p_command->>'operationId')::uuid; eid:=(p_command->>'id')::uuid;
 insert into public.care_wellbeing_settings(owner_id) values(uid) on conflict do nothing;
 select * into s from public.care_wellbeing_settings where owner_id=uid;
 rh:=extensions.hmac(convert_to(p_command::text,'UTF8'),s.receipt_key,'sha256');
 select * into prior from public.care_wellbeing_operations where owner_id=uid and operation_id=op;
 if found then
  if prior.request_hash<>rh then return '{"status":409,"code":"operation_conflict"}'; end if;
  return public.care_wellbeing_receipt(op);
 end if;
 n:=clock_timestamp();
 if (select count(*) from public.care_wellbeing_operations where owner_id=uid)>=100000 or
  (select count(*) from public.care_wellbeing_operations where owner_id=uid and at>n-interval '24 hours')>=500 then return '{"status":413,"code":"volume_limit"}'; end if;
 if act='zone' then
  if s.version<>(p_command->>'expectedVersion')::int then return '{"status":409,"code":"version_conflict"}'; end if;
  if not exists(select 1 from pg_timezone_names where name=p_command->>'zone' and (name='UTC' or name like '%/%') and name not like 'posix/%' and name not like 'right/%') then return '{"status":400,"code":"zone_invalid"}'; end if;
  v:=s.version+1;
  update public.care_wellbeing_settings set zone=p_command->>'zone',version=v,updated_at=n where owner_id=uid;
 else
  if s.zone is null then return '{"status":409,"code":"zone_required"}'; end if;
  today:=(n at time zone s.zone)::date;
  select * into e from public.care_wellbeing_entries where owner_id=uid and id=eid;
  if act in ('checkin_create','note_create') then
   if found then return '{"status":409,"code":"identity_used"}'; end if;
   if s.version<>(p_command->>'zoneVersion')::int or today::text<>p_command->>'referenceDay' then return '{"status":409,"code":"calendar_changed"}'; end if;
   if (select count(*) from public.care_wellbeing_entries where owner_id=uid)>=10000 or
    (select count(*) from public.care_wellbeing_entries where owner_id=uid and deleted_at is null)>=5000 then return '{"status":413,"code":"volume_limit"}'; end if;
   kind_value:=case when act='checkin_create' then 'checkin' else 'note' end;
   d:=case when kind_value='checkin' then (p_command->>'day')::date else today end;
   if d<today-30 or d>today or (kind_value='checkin' and d::text<>p_command->>'day') then return '{"status":400,"code":"date_invalid"}'; end if;
   if kind_value='checkin' and exists(select 1 from public.care_wellbeing_entries where owner_id=uid and kind='checkin' and day=d and deleted_at is null) then return '{"status":409,"code":"day_exists"}'; end if;
   v:=1;
  else
   if e.id is null or e.deleted_at is not null then return '{"status":404}'; end if;
   if e.version<>(p_command->>'expectedVersion')::int then return '{"status":409,"code":"version_conflict"}'; end if;
   if act<>'delete' and act<>e.kind||'_correct' then return '{"status":400,"code":"invalid"}'; end if;
   kind_value:=e.kind; d:=e.day; v:=e.version+1;
  end if;
  if act='delete' then
   update public.care_wellbeing_entries set content=null,day=null,zone=null,deleted_at=n,updated_at=n,version=v where owner_id=uid and id=eid;
  else
   payload:=case when kind_value='checkin' then p_command->'content' else jsonb_build_object('text',p_command->>'text') end;
   if kind_value='checkin' and payload->>'ownTime'<>'yes' and payload->'activity'<>'null'::jsonb then return '{"status":400,"code":"invalid"}'; end if;
   if kind_value='note' and not (payload->>'text' ~ '[^[:space:]]') then return '{"status":400,"code":"invalid"}'; end if;
   if kind_value='checkin' and payload->>'activity' is not null and not (payload->>'activity' ~ '[^[:space:]]') then return '{"status":400,"code":"invalid"}'; end if;
   if v=1 then insert into public.care_wellbeing_entries(owner_id,id,kind,version,day,zone,content,created_at,updated_at) values(uid,eid,kind_value,v,d,s.zone,payload,n,n);
   else update public.care_wellbeing_entries set content=payload,version=v,updated_at=n where owner_id=uid and id=eid; end if;
  end if;
  insert into public.care_wellbeing_events(owner_id,entry_id,version,action,at) values(uid,eid,v,act,n);
 end if;
 insert into public.care_wellbeing_operations(owner_id,operation_id,request_hash,at,receipt) values(uid,op,rh,n,jsonb_build_object('operationId',op,'id',eid,'version',v,'action',act,'at',n));
 return public.care_wellbeing_receipt(op);
exception when invalid_text_representation or datetime_field_overflow or invalid_datetime_format then return '{"status":400,"code":"invalid"}';
end $$;
revoke all on function public.care_wellbeing_guard(),public.care_wellbeing_project(public.care_wellbeing_entries),public.care_wellbeing_context(),public.care_wellbeing_list(text,date,uuid),public.care_wellbeing_detail(uuid,integer),public.care_wellbeing_receipt(uuid),public.care_wellbeing_command(jsonb) from public,anon,authenticated,service_role;
grant execute on function public.care_wellbeing_context(),public.care_wellbeing_list(text,date,uuid),public.care_wellbeing_detail(uuid,integer),public.care_wellbeing_receipt(uuid),public.care_wellbeing_command(jsonb) to authenticated;
commit;
