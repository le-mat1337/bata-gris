-- CU-09: direct RPC and API agree on non-BMP text limits; no data rewrite.
begin;
create or replace function public.care_wellbeing_command(p_command jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=public.care_wellbeing_guard(); s public.care_wellbeing_settings; e public.care_wellbeing_entries; prior public.care_wellbeing_operations;
 act text; op uuid; eid uuid; rh bytea; n timestamptz; d date; today date; v integer; payload jsonb; kind_value text;
begin
 if uid is null then return '{"status":404}'; end if;
 if p_command is null or octet_length(p_command::text)>24576 or not coalesce((select extensions.jsonb_matches_schema(schema,p_command) from public.care_wellbeing_contracts where name='command'),false) then return '{"status":400,"code":"invalid"}'; end if;
 -- JS/textarea lengths use UTF-16 units; JSON Schema length counts code points.
 -- Supplement schema validation so direct RPC cannot create unreadable API entries.
 if char_length(p_command->>'text')+(select count(*) from regexp_split_to_table(coalesce(p_command->>'text',''),'') c where ascii(c)>65535)>4000
  or char_length(p_command->'content'->>'activity')+(select count(*) from regexp_split_to_table(coalesce(p_command->'content'->>'activity',''),'') c where ascii(c)>65535)>300 then return '{"status":400,"code":"invalid"}'; end if;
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
commit;
