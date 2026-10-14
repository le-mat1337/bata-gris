-- CU-03: additive, derived occasions and immutable declarations.
begin;
create table public.care_schedules(
 id uuid primary key, circle_id uuid not null references public.care_circles,
 instruction_id uuid not null, source_version integer not null, config jsonb not null,
 actor_id uuid not null references auth.users, name text not null, created_at timestamptz not null default now(),
 foreign key(instruction_id,source_version) references public.care_instruction_revisions(instruction_id,version)
);
create index care_schedules_circle on public.care_schedules(circle_id,id);
create table public.care_schedule_closures(
 schedule_id uuid primary key references public.care_schedules, at timestamptz not null,
 reason text not null, source_version integer not null
);
create table public.care_condition_occasions(
 schedule_id uuid not null references public.care_schedules, key text not null,
 day date not null, at timestamptz, primary key(schedule_id,key)
);
create table public.care_declarations(
 schedule_id uuid not null references public.care_schedules, key text not null, version integer not null,
 snapshot jsonb not null, primary key(schedule_id,key,version)
);
create table public.care_follow_operations(
 actor_id uuid not null references auth.users, operation_id uuid not null, circle_id uuid not null references public.care_circles,
 request_hash text not null, action text not null, receipt jsonb not null, created_at timestamptz not null default now(), primary key(actor_id,operation_id)
);
-- Operation receipts double as technical audit: no health content.
do $$ declare t text; begin
 foreach t in array array['care_schedules','care_schedule_closures','care_condition_occasions','care_declarations','care_follow_operations'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public,anon,authenticated,service_role',t);
  execute format('create trigger immutable_history before update or delete on public.%I for each row execute function public.care_instruction_immutable()',t);
 end loop;
end $$;

create function public.care_schedule_valid(c jsonb) returns boolean language plpgsql stable set search_path='' as $$
declare s date; e date; slot jsonb; mode text:=c->>'mode';
begin
 s:=(c->>'start')::date; e:=(c->>'end')::date;
 if s::text<>c->>'start' or s<'1900-01-01' or s>'2199-12-31' or (e is not null and (e<s or e::text<>c->>'end' or e>'2199-12-31')) then return false; end if;
 if not exists(select 1 from pg_timezone_names where name=c->>'zone') then return false; end if;
 if mode='interval' then
  return c->>'hours' is not null and c->>'anchor' is not null and jsonb_array_length(c->'slots')=0 and jsonb_array_length(c->'weekdays')=0
   and ((c->>'anchor')::timestamptz at time zone (c->>'zone'))::date=s;
 end if;
 if c->>'hours' is not null or c->>'anchor' is not null then return false; end if;
 if mode='conditional' then return jsonb_array_length(c->'slots')=0 and jsonb_array_length(c->'weekdays')=0; end if;
 if jsonb_array_length(c->'slots')<1 or (mode='once' and jsonb_array_length(c->'slots')<>1) then return false; end if;
 if (mode='weekly')<>(jsonb_array_length(c->'weekdays')>0) then return false; end if;
 if (select count(distinct coalesce(value->>'time',lower(btrim(value->>'label')))) from jsonb_array_elements(c->'slots'))<>jsonb_array_length(c->'slots') then return false; end if;
 for slot in select value from jsonb_array_elements(c->'slots') loop
  if btrim(slot->>'label')='' then return false; end if;
 end loop;
 return true;
exception when others then return false;
end $$;

-- No public clock override. Tests call this private pure calendar helper as DB owner.
create function public.care_generate(c jsonb, lo date, hi date)
returns table(key text, day date, label text, at timestamptz, anomaly boolean)
language plpgsql stable set search_path='' as $$
declare d date; slot jsonb; idx bigint; anchor timestamptz; step interval; local_stamp timestamp; candidate timestamptz; n int;
begin
 if hi<lo or hi-lo>30 then raise exception 'Range exceeds 31 days' using errcode='22023'; end if;
 lo:=greatest(lo,(c->>'start')::date); hi:=least(hi,coalesce((c->>'end')::date,hi));
 if c->>'mode'='conditional' or hi<lo then return; end if;
 if c->>'mode'='interval' then
  anchor:=(c->>'anchor')::timestamptz; step:=make_interval(hours=>(c->>'hours')::int);
  idx:=greatest(0,floor(extract(epoch from ((lo::timestamp at time zone (c->>'zone'))-anchor))/extract(epoch from step))::bigint);
  loop
   candidate:=anchor+idx*step; d:=(candidate at time zone (c->>'zone'))::date;
   exit when d>hi;
   if d>=lo then key:='i:'||idx; day:=d; label:=to_char(candidate at time zone (c->>'zone'),'HH24:MI')||' · cada '||(c->>'hours')||' h'; at:=candidate; anomaly:=false; return next; end if;
   idx:=idx+1;
  end loop;
  return;
 end if;
 d:=lo;
 while d<=hi loop
  if (c->>'mode'<>'once' or d=(c->>'start')::date) and
    (c->>'mode'<>'weekly' or c->'weekdays' @> to_jsonb(array[extract(isodow from d)::int])) then
   idx:=0;
   for slot in select value from jsonb_array_elements(c->'slots') loop
    idx:=idx+1; key:=d::text||':'||idx; day:=d; label:=slot->>'label'; at:=null; anomaly:=false;
    if slot->>'time' is not null then
     local_stamp:=d+(slot->>'time')::time; candidate:=local_stamp at time zone (c->>'zone');
     -- Enumerate distinct offsets around this date, including half-hour and date-line transitions.
     select count(*) into n from (
      select distinct (x at time zone (c->>'zone'))-(x at time zone 'UTC') as off
      from generate_series(candidate-interval '2 days',candidate+interval '2 days',interval '6 hours') x
     ) offsets where ((local_stamp-off) at time zone 'UTC') at time zone (c->>'zone')=local_stamp;
     anomaly:=n<>1; if not anomaly then at:=candidate; end if;
     label:=label||' · '||(slot->>'time');
    end if;
    return next;
   end loop;
  end if;
  d:=d+1;
 end loop;
end $$;

create function public.care_schedule_changed() returns trigger language plpgsql security definer set search_path='' as $$
declare old jsonb; begin
 if new.version=1 then return new; end if;
 select snapshot into old from public.care_instruction_revisions where instruction_id=new.instruction_id and version=new.version-1;
 if new.snapshot->>'state'<>'active' or old->'content'->'medication' is distinct from new.snapshot->'content'->'medication'
  or old->'content'->'receivedText' is distinct from new.snapshot->'content'->'receivedText' then
  insert into public.care_schedule_closures(schedule_id,at,reason,source_version)
  select id,now(),case when new.snapshot->>'state'='active' then 'Pauta corregida: revisar seguimiento' else 'Indicación '||(new.snapshot->>'state') end,new.version
  from public.care_schedules where instruction_id=new.instruction_id on conflict do nothing;
 end if;
 return new;
end $$;
create trigger care_follow_instruction_change after insert on public.care_instruction_revisions for each row execute function public.care_schedule_changed();

create function public.care_follow_occasions(s public.care_schedules, lo date, hi date)
returns jsonb language sql stable security definer set search_path='' as $$
 with occasions as (
  select * from public.care_generate(s.config,lo,hi)
  union all select key,day,'Condición informada',at,false from public.care_condition_occasions where schedule_id=s.id and day between lo and hi
 ), entries as (
 select o.*, (o.anomaly or (cl.at is not null and case when o.at is not null then o.at>=cl.at else o.day>(cl.at at time zone (s.config->>'zone'))::date or (o.day=(cl.at at time zone (s.config->>'zone'))::date and (cl.at at time zone (s.config->>'zone'))::time='00:00'::time) end)) as cancelled,
 coalesce((select jsonb_agg(snapshot order by version desc) from public.care_declarations where schedule_id=s.id and key=o.key),'[]'::jsonb) history
 from occasions o left join public.care_schedule_closures cl on cl.schedule_id=s.id
 ) select coalesce(jsonb_agg(jsonb_build_object('key',key,'date',day,'label',label,'at',at,'anomaly',anomaly,'cancelled',cancelled,
 'version',coalesce((history->0->>'version')::int,0),'history',history) order by day,at nulls last,key),'[]'::jsonb) from entries;
$$;
create function public.care_follow_list(p_circle uuid,p_cursor uuid default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare items jsonb; last_id uuid; begin
 if not public.care_instruction_access(p_circle) then return null; end if;
 select coalesce(jsonb_agg(item order by id),'[]'::jsonb) into items from (
 select s.id,jsonb_build_object('id',s.id,'instructionId',s.instruction_id,'sourceVersion',s.source_version,'config',s.config,'source',r.snapshot,
 'createdAt',s.created_at,'name',s.name,'closedAt',cl.at,'reason',cl.reason) item
 from public.care_schedules s join public.care_instruction_revisions r on r.instruction_id=s.instruction_id and r.version=s.source_version
 left join public.care_schedule_closures cl on cl.schedule_id=s.id where s.circle_id=p_circle and (p_cursor is null or s.id>p_cursor) order by s.id limit 100) x;
 last_id:=(items->-1->>'id')::uuid;
 return jsonb_build_object('schedules',items,'next',case when exists(select 1 from public.care_schedules where circle_id=p_circle and id>last_id) then last_id else null end);
end $$;
create function public.care_follow_read(p_circle uuid,p_schedule uuid,p_from date,p_to date) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s public.care_schedules; begin
 if not public.care_instruction_access(p_circle) then return null; end if;
 if p_from is null or p_to is null or p_to<p_from or p_to-p_from>30 then return null; end if;
 select * into s from public.care_schedules where id=p_schedule and circle_id=p_circle;
 if not found then return null; end if;
 return jsonb_build_object('occasions',public.care_follow_occasions(s,p_from,p_to),'now',now());
end $$;
create function public.care_follow_receipt(p_circle uuid,p_operation uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare r jsonb; begin
 if not public.care_instruction_access(p_circle) then return '{"status":404}'; end if;
 select receipt||'{"replayed":true}'::jsonb into r from public.care_follow_operations where actor_id=auth.uid() and circle_id=p_circle and operation_id=p_operation;
 return coalesce(r,'{"status":200,"pending":true}'::jsonb);
end $$;

create function public.care_follow_command(p_circle uuid,p_command jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); act text; op uuid; sid uuid; iid uuid; c jsonb; rh text; prior public.care_follow_operations;
 s public.care_schedules; i public.care_instructions; source jsonb; current_source jsonb; result jsonb; occ jsonb; k text; ver int; d date; stamp timestamptz; prec text; nm text; treatment_end date;
begin
 if not public.care_instruction_access(p_circle) then return '{"status":404,"code":"unavailable"}'; end if;
 if not public.care_instruction_valid('follow',p_command) then return '{"status":400,"code":"invalid"}'; end if;
 act:=p_command->>'action'; op:=(p_command->>'operationId')::uuid; sid:=(p_command->>'scheduleId')::uuid; iid:=(p_command->>'instructionId')::uuid; c:=p_command->'config';
 perform 1 from public.care_circles where id=p_circle for update;
 perform 1 from public.hospitals where id=(select hospital_id from public.care_circles where id=p_circle) and active for share;
 perform 1 from auth.users where id=uid for share;
 if not public.care_instruction_access(p_circle) then return '{"status":404,"code":"unavailable"}'; end if;
 perform pg_advisory_xact_lock(hashtextextended(uid::text||op::text,3));
 rh:=encode(extensions.digest(p_command::text,'sha256'),'hex');
 select * into prior from public.care_follow_operations where actor_id=uid and operation_id=op;
 if found then
  if prior.circle_id<>p_circle or prior.request_hash<>rh then return '{"status":409,"code":"operation_conflict"}'; end if;
  return prior.receipt||'{"replayed":true}'::jsonb;
 end if;
 select * into i from public.care_instructions where id=iid and circle_id=p_circle for update;
 if not found then return '{"status":404,"code":"unavailable"}'; end if;
 select snapshot into current_source from public.care_instruction_revisions where instruction_id=iid and version=i.version;
 select name into nm from public.care_profiles where user_id=uid;
 if act in ('preview','activate') then
  if i.version<>(p_command->>'sourceVersion')::int then return '{"status":409,"code":"version_conflict"}'; end if;
  if current_source->>'state'<>'active' then return '{"status":409,"code":"state_conflict"}'; end if;
  if c='null'::jsonb or not public.care_schedule_valid(c)
   or p_command->>'key' is not null or p_command->>'outcome' is not null or p_command->>'precision' is not null or p_command->>'date' is not null or p_command->>'at' is not null or p_command->>'note' is not null then return '{"status":400,"code":"invalid"}'; end if;
  if current_source->'content'->'medication'->>'frequency' in ('every_8h','every_12h') and
   (c->>'mode'<>'interval' or (c->>'hours')::int is distinct from case when current_source->'content'->'medication'->>'frequency'='every_8h' then 8 else 12 end) then return '{"status":400,"code":"source_frequency"}'; end if;
  if current_source->'content'->'medication'->>'frequency' in ('once_daily','twice_daily','three_daily') and
   (c->>'mode' not in ('daily','weekly') or jsonb_array_length(c->'slots')<>case current_source->'content'->'medication'->>'frequency' when 'once_daily' then 1 when 'twice_daily' then 2 else 3 end) then return '{"status":400,"code":"source_frequency"}'; end if;
  if current_source->'content'->'medication'->>'durationDays' is not null and current_source->'content'->'medication'->>'endDate' is null then return '{"status":400,"code":"duration_incomplete"}'; end if;
  if (p_command->>'expectedVersion')::int<>(select count(*) from public.care_schedules where instruction_id=iid) then return '{"status":409,"code":"version_conflict"}'; end if;
  treatment_end:=(current_source->'content'->'medication'->>'endDate')::date;
  if treatment_end is not null and ((c->>'end') is null or (c->>'end')::date>treatment_end) then return '{"status":400,"code":"treatment_end"}'; end if;
  if (c->>'start')::date<coalesce((current_source->'content'->'medication'->>'startDate')::date,(c->>'start')::date) then return '{"status":400,"code":"invalid"}'; end if;
  -- A replacement begins on a new calendar day, never overlaps the current day.
  if exists(select 1 from public.care_schedules where instruction_id=iid) and (c->>'start')::date<=(now() at time zone (c->>'zone'))::date then return '{"status":409,"code":"restart_tomorrow"}'; end if;
  if exists(select 1 from public.care_schedules where instruction_id=iid and (config->>'start')::date>=(c->>'start')::date) then return '{"status":409,"code":"restart_tomorrow"}'; end if;
  if act='preview' then
   return jsonb_build_object('status',200,'occasions',(select coalesce(jsonb_agg(jsonb_build_object('date',day,'label',label,'at',at,'anomaly',anomaly) order by day,at,key),'[]'::jsonb) from public.care_generate(c,(c->>'start')::date,(c->>'start')::date+6)));
  end if;
  if exists(select 1 from public.care_schedules where id=sid) then return '{"status":409,"code":"version_conflict"}'; end if;
  if exists(select 1 from public.care_schedules where instruction_id=iid and config->>'zone'<>c->>'zone') then return '{"status":409,"code":"zone_conflict"}'; end if;
  -- Close old plans at start of replacement; an earlier CU-02 closure remains intact.
  insert into public.care_schedule_closures(schedule_id,at,reason,source_version)
   select id,(c->>'start')::date::timestamp at time zone (c->>'zone'),'Organización reemplazada',i.version from public.care_schedules where instruction_id=iid on conflict do nothing;
  insert into public.care_schedules values(sid,p_circle,iid,i.version,c,uid,nm,now());
  ver:=1;
 else
  if c<>'null'::jsonb then return '{"status":400,"code":"invalid"}'; end if;
  select * into s from public.care_schedules where id=sid and circle_id=p_circle and instruction_id=iid;
  if not found then return '{"status":404,"code":"unavailable"}'; end if;
  if s.source_version<>(p_command->>'sourceVersion')::int then return '{"status":409,"code":"version_conflict"}'; end if;
  k:=p_command->>'key'; d:=(p_command->>'date')::date; stamp:=(p_command->>'at')::timestamptz; prec:=p_command->>'precision';
  if d is not null and (d::text<>p_command->>'date' or d>(now() at time zone (s.config->>'zone'))::date or d<'1900-01-01') then return '{"status":400,"code":"future_or_invalid"}'; end if;
  if p_command->>'outcome' is null then
   if act='condition' or prec is not null or d is not null or stamp is not null then return '{"status":400,"code":"invalid"}'; end if;
  elsif prec is null or d is null or (prec='instant' and (stamp is null or stamp>now() or (stamp at time zone (s.config->>'zone'))::date<>d)) or (prec='day' and stamp is not null) then return '{"status":400,"code":"future_or_invalid"}'; end if;
  if act='condition' then
   if (p_command->>'expectedVersion')::int<>0 or exists(select 1 from public.care_condition_occasions where schedule_id=sid and key=k) then return '{"status":409,"code":"version_conflict"}'; end if;
   if s.config->>'mode'<>'conditional' or k<>op::text or k is null or d<(s.config->>'start')::date or d>coalesce((s.config->>'end')::date,d)
    or exists(select 1 from public.care_schedule_closures where schedule_id=sid and case when stamp is null then d>(at at time zone (s.config->>'zone'))::date or (d=(at at time zone (s.config->>'zone'))::date and (at at time zone (s.config->>'zone'))::time='00:00'::time) else stamp>=at end) then return '{"status":400,"code":"invalid"}'; end if;
   insert into public.care_condition_occasions values(sid,k,d,stamp);
  end if;
  -- Resolve only a legitimate derived or previously declared occasion, never client coordinates.
  if s.config->>'mode'='interval' and k ~ '^i:[0-9]{1,10}$' then
   d:=(((s.config->>'anchor')::timestamptz+substring(k from 3)::bigint*make_interval(hours=>(s.config->>'hours')::int)) at time zone (s.config->>'zone'))::date;
  elsif k ~ '^\d{4}-\d{2}-\d{2}:[1-3]$' then d:=substring(k from 1 for 10)::date;
  else select day into d from public.care_condition_occasions where schedule_id=sid and key=k; end if;
  if d is null then return '{"status":404,"code":"unavailable"}'; end if;
  select value into occ from jsonb_array_elements(public.care_follow_occasions(s,d,d)) where value->>'key'=k;
  if occ is null then return '{"status":404,"code":"unavailable"}'; end if;
  if (occ->>'cancelled')::boolean and (occ->>'version')::int=0 then return '{"status":409,"code":"cancelled"}'; end if;
  ver:=(occ->>'version')::int;
  if ver<>(p_command->>'expectedVersion')::int then return '{"status":409,"code":"version_conflict"}'; end if;
  if p_command->>'outcome' is null and ver=0 then return '{"status":400,"code":"invalid"}'; end if;
  ver:=ver+1;
  insert into public.care_declarations values(sid,k,ver,jsonb_build_object('version',ver,'outcome',p_command->'outcome','precision',p_command->'precision',
   'date',p_command->'date','at',p_command->'at','note',p_command->'note','actor',uid,'name',nm,'recordedAt',now()));
 end if;
 result:=jsonb_build_object('status',200,'scheduleId',sid,'key',k,'version',ver,'replayed',false);
 insert into public.care_follow_operations(actor_id,operation_id,circle_id,request_hash,action,receipt) values(uid,op,p_circle,rh,act,result);
 return result;
exception when invalid_datetime_format or datetime_field_overflow or numeric_value_out_of_range then return '{"status":400,"code":"invalid"}';
end $$;

-- Public helpers are denied even to service_role. Product calls only scoped RPCs.
do $$ declare f record; begin
 for f in select oid::regprocedure signature,proname from pg_proc where pronamespace='public'::regnamespace and (proname like 'care_follow_%' or proname in ('care_generate','care_schedule_valid','care_schedule_changed')) loop
  execute format('revoke all on function %s from public,anon,authenticated,service_role',f.signature);
  if f.proname in ('care_follow_list','care_follow_read','care_follow_receipt','care_follow_command') then execute format('grant execute on function %s to authenticated',f.signature); end if;
 end loop;
end $$;
commit;
