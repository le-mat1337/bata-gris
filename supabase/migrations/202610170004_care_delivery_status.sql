begin;
alter function public.care_instruction_json(uuid) rename to care_instruction_json_before_delivery;
create function public.care_instruction_json(p_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb; item uuid;
begin
 result:=public.care_instruction_json_before_delivery(p_id);
 if result is null then return null; end if;
 select item_id into item from public.care_delivery_incorporations where instruction_id=p_id;
 if item is not null then result:=result||jsonb_build_object('deliveryStatus',public.care_delivery_state(item)); end if;
 return result;
end $$;
revoke all on function public.care_instruction_json_before_delivery(uuid),public.care_instruction_json(uuid) from public,anon,authenticated,service_role;
commit;
