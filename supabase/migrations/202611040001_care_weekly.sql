-- C2 (minuta UX de la CEO del 29/10, ADR-038): check-in semanal «¿Cómo fue tu semana?» de la cuidadora con un
-- puntaje de bienestar de 0 a 100. Privado por cuenta como el bienestar de CU-09 y la escala de sobrecarga: ningún
-- integrante del círculo, médico ni administración lo lee. El servidor valida y calcula el puntaje con la misma
-- fórmula que lib/care/semana.ts (scripts/check-care-semana-sql.mjs compara las 450 combinaciones). Uno por semana
-- (lunes a domingo en la zona de la cuenta); rehacerlo reemplaza el de esa semana. Guardar exige consentimiento;
-- «Borrar mi historial» borra de verdad. Aditiva.
begin;
create table public.care_weekly_checkins (
 owner_id uuid not null references public.care_profiles(user_id),
 id uuid not null,
 week_start date not null check(extract(isodow from week_start)=1),
 zone text not null check(char_length(zone) between 1 and 64),
 sueno smallint not null check(sueno between 0 and 2),
 cansancio smallint not null check(cansancio between 1 and 5),
 animo smallint not null check(animo between 1 and 5),
 tiempo smallint not null check(tiempo between 0 and 2),
 ayuda boolean not null,
 score smallint not null check(score between 0 and 100),
 consent boolean not null check(consent),
 created_at timestamptz not null default clock_timestamp(),
 primary key(owner_id,id),
 unique(owner_id,week_start)
);
alter table public.care_weekly_checkins enable row level security;
revoke all on public.care_weekly_checkins from public,anon,authenticated,service_role;

-- sueño×10 + (5−cansancio)×5 + (ánimo−1)×5 + tiempo×10 + 20 si hubo ayuda.
create function public.care_weekly_score(p_sueno smallint,p_cansancio smallint,p_animo smallint,p_tiempo smallint,p_ayuda boolean) returns smallint
 language sql immutable set search_path='' as $$
 select (p_sueno*10+(5-p_cansancio)*5+(p_animo-1)*5+p_tiempo*10+case when p_ayuda then 20 else 0 end)::smallint
$$;

-- Zona de la semana: la confirmada en Bienestar (CU-09); si no hay, la del dispositivo si existe; si no, Buenos Aires.
create function public.care_weekly_zone(p_owner uuid,p_zone text) returns text language sql stable security definer set search_path='' as $$
 select coalesce((select zone from public.care_wellbeing_settings where owner_id=p_owner and zone is not null),
  (select name from pg_catalog.pg_timezone_names where name=p_zone limit 1),'America/Argentina/Buenos_Aires')
$$;

create function public.care_weekly_list(p_zone text) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=public.care_wellbeing_guard(); z text;
begin
 if uid is null then return '{"status":404,"code":"unavailable"}'; end if;
 z:=public.care_weekly_zone(uid,p_zone);
 return jsonb_build_object('status',200,'week',date_trunc('week',(clock_timestamp() at time zone z))::date,'zone',z,
  'items',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'weekStart',x.week_start,'sueno',x.sueno,'cansancio',x.cansancio,'animo',x.animo,'tiempo',x.tiempo,'ayuda',x.ayuda,'score',x.score,'savedAt',x.created_at) order by x.week_start desc)
   from (select * from public.care_weekly_checkins where owner_id=uid order by week_start desc limit 52) x),'[]'::jsonb));
end $$;

create function public.care_weekly_write(p_id uuid,p_zone text,p_sueno smallint,p_cansancio smallint,p_animo smallint,p_tiempo smallint,p_ayuda boolean,p_consent boolean) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare uid uuid:=public.care_wellbeing_guard(); z text; w date; prior public.care_weekly_checkins; row public.care_weekly_checkins;
begin
 -- La guarda toma el bloqueo por cuenta: altas, reemplazo, límite y borrado quedan serializados.
 if uid is null then return '{"status":404,"code":"unavailable"}'; end if;
 if not coalesce(p_consent,false) then return '{"status":400,"code":"consent_required"}'; end if;
 if p_id is null or p_sueno is null or p_cansancio is null or p_animo is null or p_tiempo is null or p_ayuda is null
  or p_sueno not between 0 and 2 or p_cansancio not between 1 and 5 or p_animo not between 1 and 5 or p_tiempo not between 0 and 2 then
  return '{"status":400,"code":"invalid"}';
 end if;
 select * into prior from public.care_weekly_checkins where owner_id=uid and id=p_id;
 if found then
  if (prior.sueno,prior.cansancio,prior.animo,prior.tiempo,prior.ayuda)<>(p_sueno,p_cansancio,p_animo,p_tiempo,p_ayuda) then return '{"status":409,"code":"identity_used"}'; end if;
  return jsonb_build_object('status',200,'id',prior.id,'score',prior.score,'week',prior.week_start,'replayed',true);
 end if;
 z:=public.care_weekly_zone(uid,p_zone);
 w:=date_trunc('week',(clock_timestamp() at time zone z))::date;
 -- Rehacer: el de esta semana se reemplaza (uno por semana).
 delete from public.care_weekly_checkins where owner_id=uid and week_start=w;
 if (select count(*) from public.care_weekly_checkins where owner_id=uid)>=500 then return '{"status":413,"code":"volume_limit"}'; end if;
 insert into public.care_weekly_checkins(owner_id,id,week_start,zone,sueno,cansancio,animo,tiempo,ayuda,score,consent)
  values(uid,p_id,w,z,p_sueno,p_cansancio,p_animo,p_tiempo,p_ayuda,public.care_weekly_score(p_sueno,p_cansancio,p_animo,p_tiempo,p_ayuda),true) returning * into row;
 return jsonb_build_object('status',200,'id',row.id,'score',row.score,'week',row.week_start,'replayed',false);
end $$;

create function public.care_weekly_delete_all() returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=public.care_wellbeing_guard(); n integer;
begin
 if uid is null then return '{"status":404,"code":"unavailable"}'; end if;
 delete from public.care_weekly_checkins where owner_id=uid;
 get diagnostics n=row_count;
 return jsonb_build_object('status',200,'deleted',n);
end $$;

revoke all on function public.care_weekly_score(smallint,smallint,smallint,smallint,boolean),public.care_weekly_zone(uuid,text),public.care_weekly_list(text),
 public.care_weekly_write(uuid,text,smallint,smallint,smallint,smallint,boolean,boolean),public.care_weekly_delete_all() from public,anon,authenticated,service_role;
grant execute on function public.care_weekly_list(text),public.care_weekly_write(uuid,text,smallint,smallint,smallint,smallint,boolean,boolean),public.care_weekly_delete_all() to authenticated;
commit;
