-- Reauthorize before inspecting a protected source after waiting for the circle.
begin;
create or replace function public.care_instruction_command(p_circle uuid,p_command jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if not public.care_instruction_access(p_circle) then return '{"status":404}'; end if;
 if not public.care_instruction_valid('command',p_command) then return '{"status":400,"code":"invalid"}'; end if;
 perform public.care_summary_lock(p_circle);
 if not public.care_instruction_access(p_circle) then return '{"status":404}'; end if;
 if p_command->>'action'='correct' and exists(select 1 from public.care_instructions where id=(p_command->>'instructionId')::uuid and circle_id=p_circle and origin='professional_delivery') then return '{"status":409,"code":"protected_source"}'; end if;
 return public.care_instruction_command_before_delivery(p_circle,p_command);
end $$;
commit;
