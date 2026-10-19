-- Local rollback-only catalog/grant/relationship assertions. Real users and races: scripts/check-care-wellbeing*.mjs.
begin;
do $$ declare t text; fn regprocedure; body text; begin
 foreach t in array array['care_wellbeing_contracts','care_wellbeing_settings','care_wellbeing_entries','care_wellbeing_events','care_wellbeing_operations'] loop
  assert (select relrowsecurity from pg_class where oid=('public.'||t)::regclass),t;
  assert not has_table_privilege('authenticated','public.'||t,'SELECT,INSERT,UPDATE,DELETE'),t;
  assert not has_table_privilege('anon','public.'||t,'SELECT,INSERT,UPDATE,DELETE'),t;
  assert not has_table_privilege('service_role','public.'||t,'SELECT,INSERT,UPDATE,DELETE'),t;
  assert not exists(select 1 from pg_policies where schemaname='public' and tablename=t),'no permissive policies';
  assert not exists(select 1 from information_schema.columns where table_schema='public' and table_name=t and column_name in ('circle_id','patient_id','hospital_id','membership_id')),'owner only';
 end loop;
 foreach fn in array array['public.care_wellbeing_context()'::regprocedure,'public.care_wellbeing_list(text,date,uuid)'::regprocedure,'public.care_wellbeing_detail(uuid,integer)'::regprocedure,'public.care_wellbeing_receipt(uuid)'::regprocedure,'public.care_wellbeing_command(jsonb)'::regprocedure] loop
  assert has_function_privilege('authenticated',fn,'EXECUTE');
  assert not has_function_privilege('anon',fn,'EXECUTE');
  assert not has_function_privilege('service_role',fn,'EXECUTE');
  assert (select prosecdef from pg_proc where oid=fn);
  body:=pg_get_functiondef(fn);assert position('care_wellbeing_guard()' in body)>0;
 end loop;
 assert not has_function_privilege('authenticated','public.care_wellbeing_guard()','EXECUTE');
 assert not has_function_privilege('authenticated','public.care_wellbeing_project(public.care_wellbeing_entries)','EXECUTE');
 assert not exists(select 1 from pg_constraint where contype='f' and confrelid in ('public.care_wellbeing_entries'::regclass,'public.care_wellbeing_settings'::regclass) and conrelid::regclass::text not like 'care_wellbeing_%'),'no shared references';
 assert not exists(select 1 from pg_trigger where not tgisinternal and tgrelid in ('public.care_wellbeing_entries'::regclass,'public.care_wellbeing_settings'::regclass)),'no shared dispatch';
 assert (select schema::jsonb->>'additionalProperties'='false' or schema::jsonb ? 'anyOf' from public.care_wellbeing_contracts where name='command');
 assert (select indexdef like '%owner_id, day%' and indexdef like '%deleted_at IS NULL%' from pg_indexes where indexname='care_wellbeing_daily');
end $$;
rollback;
