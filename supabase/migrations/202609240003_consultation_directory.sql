-- A single snapshot for counts and page; session RLS applies to both relations.
create index if not exists idx_consultations_doctor_registered
  on public.consultations (doctor_id, created_at desc, id desc);
create function public.consultation_directory(
  p_query text default '', p_status text default null,
  p_from date default null, p_to date default null, p_timezone text default 'UTC',
  p_sort text default 'latest', p_page integer default 1
) returns jsonb language sql stable security invoker set search_path = public as $$
  with matching as materialized (
    select c.id, c.created_at, c.status, c.follow_up_required, c.follow_up_date,
      case when p.id is null then null else jsonb_build_object(
        'full_name', coalesce(nullif(trim(concat_ws(' ', p.first_name, p.last_name)), ''), p.full_name),
        'dni', p.dni) end as patient
    from public.consultations c left join public.patients p on p.id = c.patient_id
    where c.doctor_id = auth.uid()
      and (p_from is null or c.created_at >= (p_from::timestamp at time zone p_timezone))
      and (p_to is null or c.created_at < ((p_to + 1)::timestamp at time zone p_timezone))
      and (p_query = '' or strpos(lower(coalesce(p.full_name, '')), lower(p_query)) > 0
        or strpos(lower(coalesce(p.first_name, '')), lower(p_query)) > 0
        or strpos(lower(coalesce(p.last_name, '')), lower(p_query)) > 0
        or strpos(lower(coalesce(p.dni, '')), lower(p_query)) > 0)
  ), filtered as (
    select * from matching where p_status is null or status::text = p_status
      or (p_status = 'pending' and status::text in ('draft','summarized','ai_generated','transcribed'))
  ), totals as (
    select count(*) as total from filtered
  ), pagination as (
    select total, least(greatest(p_page, 1), greatest(1, ceil(total / 10.0)::integer)) as page from totals
  ), entries as (
    select * from filtered
    order by case when p_sort = 'oldest' then created_at end asc,
      case when p_sort = 'oldest' then id end asc,
      created_at desc, id desc
    limit 10 offset (select (page - 1) * 10 from pagination)
  )
  select jsonb_build_object(
    'counts', (select jsonb_build_object('all', count(*),
      'validated', count(*) filter (where status = 'validated'),
      'pending', count(*) filter (where status::text in ('draft','summarized','ai_generated','transcribed'))) from matching),
    'total', (select total from pagination), 'page', (select page from pagination),
    'rows', coalesce((select jsonb_agg(to_jsonb(entries)) from entries), '[]'::jsonb));
$$;
revoke all on function public.consultation_directory(text,text,date,date,text,text,integer) from public, anon, service_role;
grant execute on function public.consultation_directory(text,text,date,date,text,text,integer) to authenticated;
