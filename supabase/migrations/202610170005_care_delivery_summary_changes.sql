-- CU07: compare captured source state, retain legacy fingerprints without invalidations.
begin;
create or replace function public.care_summary_source_changes(p_document jsonb) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(
  select 1 from jsonb_array_elements(p_document->'news') n
  join public.care_news current on current.id=(n->>'id')::uuid
  where current.version<>(n->'current'->>'version')::int
 ) or exists(
  select 1 from jsonb_array_elements(p_document->'instructions') i
  join public.care_instructions current on current.id=(i->>'id')::uuid
  where current.version<>(i->'current'->>'version')::int
 ) or exists(
  select 1 from jsonb_array_elements(p_document->'schedules') s
  join public.care_schedules cs on cs.id=(s->>'id')::uuid
  left join lateral public.care_delivery_closure(cs) cl on true
  where cl.at is distinct from (s->>'closedAt')::timestamptz
 ) or exists(
  select 1 from jsonb_array_elements(p_document->'schedules') s
  cross join jsonb_array_elements(s->'occasions') o
  where coalesce((select max(d.version) from public.care_declarations d
    where d.schedule_id=(s->>'id')::uuid and d.key=o->>'key'),0)
    <>coalesce((o->'history'->0->>'version')::int,0)
 )
 or exists(select 1 from jsonb_array_elements(coalesce(p_document->'deliveries','[]')) d where d->'status' is distinct from public.care_delivery_state((d->>'itemId')::uuid))
$$;

create or replace function public.care_summary_fingerprint(p_circle uuid) returns text language sql stable security definer set search_path='' as $$
 select public.care_summary_fingerprint_before_delivery(p_circle)||case when n=0 then '' else ':'||n end
 from (select count(*) n from public.care_delivery_invalidations x join public.care_delivery_items i on i.id=x.item_id join public.care_deliveries d on d.id=i.publication_id where d.circle_id=p_circle) t;
$$;
commit;
