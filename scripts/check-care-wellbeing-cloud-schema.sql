-- Metadata and anonymous denials only. No fixtures or personal content.
set search_path=public,extensions;
select jsonb_build_object(
 'functions',(select jsonb_agg(jsonb_build_object('signature',p.oid::regprocedure::text,'definitionHash',md5(pg_get_functiondef(p.oid)),'securityDefiner',p.prosecdef,'settings',p.proconfig,'anon',has_function_privilege('anon',p.oid,'EXECUTE'),'authenticated',has_function_privilege('authenticated',p.oid,'EXECUTE'),'service',has_function_privilege('service_role',p.oid,'EXECUTE')) order by p.oid::regprocedure::text) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname like 'care_wellbeing%'),
 'tables',(select jsonb_agg(jsonb_build_object('name',c.relname,'rls',c.relrowsecurity,'anon',has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE'),'authenticated',has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE'),'service',has_table_privilege('service_role',c.oid,'SELECT,INSERT,UPDATE,DELETE')) order by c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and c.relname like 'care_wellbeing%'),
 'constraints',(select jsonb_agg(jsonb_build_object('table',c.relname,'name',co.conname,'definition',pg_get_constraintdef(co.oid)) order by c.relname,co.conname) from pg_constraint co join pg_class c on c.oid=co.conrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname like 'care_wellbeing%'),
 'indexes',(select jsonb_agg(jsonb_build_object('name',indexname,'definition',indexdef) order by indexname) from pg_indexes where schemaname='public' and tablename like 'care_wellbeing%'),
 'policies',(select coalesce(jsonb_agg(to_jsonb(p) order by tablename,policyname),'[]') from pg_policies p where schemaname='public' and tablename like 'care_wellbeing%'),
 'triggers',(select coalesce(jsonb_agg(pg_get_triggerdef(t.oid) order by t.tgrelid::regclass::text,t.tgname),'[]') from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','auth') and not t.tgisinternal and (t.tgname like 'care_wellbeing%' or c.relname like 'care_wellbeing%')),
 'contracts',(select jsonb_agg(jsonb_build_object('name',name,'hash',md5(schema::text)) order by name) from care_wellbeing_contracts),
 'migrations',(select jsonb_agg(jsonb_build_object('version',version,'statementCount',cardinality(statements),'statementHash',md5(array_to_string(statements,E'\n'))) order by version) from supabase_migrations.schema_migrations where version between '202610170013' and '202610170016'),
 'configuration',(select jsonb_build_object('enabled',enabled,'urlPresent',url is not null,'secretPresent',secret is not null,'keyPresent',public_key is not null) from care_reminder_config),
 'checks',jsonb_build_object(
  'contextDenied',care_wellbeing_context() = '{"status":404}'::jsonb,
  'checkinsDenied',care_wellbeing_list('checkin') = '{"status":404}'::jsonb,
  'notesDenied',care_wellbeing_list('note') = '{"status":404}'::jsonb,
  'detailDenied',care_wellbeing_detail('94000000-0000-4000-8000-000000000099') = '{"status":404}'::jsonb,
  'receiptDenied',care_wellbeing_receipt('94000000-0000-4000-8000-000000000099') = '{"status":404}'::jsonb,
  'commandDenied',care_wellbeing_command('{}') = '{"status":404}'::jsonb,
  'validCommand',(select extensions.jsonb_matches_schema(schema,'{"action":"zone","zone":"America/Argentina/Tucuman","expectedVersion":0,"reviewed":true,"operationId":"94000000-0000-4000-8000-000000000099"}') from care_wellbeing_contracts where name='command'),
  'extraOwnerRejected',(select not extensions.jsonb_matches_schema(schema,'{"action":"zone","zone":"America/Argentina/Tucuman","expectedVersion":0,"reviewed":true,"operationId":"94000000-0000-4000-8000-000000000099","ownerId":"94000000-0000-4000-8000-000000000099"}') from care_wellbeing_contracts where name='command'))
) as result;
