-- Reject new personal selections/previews on invalidated professional sources.
-- Existing receipts still recover; pause/removal always remain possible.
begin;
alter function public.care_reminder_command(uuid,jsonb) rename to care_reminder_command_before_delivery;
create function public.care_reminder_command(p_circle uuid,p_command jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if not public.care_instruction_access(p_circle) then return '{"status":404}'; end if;
 if not public.care_instruction_valid('reminder_command',p_command) then return '{"status":400}'; end if;
 perform public.care_summary_lock(p_circle);
 if not public.care_instruction_access(p_circle) then return '{"status":404}'; end if;
 if p_command->>'action'='selection' and (p_command->'selection'->>'enabled')::boolean
  and not exists(select 1 from public.care_reminder_operations where actor_id=auth.uid() and operation_id=(p_command->>'operationId')::uuid)
  and exists(select 1 from public.care_schedules where circle_id=p_circle and id=(p_command->'selection'->>'scheduleId')::uuid and public.care_delivery_stop(instruction_id) is not null)
 then return '{"status":409,"code":"source_invalidated"}'; end if;
 return public.care_reminder_command_before_delivery(p_circle,p_command);
end $$;
alter function public.care_reminder_preview(uuid,jsonb) rename to care_reminder_preview_before_delivery;
create function public.care_reminder_preview(p_circle uuid,p_selection jsonb) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not public.care_instruction_access(p_circle) then return '{"status":404}'; end if;
 if not public.care_instruction_valid('reminder_selection',p_selection) then return '{"status":400}'; end if;
 if exists(select 1 from public.care_schedules where circle_id=p_circle and id=(p_selection->>'scheduleId')::uuid and public.care_delivery_stop(instruction_id) is not null) then return '{"status":409,"code":"source_invalidated"}'; end if;
 return public.care_reminder_preview_before_delivery(p_circle,p_selection);
end $$;
revoke all on function public.care_reminder_command_before_delivery(uuid,jsonb),public.care_reminder_preview_before_delivery(uuid,jsonb),public.care_reminder_command(uuid,jsonb),public.care_reminder_preview(uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.care_reminder_command(uuid,jsonb),public.care_reminder_preview(uuid,jsonb) to authenticated;
commit;
