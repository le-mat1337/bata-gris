-- Directorio: agregados mínimos, conteos únicos y keyset antes del límite.
-- Invoker conserva RLS; nunca recibe doctor_id. No modifica datos de negocio.
create index if not exists idx_consultations_patient_followup
  on public.consultations (doctor_id, patient_id, follow_up_date, id)
  where follow_up_required = true;

create or replace function public.patient_directory(
  p_query text, p_filter text, p_sort text, p_day date, p_before timestamptz,
  p_pending text[], p_cursor jsonb default null
) returns jsonb language sql stable security invoker set search_path = public as $$
with own as materialized (
  select id, full_name, first_name, last_name, dni, birth_date, age,
    coverage, coverage_status, created_at
  from public.patients where doctor_id = auth.uid()
), counts as (
  select patient_id, count(*) filter (where status::text = any(p_pending)) as pending_count,
    bool_or(follow_up_required = true and follow_up_date >= p_day) as has_followup
  from public.consultations where doctor_id = auth.uid() and created_at <= p_before
  group by patient_id
), latest as (
  select distinct on (patient_id) patient_id, id, created_at, status
  from public.consultations where doctor_id = auth.uid() and created_at <= p_before
  order by patient_id, created_at desc, id desc
), filtered as materialized (
  select p.*, coalesce(c.pending_count,0) as pending_count,
    case when l.id is not null then jsonb_build_object('id',l.id,'created_at',l.created_at,'status',l.status) end as latest,
    case when p_sort = 'recent' then p.created_at else l.created_at end as sort_date,
    nullif(lower(btrim(coalesce(p.full_name, concat_ws(' ',p.first_name,p.last_name)))), '') collate "C" as sort_name
  from own p left join counts c on c.patient_id = p.id left join latest l on l.patient_id = p.id
  where p.created_at <= p_before
    and (p_filter = 'all' or (p_filter = 'pending' and c.pending_count > 0)
      or (p_filter = 'followup' and c.has_followup))
    and (p_query = '' or strpos(lower(coalesce(p.full_name,'')),lower(p_query)) > 0
      or strpos(lower(coalesce(p.first_name,'')),lower(p_query)) > 0
      or strpos(lower(coalesce(p.last_name,'')),lower(p_query)) > 0
      or strpos(lower(coalesce(p.dni,'')),lower(p_query)) > 0)
), page as (
  select * from filtered f where p_cursor is null or
    case when p_sort = 'name' then
      ((p_cursor->>'name') is not null and (f.sort_name > (p_cursor->>'name') collate "C" or f.sort_name is null))
      or (f.sort_name is not distinct from (p_cursor->>'name') collate "C" and f.id > (p_cursor->>'id')::uuid)
    else
      ((p_cursor->>'date') is not null and (f.sort_date < (p_cursor->>'date')::timestamptz or f.sort_date is null))
      or (f.sort_date is not distinct from (p_cursor->>'date')::timestamptz and f.id > (p_cursor->>'id')::uuid)
    end
  order by case when p_sort = 'name' then sort_name end collate "C" asc nulls last,
    case when p_sort <> 'name' then sort_date end desc nulls last, id asc
  limit 11
)
select jsonb_build_object('total', (select count(*) from own),
  'filtered', (select count(*) from filtered),
  'patients', coalesce((select jsonb_agg(to_jsonb(page) order by
    case when p_sort = 'name' then sort_name end collate "C" asc nulls last,
    case when p_sort <> 'name' then sort_date end desc nulls last, id asc) from page),'[]'::jsonb));
$$;
revoke all on function public.patient_directory(text,text,text,date,timestamptz,text[],jsonb) from public;
grant execute on function public.patient_directory(text,text,text,date,timestamptz,text[],jsonb) to authenticated;
