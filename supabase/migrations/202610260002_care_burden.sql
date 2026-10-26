-- CU-10 (feedback de la CEO, 26/10/2026): Escala de sobrecarga del cuidador (Zarit, 22 ítems de 0 a 4,
-- total 0–88). Privada por cuenta como el bienestar de CU-09: ningún integrante del círculo, médico ni
-- administración la lee. El servidor valida las respuestas y calcula total y nivel con la misma tabla de
-- cortes que lib/care/content/zarit_scoring.json (scripts/check-care-zarit-sql.mjs los compara).
-- Guardar exige consentimiento explícito; «Borrar mi historial» borra de verdad. Aditiva.
begin;
create table public.care_burden_assessments (
 owner_id uuid not null references public.care_profiles(user_id),
 id uuid not null,
 taken_at timestamptz not null default clock_timestamp(),
 answers smallint[] not null check(cardinality(answers)=22 and array_ndims(answers)=1 and array_position(answers,null) is null and 0<=all(answers) and 4>=all(answers)),
 total smallint not null check(total between 0 and 88),
 level text not null check(char_length(level) between 1 and 40),
 profile text not null check(profile in ('es_martin_1996','zarit_original')),
 consent boolean not null check(consent),
 created_at timestamptz not null default clock_timestamp(),
 primary key(owner_id,id)
);
create index care_burden_owner_time on public.care_burden_assessments(owner_id,taken_at desc);
alter table public.care_burden_assessments enable row level security;
revoke all on public.care_burden_assessments from public,anon,authenticated,service_role;

create function public.care_burden_level(p_total integer,p_profile text) returns text language sql immutable set search_path='' as $$
 select case p_profile
  when 'es_martin_1996' then case when p_total<=24 then 'sin_sobrecarga' when p_total<=33 then 'leve' else 'intensa' end
  when 'zarit_original' then case when p_total<=20 then 'poca' when p_total<=40 then 'leve_moderada' when p_total<=60 then 'moderada_severa' else 'severa' end
 end;
$$;

create function public.care_burden_list() returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=public.care_wellbeing_guard();
begin
 if uid is null then return '{"status":404,"code":"unavailable"}'; end if;
 return jsonb_build_object('status',200,'items',coalesce((select jsonb_agg(jsonb_build_object('id',id,'takenAt',taken_at,'answers',to_jsonb(answers),'total',total,'level',level,'profile',profile) order by taken_at desc,id)
  from public.care_burden_assessments where owner_id=uid),'[]'::jsonb));
end $$;

create function public.care_burden_write(p_id uuid,p_answers smallint[],p_profile text,p_consent boolean) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare uid uuid:=public.care_wellbeing_guard(); prior public.care_burden_assessments; t integer; lv text; row public.care_burden_assessments;
begin
 -- El guarda toma el bloqueo por cuenta: altas, límite y borrado quedan serializados.
 if uid is null then return '{"status":404,"code":"unavailable"}'; end if;
 if not coalesce(p_consent,false) then return '{"status":400,"code":"consent_required"}'; end if;
 if p_id is null or p_answers is null or cardinality(p_answers)<>22 or array_ndims(p_answers)<>1 or array_position(p_answers,null) is not null
  or not (0<=all(p_answers) and 4>=all(p_answers)) or public.care_burden_level(0,p_profile) is null then return '{"status":400,"code":"invalid"}'; end if;
 select * into prior from public.care_burden_assessments where owner_id=uid and id=p_id;
 if found then
  if prior.answers<>p_answers or prior.profile<>p_profile then return '{"status":409,"code":"identity_used"}'; end if;
  return jsonb_build_object('status',200,'id',prior.id,'total',prior.total,'level',prior.level,'takenAt',prior.taken_at,'replayed',true);
 end if;
 if (select count(*) from public.care_burden_assessments where owner_id=uid)>=500 then return '{"status":413,"code":"volume_limit"}'; end if;
 select sum(a) into t from unnest(p_answers) a;
 lv:=public.care_burden_level(t,p_profile);
 insert into public.care_burden_assessments(owner_id,id,answers,total,level,profile,consent) values(uid,p_id,p_answers,t,lv,p_profile,true) returning * into row;
 return jsonb_build_object('status',200,'id',row.id,'total',row.total,'level',row.level,'takenAt',row.taken_at,'replayed',false);
end $$;

create function public.care_burden_delete_all() returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=public.care_wellbeing_guard(); n integer;
begin
 if uid is null then return '{"status":404,"code":"unavailable"}'; end if;
 delete from public.care_burden_assessments where owner_id=uid;
 get diagnostics n=row_count;
 return jsonb_build_object('status',200,'deleted',n);
end $$;

revoke all on function public.care_burden_level(integer,text),public.care_burden_list(),public.care_burden_write(uuid,smallint[],text,boolean),public.care_burden_delete_all() from public,anon,authenticated,service_role;
grant execute on function public.care_burden_list(),public.care_burden_write(uuid,smallint[],text,boolean),public.care_burden_delete_all() to authenticated;
commit;
