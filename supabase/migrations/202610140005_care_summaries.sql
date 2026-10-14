-- CU-04. Additive. No expansion of CU-01/02/03 or clinical policies.
begin;
create table public.care_news(
 id uuid primary key, circle_id uuid not null references public.care_circles,
 created_by uuid not null references auth.users, name text not null,
 created_at timestamptz not null default clock_timestamp(), version integer not null check(version>0), unique(id,circle_id)
);
create table public.care_news_revisions(
 news_id uuid not null, circle_id uuid not null, version integer not null check(version>0), snapshot jsonb not null,
 primary key(news_id,version), foreign key(news_id,circle_id) references public.care_news(id,circle_id)
);
create table public.care_summary_previews(
 id uuid primary key, circle_id uuid not null references public.care_circles, document jsonb not null,
 created_by uuid not null references auth.users, created_at timestamptz not null default clock_timestamp(),unique(id,circle_id)
);
create table public.care_summaries(
 id uuid primary key, circle_id uuid not null references public.care_circles, version integer not null check(version>0),
 previous_id uuid, document jsonb not null, created_by uuid not null references auth.users, created_at timestamptz not null default clock_timestamp(),
 unique(id,circle_id), unique(circle_id,version), foreign key(previous_id,circle_id) references public.care_summaries(id,circle_id)
);
create table public.care_summary_authorizations(
 id uuid primary key, circle_id uuid not null references public.care_circles, doctor_id uuid not null references public.doctors,
 created_by uuid not null references auth.users, created_at timestamptz not null default clock_timestamp(),unique(id,circle_id)
);
create table public.care_summary_revocations(
 authorization_id uuid primary key, circle_id uuid not null, actor_id uuid not null references auth.users,
 created_at timestamptz not null default clock_timestamp(),
 foreign key(authorization_id,circle_id) references public.care_summary_authorizations(id,circle_id)
);
create table public.care_summary_publications(
 id uuid primary key, circle_id uuid not null references public.care_circles, summary_id uuid not null,
 authorization_id uuid not null, actor_id uuid not null references auth.users, name text not null,
 created_at timestamptz not null default clock_timestamp(), replaces_id uuid unique,
 unique(id,circle_id), unique(summary_id,authorization_id),
 foreign key(summary_id,circle_id) references public.care_summaries(id,circle_id),
 foreign key(authorization_id,circle_id) references public.care_summary_authorizations(id,circle_id),
 foreign key(replaces_id,circle_id) references public.care_summary_publications(id,circle_id)
);
create table public.care_summary_withdrawals(
 publication_id uuid primary key, circle_id uuid not null, actor_id uuid not null references auth.users,
 reason text not null check(length(btrim(reason)) between 1 and 1000),created_at timestamptz not null default clock_timestamp(),
 foreign key(publication_id,circle_id) references public.care_summary_publications(id,circle_id)
);
-- Receipt doubles as technical audit; no health content or raw requests.
create table public.care_summary_operations(
 actor_id uuid not null references auth.users,operation_id uuid not null,circle_id uuid not null references public.care_circles,
 request_hash text not null,action text not null,receipt jsonb not null,created_at timestamptz not null default clock_timestamp(),
 primary key(actor_id,operation_id)
);
create index care_news_circle on public.care_news(circle_id,id);
create index care_summary_circle on public.care_summaries(circle_id,id);
create index care_publication_circle on public.care_summary_publications(circle_id,id);
create index care_authorization_doctor on public.care_summary_authorizations(circle_id,doctor_id);
create function public.care_news_identity() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='UPDATE' and (to_jsonb(new)-'version')=(to_jsonb(old)-'version') and new.version=old.version+1 then return new; end if;
 raise exception 'Immutable news identity' using errcode='23514';
end $$;
-- Administrative projection contains identities/authorizations only, never summaries or diary.
create function public.care_summary_admin_read(p_patient uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare c uuid; h uuid; begin
 select cc.id,p.hospital_id into c,h from public.patients p left join public.care_circles cc on cc.patient_id=p.id where p.id=p_patient;
 if h is null then return null; end if;
 return jsonb_build_object('circleId',c,'doctors',coalesce((select jsonb_agg(jsonb_build_object('id',s.user_id,'name',s.name) order by s.name,s.user_id)
  from public.staff_profiles s join public.doctors d on d.id=s.user_id join public.hospitals hh on hh.id=s.hospital_id
  where s.hospital_id=h and s.role='doctor' and s.deactivated_at is null and d.deactivated_at is null and hh.active and public.care_account_enabled(s.user_id)),'[]'),
  'authorizations',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'doctorId',a.doctor_id,'name',s.name,'at',a.created_at,'revoked',r.authorization_id is not null) order by a.created_at desc)
  from public.care_summary_authorizations a join public.staff_profiles s on s.user_id=a.doctor_id left join public.care_summary_revocations r on r.authorization_id=a.id where a.circle_id=c),'[]'));
end $$;
create function public.care_summary_admin_command(p_actor uuid,p_patient uuid,p_command jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare c uuid; uid uuid:=(p_command->>'doctorId')::uuid; aid uuid:=(p_command->>'id')::uuid; op uuid:=(p_command->>'operationId')::uuid;
 rh text; prior public.care_summary_operations; r jsonb; act text:=p_command->>'action';
begin
 if not public.care_account_enabled(p_actor) then return '{"status":404}'; end if;
 if not public.care_instruction_valid('summary_recipient',p_command) then return '{"status":400,"code":"invalid"}'; end if;
 select id into c from public.care_circles where patient_id=p_patient;
 if c is null then return '{"status":404}'; end if;
 perform public.care_summary_lock(c);
 perform 1 from auth.users where id=uid for share;
 perform 1 from public.staff_profiles where user_id=uid for share;
 perform 1 from public.doctors where id=uid for share;
 perform pg_advisory_xact_lock(hashtextextended(p_actor::text||op::text,4));
 rh:=encode(extensions.digest(p_command::text,'sha256'),'hex');
 select * into prior from public.care_summary_operations where actor_id=p_actor and operation_id=op;
 if found then
  if prior.circle_id<>c or prior.request_hash<>rh then return '{"status":409,"code":"operation_conflict"}'; end if;
  return prior.receipt||'{"replayed":true}'::jsonb;
 end if;
 if act='authorize' then
  if p_command->>'expectedVersion'<>'0' or exists(select 1 from public.care_summary_authorizations where id=aid) then return '{"status":409,"code":"version_conflict"}'; end if;
  if not public.care_summary_doctor(uid,c) then return '{"status":404}'; end if;
  if exists(select 1 from public.care_summary_authorizations a where circle_id=c and doctor_id=uid and not exists(select 1 from public.care_summary_revocations where authorization_id=a.id)) then return '{"status":409,"code":"already_authorized"}'; end if;
  insert into public.care_summary_authorizations(id,circle_id,doctor_id,created_by) values(aid,c,uid,p_actor);
 else
  if not exists(select 1 from public.care_summary_authorizations where id=aid and circle_id=c and doctor_id=uid) then return '{"status":404}'; end if;
  if p_command->>'expectedVersion'<>'1' or exists(select 1 from public.care_summary_revocations where authorization_id=aid) then return '{"status":409,"code":"version_conflict"}'; end if;
  insert into public.care_summary_revocations(authorization_id,circle_id,actor_id) values(aid,c,p_actor);
  insert into public.care_summary_withdrawals(publication_id,circle_id,actor_id,reason)
   select id,c,p_actor,'Autorización administrativa revocada' from public.care_summary_publications where authorization_id=aid on conflict do nothing;
 end if;
 r:=jsonb_build_object('status',200,'id',aid,'version',case when act='authorize' then 1 else 2 end,'replayed',false);
 insert into public.care_summary_operations values(p_actor,op,c,rh,'recipient_'||act,r,clock_timestamp());
 return r;
end $$;
create trigger immutable_identity before update or delete on public.care_news for each row execute function public.care_news_identity();
do $$ declare t text; begin
 foreach t in array array['care_news','care_news_revisions','care_summary_previews','care_summaries','care_summary_authorizations','care_summary_revocations','care_summary_publications','care_summary_withdrawals','care_summary_operations'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public,anon,authenticated,service_role',t);
  if t<>'care_news' then execute format('create trigger immutable_history before update or delete on public.%I for each row execute function public.care_instruction_immutable()',t); end if;
 end loop;
end $$;

create function public.care_news_json(p_id uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',n.id,'circleId',n.circle_id,'creator',jsonb_build_object('id',n.created_by,'name',n.name,'at',n.created_at),'current',r.snapshot)
 from public.care_news n join public.care_news_revisions r on r.news_id=n.id and r.version=n.version where n.id=p_id
$$;
create function public.care_news_read(p_circle uuid,p_id uuid default null,p_cursor uuid default null,p_category text default null,p_from date default null,p_to date default null,p_zone text default 'UTC',p_withdrawn boolean default false)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare items jsonb; last_id uuid; begin
 if not public.care_instruction_access(p_circle) then return null; end if;
 if p_id is not null then
  if not exists(select 1 from public.care_news where id=p_id and circle_id=p_circle) then return null; end if;
  return public.care_news_json(p_id)||jsonb_build_object('history',(select jsonb_agg(snapshot order by version desc) from public.care_news_revisions where news_id=p_id));
 end if;
 if not exists(select 1 from pg_timezone_names where name=p_zone) or (p_from is not null and p_to is not null and p_to<p_from) then return null; end if;
 select coalesce(jsonb_agg(public.care_news_json(id) order by id),'[]') into items from (
  select n.id from public.care_news n join public.care_news_revisions r on r.news_id=n.id and r.version=n.version
  where n.circle_id=p_circle and (p_cursor is null or n.id>p_cursor)
   and (p_category is null or r.snapshot->'content'->>'category'=p_category)
   and (p_withdrawn or not (r.snapshot->>'withdrawn')::boolean)
   and (p_from is null or coalesce((r.snapshot->'content'->>'date')::date,(n.created_at at time zone p_zone)::date)>=p_from)
   and (p_to is null or coalesce((r.snapshot->'content'->>'date')::date,(n.created_at at time zone p_zone)::date)<=p_to)
  order by n.id limit 101
 ) x;
 if jsonb_array_length(items)>100 then items:=items-100; last_id:=(items->-1->>'id')::uuid; end if;
 return jsonb_build_object('items',items,'next',last_id);
end $$;

create function public.care_summary_lock(p_circle uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 perform 1 from public.care_circles where id=p_circle for update;
 perform 1 from public.hospitals where id=(select hospital_id from public.care_circles where id=p_circle) for share;
 perform 1 from auth.users where id=auth.uid() for share;
end $$;
create function public.care_summary_receipt(p_circle uuid,p_operation uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare r jsonb; begin
 if not public.care_instruction_access(p_circle) then return '{"status":404}'; end if;
 select receipt||'{"replayed":true}'::jsonb into r from public.care_summary_operations where actor_id=auth.uid() and circle_id=p_circle and operation_id=p_operation;
 return coalesce(r,'{"status":200,"pending":true}');
end $$;
create function public.care_news_command(p_circle uuid,p_command jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); op uuid; nid uuid; ver int; c jsonb; r jsonb; old public.care_news; nm text; rh text;
 prior public.care_summary_operations; s public.care_schedules; d date; stamp timestamptz; act text:=p_command->>'action';
begin
 if not public.care_instruction_access(p_circle) then return '{"status":404}'; end if;
 if not public.care_instruction_valid('news',p_command) then return '{"status":400,"code":"invalid"}'; end if;
 perform public.care_summary_lock(p_circle);
 if not public.care_instruction_access(p_circle) then return '{"status":404}'; end if;
 op:=(p_command->>'operationId')::uuid; nid:=(p_command->>'newsId')::uuid; ver:=(p_command->>'expectedVersion')::int;
 perform pg_advisory_xact_lock(hashtextextended(uid::text||op::text,4));
 rh:=encode(extensions.digest(p_command::text,'sha256'),'hex');
 select * into prior from public.care_summary_operations where actor_id=uid and operation_id=op;
 if found then
  if prior.circle_id<>p_circle or prior.request_hash<>rh then return '{"status":409,"code":"operation_conflict"}'; end if;
  return prior.receipt||'{"replayed":true}'::jsonb;
 end if;
 select * into old from public.care_news where id=nid;
 if found and old.circle_id<>p_circle then return '{"status":404}'; end if;
 if (act='create' and (old.id is not null or ver<>0)) or (act<>'create' and (old.id is null or old.version<>ver)) then return '{"status":409,"code":"version_conflict"}'; end if;
 if act<>'create' and (select (snapshot->>'withdrawn')::boolean from public.care_news_revisions where news_id=nid and version=ver) then return '{"status":409,"code":"withdrawn"}'; end if;
 if (act='create' and p_command->>'reason' is not null) or (act<>'create' and coalesce(btrim(p_command->>'reason'),'')='') then return '{"status":400,"code":"invalid"}'; end if;
 c:=p_command->'content';
 if act='withdraw' then
  if c<>'null'::jsonb then return '{"status":400,"code":"invalid"}'; end if;
  select snapshot->'content' into c from public.care_news_revisions where news_id=nid and version=ver;
 else
  if c='null'::jsonb or btrim(c->>'text')='' or (c->>'category'='question') is distinct from (c->>'questionState' is not null) then return '{"status":400,"code":"invalid"}'; end if;
  d:=(c->>'date')::date; stamp:=(c->>'at')::timestamptz;
  if c->>'zone' is not null and not exists(select 1 from pg_timezone_names where name=c->>'zone') then return '{"status":400,"code":"invalid"}'; end if;
  if c->>'precision'='unknown' then
   if d is not null or stamp is not null or c->>'zone' is not null then return '{"status":400,"code":"invalid"}'; end if;
  else
   if d is null or d::text<>c->>'date' or d<'1900-01-01' or d>'2199-12-31' or d>(clock_timestamp() at time zone coalesce(c->>'zone','UTC'))::date then return '{"status":400,"code":"invalid"}'; end if;
   if c->>'precision'='day' and stamp is not null then return '{"status":400,"code":"invalid"}'; end if;
   if c->>'precision'='instant' and (stamp is null or c->>'zone' is null or stamp>clock_timestamp() or (stamp at time zone (c->>'zone'))::date<>d) then return '{"status":400,"code":"invalid"}'; end if;
  end if;
  if (c->>'instructionId' is null)<>(c->>'sourceVersion' is null) then return '{"status":400,"code":"invalid"}'; end if;
  if c->>'instructionId' is not null and not exists(select 1 from public.care_instruction_revisions where instruction_id=(c->>'instructionId')::uuid and version=(c->>'sourceVersion')::int and circle_id=p_circle) then return '{"status":404}'; end if;
  if c->>'scheduleId' is null then
   if c->>'key' is not null or c->>'occasionDate' is not null then return '{"status":400,"code":"invalid"}'; end if;
  else
   select * into s from public.care_schedules where id=(c->>'scheduleId')::uuid and circle_id=p_circle and instruction_id=(c->>'instructionId')::uuid and source_version=(c->>'sourceVersion')::int;
   if not found or c->>'key' is null or c->>'occasionDate' is null then return '{"status":404}'; end if;
   if not exists(select 1 from jsonb_array_elements(public.care_follow_occasions(s,(c->>'occasionDate')::date,(c->>'occasionDate')::date)) o where o->>'key'=c->>'key') then return '{"status":404}'; end if;
  end if;
 end if;
 select name into nm from public.care_profiles where user_id=uid;
 if act='create' then insert into public.care_news values(nid,p_circle,uid,nm,clock_timestamp(),1);
 else update public.care_news set version=version+1 where id=nid; end if;
 insert into public.care_news_revisions values(nid,p_circle,ver+1,jsonb_build_object('version',ver+1,'content',c,'withdrawn',act='withdraw','reason',p_command->'reason','author',jsonb_build_object('id',uid,'name',nm,'at',clock_timestamp())));
 r:=jsonb_build_object('status',200,'id',nid,'version',ver+1,'replayed',false);
 insert into public.care_summary_operations values(uid,op,p_circle,rh,'news_'||act,r,clock_timestamp());
 return r;
exception when invalid_datetime_format or datetime_field_overflow or numeric_value_out_of_range then return '{"status":400,"code":"invalid"}';
end $$;

create function public.care_summary_doctor(p_doctor uuid,p_circle uuid) returns boolean language sql stable security definer set search_path='' as $$
 select public.care_account_enabled(p_doctor) and exists(
  select 1 from public.care_circles c join public.patients p on p.id=c.patient_id and p.hospital_id=c.hospital_id
  join public.hospitals h on h.id=c.hospital_id and h.active
  join public.staff_profiles s on s.hospital_id=h.id and s.user_id=p_doctor and s.role='doctor' and s.deactivated_at is null
  join public.doctors d on d.id=s.user_id and d.deactivated_at is null where c.id=p_circle)
$$;
create function public.care_summary_fingerprint(p_circle uuid) returns text language sql stable security definer set search_path='' as $$
 select encode(extensions.digest(jsonb_build_array(
  (select coalesce(sum(version),0) from public.care_news where circle_id=p_circle),
  (select coalesce(sum(version),0) from public.care_instructions where circle_id=p_circle),
  (select count(*) from public.care_schedules where circle_id=p_circle),
  (select count(*) from public.care_schedule_closures cl join public.care_schedules s on s.id=cl.schedule_id where s.circle_id=p_circle),
  (select count(*) from public.care_declarations d join public.care_schedules s on s.id=d.schedule_id where s.circle_id=p_circle)
 )::text,'sha256'),'hex')
$$;

-- One PostgreSQL statement snapshot throughout; test clock is PRIVATE and never a public RPC parameter.
create function public.care_summary_compose(p_circle uuid,p_period jsonb,p_cutoff timestamptz) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare lo date; hi date; today date; z text:=p_period->>'zone'; s public.care_schedules; chunk date; items jsonb; o jsonb;
 schedules jsonb:='[]'; instructions jsonb; notes jsonb; doc jsonb; qty int:=0; applicable int:=0; done int:=0; not_done int:=0; missing int:=0; pending int:=0; cancelled int:=0; cancelled_result int:=0;
begin
 if not exists(select 1 from pg_timezone_names where name=z) then raise exception 'Invalid period' using errcode='22023'; end if;
 today:=(p_cutoff at time zone z)::date;
 case p_period->>'preset'
 when 'seven' then lo:=today-6; hi:=today;
 when 'thirty' then lo:=today-29; hi:=today;
 when 'previous_month' then hi:=date_trunc('month',today)::date-1; lo:=date_trunc('month',hi)::date;
 when 'custom' then lo:=(p_period->>'from')::date; hi:=(p_period->>'to')::date;
 else raise exception 'Invalid period' using errcode='22023'; end case;
 if lo is null or hi is null or hi<lo or hi-lo>92 or lo<'1900-01-01' or hi>'2199-12-31' or hi>today or
 (p_period->>'preset'='custom' and (lo::text<>p_period->>'from' or hi::text<>p_period->>'to')) or
 (p_period->>'preset'<>'custom' and (p_period->>'from' is not null or p_period->>'to' is not null)) then raise exception 'Invalid period' using errcode='22023'; end if;
 if (select count(*) from public.care_instructions where circle_id=p_circle)>500 or
 (select count(*) from public.care_instruction_revisions where circle_id=p_circle)>3000 or
 (select count(*) from public.care_schedules where circle_id=p_circle and (config->>'start')::date<=hi and coalesce((config->>'end')::date,hi)>=lo)>1000 then raise exception 'Volume exceeded' using errcode='54000'; end if;
 for s in select * from public.care_schedules where circle_id=p_circle and (config->>'start')::date<=hi and coalesce((config->>'end')::date,hi)>=lo order by id loop
  items:='[]'; chunk:=lo;
  while chunk<=hi loop
   items:=items||public.care_follow_occasions(s,chunk,least(chunk+30,hi)); chunk:=chunk+31;
  end loop;
  qty:=qty+jsonb_array_length(items);
  if qty>20000 then raise exception 'Volume exceeded' using errcode='54000'; end if;
  for o in select value from jsonb_array_elements(items) loop
   if (o->>'cancelled')::boolean then
    cancelled:=cancelled+1; if o->'history'->0->>'outcome' is not null then cancelled_result:=cancelled_result+1; end if;
   else
    applicable:=applicable+1;
    if o->'history'->0->>'outcome'='done' then done:=done+1;
    elsif o->'history'->0->>'outcome'='not_done' then not_done:=not_done+1;
    elsif (case when o->>'at' is not null then (o->>'at')::timestamptz<=p_cutoff else (o->>'date')::date<(p_cutoff at time zone (s.config->>'zone'))::date end) then missing:=missing+1;
    else pending:=pending+1; end if;
   end if;
  end loop;
  schedules:=schedules||jsonb_build_array(jsonb_build_object('id',s.id,'instructionId',s.instruction_id,'sourceVersion',s.source_version,'config',s.config,
   'source',(select snapshot||'{"attachment":null}' from public.care_instruction_revisions where instruction_id=s.instruction_id and version=s.source_version),
   'createdAt',s.created_at,'name',s.name,'closedAt',(select at from public.care_schedule_closures where schedule_id=s.id),
   'reason',(select reason from public.care_schedule_closures where schedule_id=s.id),'occasions',items));
 end loop;
 -- Registered revision intervals, declared retrospective dates, exact schedule sources and current state.
 with revisions as (
  select r.*, (snapshot->'reviewer'->>'at')::timestamptz at time zone z as recorded,
   lead((snapshot->'reviewer'->>'at')::timestamptz at time zone z) over(partition by instruction_id order by version) as next_at
  from public.care_instruction_revisions r where circle_id=p_circle
 ), relevant as (
  select * from revisions r where (recorded::date<=hi and (next_at is null or next_at::date>=lo))
   or (coalesce((snapshot->'content'->'medication'->>'startDate')::date,(snapshot->'content'->>'indicationDate')::date) <=hi
       and coalesce((snapshot->'content'->'medication'->>'endDate')::date,hi)>=lo)
   or exists(select 1 from jsonb_array_elements(schedules) ss where (ss->>'instructionId')::uuid=r.instruction_id and (ss->>'sourceVersion')::int=r.version)
 )
 select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'creator',jsonb_build_object('id',i.created_by,'name',i.created_name,'at',i.created_at),
  'current',cur.snapshot||'{"attachment":null}',
  'revisions',coalesce((select jsonb_agg(snapshot||'{"attachment":null}' order by version) from relevant where instruction_id=i.id),'[]'),
  'neverOrganized',not exists(select 1 from public.care_schedules where instruction_id=i.id),
  'retrospective',(i.created_at at time zone z)::date>hi) order by i.created_at,i.id),'[]') into instructions
 from public.care_instructions i join public.care_instruction_revisions cur on cur.instruction_id=i.id and cur.version=i.version
 where i.circle_id=p_circle and (cur.snapshot->>'state'='active' or exists(select 1 from relevant where instruction_id=i.id));
 with n as (
  select nn.id,nn.created_at,r.snapshot->'content' c from public.care_news nn join public.care_news_revisions r on r.news_id=nn.id and r.version=nn.version
  where nn.circle_id=p_circle and not (r.snapshot->>'withdrawn')::boolean
 ), selected as (
  select *,case when c->>'date' is null then 'unknown' else 'period' end as section from n
   where coalesce((c->>'date')::date,(created_at at time zone z)::date) between lo and hi
  union all select *,'older_question' from n where (p_period->>'olderQuestions')::boolean and c->>'questionState'='pending'
   and coalesce((c->>'date')::date,(created_at at time zone z)::date)<lo
 ) select coalesce(jsonb_agg(public.care_news_json(id)||jsonb_build_object('section',section) order by coalesce(c->>'date',created_at::text),id),'[]') into notes from selected;
 if jsonb_array_length(notes)>500 then raise exception 'Volume exceeded' using errcode='54000'; end if;
 doc:=jsonb_build_object('contract','care-summary.v1','patient',(select jsonb_build_object('id',p.id,'name',p.full_name,'hospitalId',h.id,'hospitalName',h.name) from public.care_circles c join public.patients p on p.id=c.patient_id join public.hospitals h on h.id=c.hospital_id where c.id=p_circle),
  'period',jsonb_build_object('from',lo,'to',hi,'zone',z,'olderQuestions',(p_period->>'olderQuestions')::boolean),'cutoff',p_cutoff,'generatedAt',p_cutoff,
  'preparedBy',(select jsonb_build_object('id',user_id,'name',name,'at',p_cutoff) from public.care_profiles where user_id=auth.uid()),
  'fingerprint',public.care_summary_fingerprint(p_circle),'instructions',instructions,'schedules',schedules,'news',notes,
  'counts',jsonb_build_object('applicable',applicable,'done',done,'notDone',not_done,'missing',missing,'pending',pending,'cancelled',cancelled,'cancelledWithResult',cancelled_result),
  'selection',jsonb_build_object('eligible',jsonb_array_length(notes),'included',jsonb_array_length(notes),'excluded',0));
 if octet_length(doc::text)>4194304 then raise exception 'Volume exceeded' using errcode='54000'; end if;
 return doc;
end $$;

create function public.care_summary_command(p_circle uuid,p_command jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); op uuid; rid uuid; act text:=p_command->>'action'; rh text; prior public.care_summary_operations;
 doc jsonb; preview public.care_summary_previews; summary public.care_summaries; a public.care_summary_authorizations; pub public.care_summary_publications;
 r jsonb; ver int:=1; nm text; selected jsonb; previous uuid; replaces uuid;
begin
 if not public.care_instruction_access(p_circle) then return '{"status":404}'; end if;
 if not public.care_instruction_valid('summary_command',p_command) then return '{"status":400,"code":"invalid"}'; end if;
 perform public.care_summary_lock(p_circle);
 if not public.care_instruction_access(p_circle) then return '{"status":404}'; end if;
 op:=(p_command->>'operationId')::uuid; rid:=(p_command->>'id')::uuid;
 perform pg_advisory_xact_lock(hashtextextended(uid::text||op::text,4));
 rh:=encode(extensions.digest(p_command::text,'sha256'),'hex');
 select * into prior from public.care_summary_operations where actor_id=uid and operation_id=op;
 if found then
  if prior.circle_id<>p_circle or prior.request_hash<>rh then return '{"status":409,"code":"operation_conflict"}'; end if;
  return prior.receipt||'{"replayed":true}'::jsonb;
 end if;
 select name into nm from public.care_profiles where user_id=uid;
 if act='preview' then
  if exists(select 1 from public.care_summary_previews where id=rid) then return '{"status":409,"code":"version_conflict"}'; end if;
  doc:=public.care_summary_compose(p_circle,p_command->'period',clock_timestamp());
  insert into public.care_summary_previews(id,circle_id,document,created_by) values(rid,p_circle,doc,uid);
 elsif act='save' then
  if exists(select 1 from public.care_summaries where id=rid) then return '{"status":409,"code":"version_conflict"}'; end if;
  select * into preview from public.care_summary_previews where id=(p_command->>'previewId')::uuid and circle_id=p_circle;
  if not found then return '{"status":404}'; end if;
  if preview.created_at<clock_timestamp()-interval '24 hours' then return '{"status":409,"code":"preview_expired"}'; end if;
  doc:=preview.document; selected:=p_command->'selected'; previous:=(p_command->>'previousId')::uuid;
  if (select count(distinct value) from jsonb_array_elements_text(selected))<>jsonb_array_length(selected) or exists(
   select 1 from jsonb_array_elements_text(selected) sel where not exists(select 1 from jsonb_array_elements(doc->'news') n where n->>'id'=sel.value)) then return '{"status":400,"code":"invalid_selection"}'; end if;
  if previous is not null and not exists(select 1 from public.care_summaries where id=previous and circle_id=p_circle and document->'period'=doc->'period') then return '{"status":409,"code":"previous_period"}'; end if;
  doc:=jsonb_set(doc,'{news}',coalesce((select jsonb_agg(n order by ord) from jsonb_array_elements(doc->'news') with ordinality t(n,ord) where selected @> jsonb_build_array(n->>'id')),'[]'));
  doc:=jsonb_set(doc,'{selection}',jsonb_build_object('eligible',(doc->'selection'->>'eligible')::int,'included',jsonb_array_length(selected),'excluded',(doc->'selection'->>'eligible')::int-jsonb_array_length(selected)));
  doc:=jsonb_set(doc,'{preparedBy}',jsonb_build_object('id',uid,'name',nm,'at',clock_timestamp()));
  select coalesce(max(version),0)+1 into ver from public.care_summaries where circle_id=p_circle;
  insert into public.care_summaries(id,circle_id,version,previous_id,document,created_by) values(rid,p_circle,ver,previous,doc,uid);
 elsif act='publish' then
  select * into summary from public.care_summaries where id=(p_command->>'summaryId')::uuid and circle_id=p_circle;
  if not found then return '{"status":404}'; end if;
  select * into a from public.care_summary_authorizations where id=(p_command->>'authorizationId')::uuid and circle_id=p_circle;
  if not found then return '{"status":404}'; end if;
  perform 1 from auth.users where id=a.doctor_id for share;
  perform 1 from public.staff_profiles where user_id=a.doctor_id for share;
  perform 1 from public.doctors where id=a.doctor_id for share;
  if not public.care_summary_doctor(a.doctor_id,p_circle) or exists(select 1 from public.care_summary_revocations where authorization_id=a.id) then return '{"status":404}'; end if;
  if exists(select 1 from public.care_summary_publications where id=rid or (summary_id=summary.id and authorization_id=a.id)) then return '{"status":409,"code":"already_published"}'; end if;
  replaces:=(p_command->>'replacesId')::uuid;
  if replaces is not null then
   select * into pub from public.care_summary_publications where id=replaces and circle_id=p_circle;
   if not found or pub.authorization_id<>a.id or pub.summary_id=summary.id or exists(select 1 from public.care_summary_withdrawals where publication_id=replaces) or exists(select 1 from public.care_summary_publications where replaces_id=replaces) then return '{"status":409,"code":"version_conflict"}'; end if;
  end if;
  insert into public.care_summary_publications(id,circle_id,summary_id,authorization_id,actor_id,name,replaces_id) values(rid,p_circle,summary.id,a.id,uid,nm,replaces);
 elsif act='withdraw' then
  if not exists(select 1 from public.care_summary_publications where id=rid and circle_id=p_circle) then return '{"status":404}'; end if;
  if exists(select 1 from public.care_summary_withdrawals where publication_id=rid) then return '{"status":409,"code":"version_conflict"}'; end if;
  if btrim(p_command->>'reason')='' then return '{"status":400,"code":"invalid"}'; end if;
  insert into public.care_summary_withdrawals(publication_id,circle_id,actor_id,reason) values(rid,p_circle,uid,p_command->>'reason'); ver:=2;
 end if;
 r:=jsonb_build_object('status',200,'id',rid,'version',ver,'replayed',false);
 insert into public.care_summary_operations values(uid,op,p_circle,rh,act,r,clock_timestamp());
 return r;
exception when invalid_datetime_format or datetime_field_overflow or invalid_parameter_value then return '{"status":400,"code":"period_invalid"}';
 when program_limit_exceeded then return '{"status":413,"code":"volume_limit"}';
end $$;

create function public.care_summary_read(p_circle uuid,p_id uuid,p_preview boolean default false) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare d jsonb; v int; prev uuid; saved timestamptz; begin
 if not public.care_instruction_access(p_circle) then return null; end if;
 if p_preview then
  select document,0,null::uuid,null::timestamptz into d,v,prev,saved from public.care_summary_previews where id=p_id and circle_id=p_circle;
 else
  select document,version,previous_id,created_at into d,v,prev,saved from public.care_summaries where id=p_id and circle_id=p_circle;
 end if;
 if d is null then return null; end if;
 return jsonb_build_object('id',p_id,'version',v,'previousId',prev,'document',d,'savedAt',saved,'hasChanges',d->>'fingerprint'<>public.care_summary_fingerprint(p_circle));
end $$;
create function public.care_summary_publication_meta(p_circle uuid,p_doctor uuid default null) returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'summaryId',p.summary_id,'version',s.version,'name',p.name,'at',p.created_at,'recipient',sp.name,'authorizationId',a.id,
  'state',case when w.publication_id is not null then 'withdrawn' when exists(select 1 from public.care_summary_publications where replaces_id=p.id) then 'replaced' else 'active' end,
  'replacesId',p.replaces_id,'affected',exists(select 1 from jsonb_array_elements(s.document->'news') n join public.care_news nn on nn.id=(n->>'id')::uuid where nn.version<>(n->'current'->>'version')::int)) order by p.created_at desc,p.id),'[]')
 from public.care_summary_publications p join public.care_summaries s on s.id=p.summary_id
 join public.care_summary_authorizations a on a.id=p.authorization_id join public.staff_profiles sp on sp.user_id=a.doctor_id
 left join public.care_summary_withdrawals w on w.publication_id=p.id
 where p.circle_id=p_circle and (p_doctor is null or (a.doctor_id=p_doctor and not exists(select 1 from public.care_summary_revocations where authorization_id=a.id)))
$$;
create function public.care_summary_list(p_circle uuid,p_cursor uuid default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare items jsonb; last_id uuid; begin
 if not public.care_instruction_access(p_circle) then return null; end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'version',version,'previousId',previous_id,'from',document->'period'->'from','to',document->'period'->'to','name',document->'preparedBy'->'name','at',created_at) order by id),'[]') into items
 from (select * from public.care_summaries where circle_id=p_circle and (p_cursor is null or id>p_cursor) order by id limit 101) ss;
 if jsonb_array_length(items)>100 then items:=items-100; last_id:=(items->-1->>'id')::uuid; end if;
 return jsonb_build_object('summaries',items,'publications',public.care_summary_publication_meta(p_circle),
  'recipients',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'name',s.name) order by s.name,a.id)
   from public.care_summary_authorizations a join public.staff_profiles s on s.user_id=a.doctor_id where a.circle_id=p_circle
   and public.care_summary_doctor(a.doctor_id,p_circle) and not exists(select 1 from public.care_summary_revocations where authorization_id=a.id)),'[]'),'next',last_id);
end $$;
-- Ordinary medical session, explicit current patient scope as well as directed publication.
create function public.care_summary_medical_read(p_patient uuid,p_publication uuid default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare c uuid; d jsonb; p public.care_summary_publications; s public.care_summaries; begin
 select cc.id into c from public.care_circles cc join public.patients pp on pp.id=cc.patient_id and pp.hospital_id=public.current_hospital()
 where pp.id=p_patient and public.clinical_active();
 if c is null or not public.care_summary_doctor(auth.uid(),c) or not exists(select 1 from public.care_summary_authorizations a where circle_id=c and doctor_id=auth.uid() and not exists(select 1 from public.care_summary_revocations where authorization_id=a.id)) then return null; end if;
 if p_publication is null then return jsonb_build_object('publications',public.care_summary_publication_meta(c,auth.uid())); end if;
 select pp.* into p from public.care_summary_publications pp join public.care_summary_authorizations a on a.id=pp.authorization_id
 where pp.id=p_publication and pp.circle_id=c and a.doctor_id=auth.uid() and not exists(select 1 from public.care_summary_revocations where authorization_id=a.id)
 and not exists(select 1 from public.care_summary_withdrawals where publication_id=pp.id);
 if not found then return null; end if;
 select * into s from public.care_summaries where id=p.summary_id;
 return jsonb_build_object('id',s.id,'version',s.version,'previousId',s.previous_id,'document',s.document,'savedAt',s.created_at,'hasChanges',s.document->>'fingerprint'<>public.care_summary_fingerprint(c));
end $$;

do $$ declare f record; begin
 for f in select oid::regprocedure signature,proname from pg_proc where pronamespace='public'::regnamespace and (proname like 'care_summary_%' or proname like 'care_news_%') loop
  execute format('revoke all on function %s from public,anon,authenticated,service_role',f.signature);
  if f.proname in ('care_news_read','care_news_command','care_summary_receipt','care_summary_command','care_summary_read','care_summary_list','care_summary_medical_read') then execute format('grant execute on function %s to authenticated',f.signature); end if;
  if f.proname in ('care_summary_admin_read','care_summary_admin_command') then execute format('grant execute on function %s to service_role',f.signature); end if;
 end loop;
end $$;
commit;
