-- HAL-C05: personal complements of shared records keep their real author. A role note («🩷 familiar» /
-- «🤍 cuidadora») must match the writer's active link in the circle, and role notes and symptom levels are
-- changed or removed only by whoever wrote them. Appointments, doctors, procedures and expenses stay
-- editable by the whole circle. Additive: replaces the function body only.
create or replace function public.care_circle_item_write(p_circle uuid,p_id uuid,p_kind text,p_expected integer,p_data jsonb,p_delete boolean) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); nm text; i public.care_circle_items; n timestamptz:=clock_timestamp(); member text;
begin
 if not public.care_instruction_access(p_circle) then return '{"status":404}'; end if;
 if p_kind not in ('turno','medico','tramite','gasto','cobertura','sintoma_nivel','nota_rol') then return '{"status":400,"code":"invalid"}'; end if;
 if not coalesce(p_delete,false) and (p_data is null or jsonb_typeof(p_data)<>'object' or octet_length(p_data::text)>16000) then return '{"status":400,"code":"invalid"}'; end if;
 if p_kind='nota_rol' and not coalesce(p_delete,false) then
  select role into member from public.care_memberships where circle_id=p_circle and user_id=uid and revoked_at is null;
  if p_data->>'rol' is distinct from (case member when 'patient' then 'paciente' when 'caregiver' then 'cuidador' end) then return '{"status":400,"code":"invalid"}'; end if;
 end if;
 if p_kind='sintoma_nivel' and not coalesce(p_delete,false) and not exists(
  select 1 from public.care_news where id::text=p_data->>'newsId' and circle_id=p_circle) then return '{"status":400,"code":"invalid"}'; end if;
 select name into nm from public.care_profiles where user_id=uid;
 select * into i from public.care_circle_items where id=p_id for update;
 if not found then
  if p_expected<>0 or coalesce(p_delete,false) then return '{"status":409,"code":"version_conflict"}'; end if;
  if (select count(*) from public.care_circle_items where circle_id=p_circle and deleted_at is null)>=2000 then return '{"status":400,"code":"volume_limit"}'; end if;
  insert into public.care_circle_items values(p_id,p_circle,p_kind,p_data,1,uid,coalesce(nm,''),n,uid,coalesce(nm,''),n,null);
  return jsonb_build_object('status',200,'id',p_id,'version',1);
 end if;
 if i.circle_id<>p_circle or i.kind<>p_kind or i.deleted_at is not null then return '{"status":404}'; end if;
 if i.kind in ('nota_rol','sintoma_nivel') and i.created_by is distinct from uid then return '{"status":403,"code":"not_author"}'; end if;
 if i.version<>p_expected then return jsonb_build_object('status',409,'code','version_conflict','version',i.version); end if;
 update public.care_circle_items set version=version+1,updated_by=uid,updated_by_name=coalesce(nm,''),updated_at=n,
  data=case when coalesce(p_delete,false) then data else p_data end,deleted_at=case when coalesce(p_delete,false) then n end where id=p_id;
 return jsonb_build_object('status',200,'id',p_id,'version',i.version+1);
end $$;
revoke all on function public.care_circle_item_write(uuid,uuid,text,integer,jsonb,boolean) from public,anon,authenticated,service_role;
grant execute on function public.care_circle_item_write(uuid,uuid,text,integer,jsonb,boolean) to authenticated;
