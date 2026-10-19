-- Fidelidad con el prototipo de la CEO: datos simples que el HTML guardaba en el navegador.
-- 1) Perfil personal de la cuenta (registro, gustos, salud propia, médico de cabecera, test):
--    privado por cuenta, igual que CU-09; ningún integrante del círculo ni personal lo lee.
-- 2) Ítems del círculo (turnos, médicos del familiar, trámites/estudios, gastos, cobertura) y
--    complementos de registros existentes (nivel declarado de un síntoma, nota por rol de un
--    medicamento), sin modificar los contratos clínicos de novedades e indicaciones:
--    compartidos con los integrantes habilitados, con autor y versión. No reservan turnos ni
--    reemplazan la agenda institucional. Tablas cerradas; solo RPC con comprobación de acceso.
begin;
create table public.care_personal_profiles (
 owner_id uuid primary key references public.care_profiles(user_id),
 data jsonb not null default '{}'::jsonb,
 version integer not null default 0 check(version>=0),
 updated_at timestamptz not null default clock_timestamp(),
 check(jsonb_typeof(data)='object' and octet_length(data::text)<=32000)
);
create table public.care_circle_items (
 id uuid primary key,
 circle_id uuid not null references public.care_circles(id),
 kind text not null check(kind in ('turno','medico','tramite','gasto','cobertura','sintoma_nivel','nota_rol')),
 data jsonb not null,
 version integer not null check(version>0),
 created_by uuid not null, created_by_name text not null, created_at timestamptz not null,
 updated_by uuid not null, updated_by_name text not null, updated_at timestamptz not null,
 deleted_at timestamptz,
 check(jsonb_typeof(data)='object' and octet_length(data::text)<=16000)
);
create index care_circle_items_kind on public.care_circle_items(circle_id,kind,created_at) where deleted_at is null;
alter table public.care_personal_profiles enable row level security;
alter table public.care_circle_items enable row level security;
revoke all on public.care_personal_profiles, public.care_circle_items from public,anon,authenticated,service_role;

create function public.care_personal_profile_read() returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=public.care_wellbeing_guard(); p public.care_personal_profiles;
begin
 if uid is null then return '{"status":404}'; end if;
 select * into p from public.care_personal_profiles where owner_id=uid;
 return jsonb_build_object('status',200,'data',coalesce(p.data,'{}'::jsonb),'version',coalesce(p.version,0),'updatedAt',p.updated_at);
end $$;

create function public.care_personal_profile_write(p_expected integer,p_data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=public.care_wellbeing_guard(); v integer;
begin
 if uid is null then return '{"status":404}'; end if;
 if p_data is null or jsonb_typeof(p_data)<>'object' or octet_length(p_data::text)>32000 then return '{"status":400,"code":"invalid"}'; end if;
 select version into v from public.care_personal_profiles where owner_id=uid for update;
 if coalesce(v,0)<>p_expected then return jsonb_build_object('status',409,'code','version_conflict','version',coalesce(v,0)); end if;
 insert into public.care_personal_profiles(owner_id,data,version,updated_at) values(uid,p_data,1,clock_timestamp())
  on conflict(owner_id) do update set data=excluded.data,version=public.care_personal_profiles.version+1,updated_at=clock_timestamp();
 return jsonb_build_object('status',200,'version',p_expected+1);
end $$;

create function public.care_circle_items_list(p_circle uuid,p_kind text) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if not public.care_instruction_access(p_circle) then return '{"status":404}'; end if;
 if p_kind not in ('turno','medico','tramite','gasto','cobertura','sintoma_nivel','nota_rol') then return '{"status":400,"code":"invalid"}'; end if;
 return jsonb_build_object('status',200,'items',coalesce((select jsonb_agg(jsonb_build_object('id',id,'kind',kind,'data',data,'version',version,
  'creator',jsonb_build_object('id',created_by,'name',created_by_name,'at',created_at),
  'updater',jsonb_build_object('id',updated_by,'name',updated_by_name,'at',updated_at)) order by created_at)
  from public.care_circle_items where circle_id=p_circle and kind=p_kind and deleted_at is null),'[]'));
end $$;

create function public.care_circle_item_write(p_circle uuid,p_id uuid,p_kind text,p_expected integer,p_data jsonb,p_delete boolean) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); nm text; i public.care_circle_items; n timestamptz:=clock_timestamp();
begin
 if not public.care_instruction_access(p_circle) then return '{"status":404}'; end if;
 if p_kind not in ('turno','medico','tramite','gasto','cobertura','sintoma_nivel','nota_rol') then return '{"status":400,"code":"invalid"}'; end if;
 if not coalesce(p_delete,false) and (p_data is null or jsonb_typeof(p_data)<>'object' or octet_length(p_data::text)>16000) then return '{"status":400,"code":"invalid"}'; end if;
 select name into nm from public.care_profiles where user_id=uid;
 select * into i from public.care_circle_items where id=p_id for update;
 if not found then
  if p_expected<>0 or coalesce(p_delete,false) then return '{"status":409,"code":"version_conflict"}'; end if;
  if (select count(*) from public.care_circle_items where circle_id=p_circle and deleted_at is null)>=2000 then return '{"status":400,"code":"volume_limit"}'; end if;
  insert into public.care_circle_items values(p_id,p_circle,p_kind,p_data,1,uid,coalesce(nm,''),n,uid,coalesce(nm,''),n,null);
  return jsonb_build_object('status',200,'id',p_id,'version',1);
 end if;
 if i.circle_id<>p_circle or i.kind<>p_kind or i.deleted_at is not null then return '{"status":404}'; end if;
 if i.version<>p_expected then return jsonb_build_object('status',409,'code','version_conflict','version',i.version); end if;
 update public.care_circle_items set version=version+1,updated_by=uid,updated_by_name=coalesce(nm,''),updated_at=n,
  data=case when coalesce(p_delete,false) then data else p_data end,deleted_at=case when coalesce(p_delete,false) then n end where id=p_id;
 return jsonb_build_object('status',200,'id',p_id,'version',i.version+1);
end $$;

revoke all on function public.care_personal_profile_read(),public.care_personal_profile_write(integer,jsonb),
 public.care_circle_items_list(uuid,text),public.care_circle_item_write(uuid,uuid,text,integer,jsonb,boolean) from public,anon,authenticated,service_role;
grant execute on function public.care_personal_profile_read(),public.care_personal_profile_write(integer,jsonb),
 public.care_circle_items_list(uuid,text),public.care_circle_item_write(uuid,uuid,text,integer,jsonb,boolean) to authenticated;
commit;
