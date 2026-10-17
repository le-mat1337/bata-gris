-- Local structural/security checks. No reset or persisted mutations.
begin;
do $$ declare t text; f regprocedure; x jsonb; begin
 foreach t in array array['care_coordination_events','care_coordination_operations','care_coordination_access_losses'] loop
  assert (select relrowsecurity from pg_class where oid=('public.'||t)::regclass), 'RLS required';
  assert not has_table_privilege('authenticated','public.'||t,'SELECT,INSERT,UPDATE,DELETE'), 'No direct member grants';
  assert not has_table_privilege('service_role','public.'||t,'SELECT,INSERT,UPDATE,DELETE'), 'No generic service content';
  assert not has_table_privilege('anon','public.'||t,'SELECT'), 'No anonymous content';
 end loop;
 foreach f in array array['public.care_coordination_state(public.care_schedules,timestamptz)'::regprocedure,'public.care_coordination_state_initial(public.care_schedules,timestamptz)'::regprocedure,'public.care_coordination_read_initial(uuid,uuid,integer)'::regprocedure,'public.care_coordination_periods(public.care_schedules)'::regprocedure,'public.care_follow_read_before_coordination(uuid,uuid,date,date)'::regprocedure] loop
  assert not has_function_privilege('authenticated',f,'EXECUTE'), 'Internal helper must remain private';
 end loop;
 assert public.care_coordination_read(gen_random_uuid()) is null;
 assert public.care_coordination_command(gen_random_uuid(),'{}')->>'status'='404';
 assert public.care_coordination_receipt(gen_random_uuid(),gen_random_uuid())->>'status'='404';
 x:=jsonb_build_object('operationId',gen_random_uuid(),'scheduleId',gen_random_uuid(),'instructionId',gen_random_uuid(),'sourceVersion',1,'expectedVersion',0,'reviewed',true,'action','assume','target',null,'through','2026-10-17');
 assert public.care_instruction_valid('coordination',x);
 assert not public.care_instruction_valid('coordination',x||'{"actor":"forged"}');
 assert not public.care_instruction_valid('coordination',x||'{"reviewed":false}');
 assert not public.care_instruction_valid('coordination',x||'{"sourceVersion":0}');
 begin
  update public.care_coordination_events set name=name where (schedule_id,version) in(select schedule_id,version from public.care_coordination_events limit 1);
  raise exception 'Expected immutable event rejection';
 exception when check_violation then null; end;
 assert (select enabled=false from public.care_reminder_config), 'Dispatch must remain disabled';
 raise notice 'PASS CU08 RLS/grants/helpers/contracts/immutability/no dispatch';
end $$;
rollback;
