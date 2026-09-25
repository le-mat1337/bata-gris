-- Catalog generated from lib/consultations/specialties.ts; no historical text is rewritten.
create table public.referral_specialties(name text primary key, position integer not null unique);
insert into public.referral_specialties(name,position) values
('Alergia e Inmunología',0),
('Anatomía Patológica',1),
('Anestesiología',2),
('Angiología General y Hemodinamia',3),
('Cardiología',4),
('Cardiología Infantil',5),
('Cirugía General',6),
('Cirugía Cardiovascular',7),
('Cirugía de Cabeza y Cuello',8),
('Cirugía de Tórax (Cirugía Torácica)',9),
('Cirugía Infantil (Cirugía Pediátrica)',10),
('Cirugía Plástica y Reparadora',11),
('Cirugía Vascular Periférica',12),
('Clínica Médica',13),
('Coloproctología',14),
('Dermatología',15),
('Diagnóstico por Imágenes',16),
('Endocrinología',17),
('Endocrinología Infantil',18),
('Farmacología Clínica',19),
('Fisiatría (Medicina Física y Rehabilitación)',20),
('Gastroenterología',21),
('Gastroenterología Infantil',22),
('Genética Médica',23),
('Geriatría',24),
('Ginecología',25),
('Hematología',26),
('Hematología Infantil',27),
('Hemoterapia e Inmunohematología',28),
('Infectología',29),
('Infectología Infantil',30),
('Medicina del Deporte',31),
('Medicina General y/o Medicina de Familia',32),
('Medicina Legal',33),
('Medicina Nuclear',34),
('Medicina del Trabajo',35),
('Nefrología',36),
('Nefrología Infantil',37),
('Neonatología',38),
('Neumonología',39),
('Neumonología Infantil',40),
('Neurocirugía',41),
('Neurología',42),
('Neurología Infantil',43),
('Nutrición',44),
('Obstetricia',45),
('Oftalmología',46),
('Oncología',47),
('Oncología Infantil',48),
('Ortopedia y Traumatología',49),
('Otorrinolaringología',50),
('Pediatría',51),
('Psiquiatría',52),
('Psiquiatría Infanto Juvenil',53),
('Radioterapia o Terapia Radiante',54),
('Reumatología',55),
('Reumatología Infantil',56),
('Terapia Intensiva',57),
('Terapia Intensiva Infantil',58),
('Tocoginecología',59),
('Toxicología',60),
('Urología',61),
('OTRA',62);
alter table public.referral_specialties enable row level security;
grant select on public.referral_specialties to authenticated;
create policy read_specialties on public.referral_specialties for select to authenticated using(true);
create function public.specialty_normalized(value text) returns text language sql immutable set search_path='' as $$
 select lower(btrim(regexp_replace(translate(normalize(value,NFC),'ÁÉÍÓÚÜÑáéíóúüñ','AEIOUUNaeiouun'), '\s+', ' ', 'g')));
$$;
create function public.specialty_guard() returns trigger language plpgsql set search_path='' as $$
begin
 if TG_OP='UPDATE' then
  if new.interconsultation_specialty is not distinct from old.interconsultation_specialty then return new; end if;
 end if;
 if new.interconsultation_specialty is not null and not exists(select 1 from public.referral_specialties where name=new.interconsultation_specialty) then raise exception 'Especialidad fuera del catálogo' using errcode='23514'; end if;
 return new;
end $$;
create trigger specialty_catalog before insert or update of interconsultation_specialty on public.consultations for each row execute function public.specialty_guard();
alter table public.clinical_population_preferences drop constraint clinical_population_preferences_enabled_check;
alter table public.clinical_population_preferences add constraint clinical_population_preferences_enabled_check check(jsonb_typeof(enabled)='array' and jsonb_array_length(enabled)<=9 and enabled <@ '["cohorte","visitas","triage","diagnosticos","genero","edad","cobertura","seguimientos","derivaciones"]'::jsonb);
-- Shared cohort for every aggregate and drill-down; invoker + explicit owner + RLS.
create function public.metrics_cohort(p_start date,p_end date)
returns table(id uuid,patient_id uuid,created_at timestamptz,result jsonb,follow_up_required boolean,follow_up_date date,decision text,specialty text,birth_date date,coverage text,gender text)
language sql stable security invoker set search_path='' as $$
 select c.id,c.patient_id,c.created_at,
 r.result,
 c.follow_up_required,c.follow_up_date,c.interconsultation_decision::text,
 coalesce(s.name,case when nullif(btrim(c.interconsultation_specialty),'') is null then 'Sin especificar' else c.interconsultation_specialty||' (histórica, pendiente de normalización)' end),
 p.birth_date,case when p.coverage_status='without_coverage' then 'Sin cobertura'
 when p.coverage_status='with_coverage' or nullif(btrim(p.coverage),'') is not null then 'Con cobertura' else 'No informada' end,p.gender::text
 from public.consultations c
 left join public.clinical_results r on r.consultation_id=c.id and r.doctor_id=auth.uid()
 left join public.patients p on p.id=c.patient_id and p.doctor_id=auth.uid()
 left join public.referral_specialties s on public.specialty_normalized(s.name)=public.specialty_normalized(c.interconsultation_specialty)
 where c.doctor_id=auth.uid() and c.status='validated' and public.clinical_active()
 and (p_start is null or c.created_at>=p_start::timestamp at time zone 'America/Argentina/Tucuman')
 and (p_end is null or c.created_at<p_end::timestamp at time zone 'America/Argentina/Tucuman');
$$;
create function public.metrics_diagnosis_key(d jsonb) returns text language sql immutable set search_path='' as $$
 select case when d->'codificacion'->>'estado'='verificado' then
 jsonb_build_array('verificado',d->'codificacion'->>'sistema',d->'codificacion'->>'version',d->'codificacion'->>'codigo')::text
 else jsonb_build_array(coalesce(d->'codificacion'->>'estado','sin_codigo'),lower(btrim(regexp_replace(d->'codificacion'->>'sistema','\s+',' ','g'))),lower(btrim(regexp_replace(d->'codificacion'->>'version','\s+',' ','g'))),lower(btrim(regexp_replace(d->'codificacion'->>'codigo','\s+',' ','g'))),lower(btrim(regexp_replace(d->>'descripcion','\s+',' ','g'))))::text end;
$$;
create function public.metrics_block(p_start date,p_end date,p_block text,p_state text default 'confirmado') returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare answer jsonb;
begin
 if auth.uid() is null or not public.clinical_active() then raise exception 'Sesión requerida'; end if;
 if p_start>=p_end or p_state not in ('confirmado','provisional') or p_block not in ('cohorte','diagnosticos','triage','seguimientos','derivaciones','edad','cobertura','genero','visitas') then raise exception 'Solicitud inválida'; end if;
 with cohort as materialized(select * from public.metrics_cohort(p_start,p_end)),
 latest as(select distinct on(patient_id) * from cohort where patient_id is not null order by patient_id,created_at desc,id desc),
 dx as(select c.id,c.patient_id,d,public.metrics_diagnosis_key(d) key from cohort c cross join lateral jsonb_array_elements(c.result->'diagnosticos') d where d->>'estado'=p_state),
 rows as(
 select key,min(btrim(d->>'descripcion')||' · '||case when d->'codificacion'->>'estado'='verificado' then 'Verificado: '|| (d->'codificacion'->>'sistema')||' / '||(d->'codificacion'->>'version')||' / '||(d->'codificacion'->>'codigo')
 when jsonb_typeof(d->'codificacion')='object' then 'Código manual ('||(d->'codificacion'->>'estado')||'): '||(d->'codificacion'->>'sistema')||' / '||(d->'codificacion'->>'version')||' / '||(d->'codificacion'->>'codigo') else 'Sin código' end) label,count(distinct patient_id) count
 from dx where patient_id is not null and p_block='diagnosticos' group by key
 union all select result->'triage'->>'nivel',result->'triage'->>'nivel',count(*) from cohort where p_block='triage' and result->'triage'->>'nivel' is not null group by 1
 union all select label,label,count(*) from (select case when follow_up_required then 'Indicado' when follow_up_required=false then 'No requerido' else 'Sin informar' end label from cohort) t where p_block='seguimientos' group by label
 union all select specialty,specialty,count(*) from cohort where p_block='derivaciones' and decision='accepted' group by specialty
 union all select label,label,count(*) from (select case when birth_date is null or birth_date>(created_at at time zone 'America/Argentina/Tucuman')::date then 'No informada' when age<18 then '0–17 años' when age<30 then '18–29 años' when age<45 then '30–44 años' when age<60 then '45–59 años' when age<75 then '60–74 años' else '75 años o más' end label from (select *,extract(year from age((created_at at time zone 'America/Argentina/Tucuman')::date,birth_date)) age from latest) a) t where p_block='edad' group by label
 union all select coverage,coverage,count(*) from latest where p_block='cobertura' group by coverage
 union all select label,label,count(*) from (select case when c.patient_id is null then 'Anónima' when exists(select 1 from public.consultations prior where prior.doctor_id=auth.uid() and prior.status='validated' and prior.patient_id=c.patient_id and (prior.created_at,prior.id)<(c.created_at,c.id)) then 'Reconsulta' else 'Primera consulta' end label from cohort c) t where p_block='visitas' group by label
 union all select coalesce(gender,'No informado'),coalesce(gender,'No informado'),count(*) from latest where p_block='genero' group by gender
 )
 select jsonb_build_object('total',(select count(*) from cohort),'patients',(select count(*) from latest),'anonymous',(select count(*) from cohort where patient_id is null),
 'followUp',(select count(*) from cohort where follow_up_required=true),'referrals',(select count(*) from cohort where decision='accepted'),
 'pendingReferrals',(select count(*) from cohort where decision is null or decision='pending'),
 'compatible',(select count(*) from cohort where result is not null),'unavailable',(select count(*) from cohort where result is null),
 'diagnosed',(select count(*) from cohort where jsonb_array_length(result->'diagnosticos')>0),'emptyDiagnoses',(select count(*) from cohort where result->'diagnosticos'='[]'::jsonb),
 'unclassified',(select count(*) from cohort where result->'triage'->>'origen'='sin_clasificacion'),
 'incomplete',(select count(*) from cohort where follow_up_required and follow_up_date is null),
 'base',case when p_block='diagnosticos' then (select count(distinct patient_id) from dx) when p_block='triage' then (select count(*) from cohort where result->'triage'->>'nivel' is not null) when p_block in ('edad','cobertura','genero') then (select count(*) from latest) when p_block='derivaciones' then (select count(*) from cohort where decision='accepted') else (select count(*) from cohort) end,
 'rows',(select coalesce(jsonb_agg(to_jsonb(rows) order by count desc,label),'[]') from rows)) into answer;
 return answer;
end $$;
create function public.metrics_records(p_start date,p_end date,p_block text,p_state text default 'confirmado',p_key text default null,p_page integer default 1) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare answer jsonb;
begin
 if auth.uid() is null or not public.clinical_active() then raise exception 'Sesión requerida'; end if;
 if p_page<1 or p_page>100000 or p_start>=p_end or p_state not in ('confirmado','provisional') or p_block not in ('cohorte','diagnosticos','triage','seguimientos','derivaciones') then raise exception 'Solicitud inválida'; end if;
 with selected as materialized (
 select c.id,c.patient_id,c.created_at from public.metrics_cohort(p_start,p_end) c where
 p_block='cohorte' or (p_block='seguimientos' and c.follow_up_required) or
 (p_block='derivaciones' and c.decision='accepted' and (p_key is null or c.specialty=p_key)) or
 (p_block='triage' and c.result->'triage'->>'nivel' is not null and (p_key is null or c.result->'triage'->>'nivel'=p_key)) or
 (p_block='diagnosticos' and c.patient_id is not null and exists(select 1 from jsonb_array_elements(c.result->'diagnosticos') d where d->>'estado'=p_state and (p_key is null or public.metrics_diagnosis_key(d)=p_key)))
 ), page as(select * from selected order by created_at desc,id desc limit 20 offset (p_page-1)*20)
 select jsonb_build_object('total',(select count(*) from selected),'patients',(select count(distinct patient_id) from selected),'rows',coalesce((select jsonb_agg(to_jsonb(page) order by created_at desc,id desc) from page),'[]')) into answer;
 return answer;
end $$;
-- Keep the existing RPC shape while correcting its units and missing-data semantics.
create or replace function public.clinical_population(p_start date,p_end date) returns jsonb language sql stable security invoker set search_path='' as $$
 with c as(select public.metrics_block(p_start,p_end,'cohorte') data),
 confirmed as(select public.metrics_block(p_start,p_end,'diagnosticos','confirmado') data),
 provisional as(select public.metrics_block(p_start,p_end,'diagnosticos','provisional') data)
 select c.data || jsonb_build_object('consultations',c.data->'total',
 'diagnoses',(select coalesce(jsonb_agg(d),'[]') from (select value || '{"state":"confirmado"}'::jsonb d from confirmed,jsonb_array_elements(confirmed.data->'rows') union all select value || '{"state":"provisional"}'::jsonb from provisional,jsonb_array_elements(provisional.data->'rows')) r),
 'triage',public.metrics_block(p_start,p_end,'triage')->'rows',
 'age',public.metrics_block(p_start,p_end,'edad')->'rows',
 'gender',public.metrics_block(p_start,p_end,'genero')->'rows',
 'first',coalesce((select value->'count' from jsonb_array_elements(public.metrics_block(p_start,p_end,'visitas')->'rows') where value->>'label'='Primera consulta'),'0'::jsonb),
 'returning',coalesce((select value->'count' from jsonb_array_elements(public.metrics_block(p_start,p_end,'visitas')->'rows') where value->>'label'='Reconsulta'),'0'::jsonb)) from c;
$$;
revoke all on function public.metrics_cohort(date,date),public.metrics_block(date,date,text,text),public.metrics_records(date,date,text,text,text,integer),public.metrics_diagnosis_key(jsonb),public.specialty_normalized(text),public.specialty_guard() from public,anon,service_role;
grant execute on function public.metrics_cohort(date,date),public.metrics_block(date,date,text,text),public.metrics_records(date,date,text,text,text,integer),public.metrics_diagnosis_key(jsonb),public.specialty_normalized(text),public.specialty_guard() to authenticated;
create index if not exists consultations_metrics_cohort on public.consultations(doctor_id,created_at,id) where status='validated';
comment on column public.consultations.interconsultation_specialty is 'Especialidad del catálogo opcional. Textos históricos preservados; nuevas selecciones validadas por trigger. No va a audit_logs.';
notify pgrst,'reload schema';
