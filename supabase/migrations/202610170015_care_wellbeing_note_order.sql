-- CU-09: chronological notes, stable private cursor including terminal tombstones.
begin;
create index care_wellbeing_notes_time on public.care_wellbeing_entries(owner_id,created_at desc,id desc) where kind='note' and deleted_at is null;
create or replace function public.care_wellbeing_list(p_kind text,p_to date default null,p_before uuid default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=public.care_wellbeing_guard(); d date; items jsonb; following uuid; z text; cursor_at timestamptz; last_at timestamptz;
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
  if p_before is not null then
   select created_at into cursor_at from public.care_wellbeing_entries where owner_id=uid and id=p_before and kind='note';
   if not found then return '{"status":400,"code":"invalid"}'; end if;
  end if;
  select coalesce(jsonb_agg(public.care_wellbeing_project(e) order by created_at desc,id desc),'[]') into items from
   (select * from public.care_wellbeing_entries where owner_id=uid and kind=p_kind and deleted_at is null and (p_before is null or (created_at,id)<(cursor_at,p_before)) order by created_at desc,id desc limit 20) e;
  last_at:=(items->19->>'createdAt')::timestamptz;
  if jsonb_array_length(items)=20 and exists(select 1 from public.care_wellbeing_entries where owner_id=uid and kind=p_kind and deleted_at is null and (created_at,id)<(last_at,(items->19->>'id')::uuid)) then following:=(items->19->>'id')::uuid; end if;
 end if;
 return jsonb_build_object('status',200,'from',d-6,'to',d,'items',items,'next',following);
end $$;
commit;
