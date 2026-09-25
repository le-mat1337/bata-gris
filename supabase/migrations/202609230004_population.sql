-- Clinical aggregates use signed results; technical analytics remains unchanged.
create or replace function public.clinical_population(p_start date, p_end date) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare aggregate_result jsonb;
begin
 if auth.uid() is null then raise exception 'Sesión requerida'; end if;
 if not exists(select 1 from public.doctors where id=auth.uid() and deactivated_at is null) then raise exception 'Cuenta no habilitada'; end if;
 if p_start is null or p_end is null or p_start>=p_end then raise exception 'Rango inválido'; end if;
 with history as (
  select c.id,c.patient_id,c.created_at,
   row_number() over(partition by c.patient_id order by c.created_at,c.id) as visit
  from public.consultations c where c.doctor_id=auth.uid() and c.status='validated'
 ), cohort as (
  select h.*,r.result from history h left join public.clinical_results r on r.consultation_id=h.id
  where h.created_at>=p_start::timestamp at time zone 'America/Argentina/Tucuman'
    and h.created_at<p_end::timestamp at time zone 'America/Argentina/Tucuman'
 ), latest as (
  select distinct on(patient_id) patient_id,created_at from cohort where patient_id is not null order by patient_id,created_at desc,id desc
 ), demographics as (
  select coalesce(p.gender::text,'unknown') gender,
   case when p.birth_date is null or p.birth_date>(l.created_at at time zone 'America/Argentina/Tucuman')::date then null
    else extract(year from age((l.created_at at time zone 'America/Argentina/Tucuman')::date,p.birth_date))::int end age
  from latest l join public.patients p on p.id=l.patient_id and p.doctor_id=auth.uid()
 ), dx as (
  select distinct c.id, d->>'estado' state,
   case when d->'codificacion'->>'estado'='verificado'
     then concat('[Verificado] ',d->'codificacion'->>'sistema',' / ',d->'codificacion'->>'version',' / ',d->'codificacion'->>'codigo')
     when jsonb_typeof(d->'codificacion')='object' then concat('[',d->'codificacion'->>'estado',' / ',d->'codificacion'->>'sistema',' / ',d->'codificacion'->>'version',' / ',d->'codificacion'->>'codigo','] ',lower(regexp_replace(btrim(d->>'descripcion'),'\s+',' ','g')))
     else '[Sin código] '||lower(regexp_replace(btrim(d->>'descripcion'),'\s+',' ','g')) end label
   from cohort c cross join lateral jsonb_array_elements(c.result->'diagnosticos') d where d->>'estado' in ('confirmado','provisional')
 )
 select jsonb_build_object(
  'consultations',(select count(*) from cohort),
  'patients',(select count(*) from latest),
  'anonymous',(select count(*) from cohort where patient_id is null),
  'first',(select count(*) from cohort where patient_id is not null and visit=1),
  'returning',(select count(*) from cohort where patient_id is not null and visit>1),
  'triage',(select coalesce(jsonb_agg(to_jsonb(t) order by label),'[]') from (
   select coalesce(result->'triage'->>'nivel','sin_clasificacion') label,count(*) count from cohort group by 1) t),
  'diagnoses',(select coalesce(jsonb_agg(to_jsonb(t) order by state,label),'[]') from (select state,label,count(*) count from dx group by state,label) t),
  'gender',(select coalesce(jsonb_agg(to_jsonb(t) order by label),'[]') from (select gender label,count(*) count from demographics group by 1) t),
  'age',(select coalesce(jsonb_agg(to_jsonb(t) order by label),'[]') from (
   select case when age is null then 'Desconocida' when age<18 then '0–17' when age<40 then '18–39' when age<65 then '40–64' else '65+' end label,count(*) count from demographics group by 1) t)
 ) into aggregate_result;
 return aggregate_result;
end $$;
revoke all on function public.clinical_population(date,date) from public, anon, service_role;
grant execute on function public.clinical_population(date,date) to authenticated;
