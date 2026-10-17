-- Only counts/hashes leave the database. No patient content, credentials or endpoints.
create or replace function pg_temp.cu08_snapshot() returns jsonb language plpgsql as $$
declare target_table record; rows_count bigint; fingerprint text; data jsonb:='[]'; extra text;
begin
 for target_table in select n.nspname,c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind='r' and (n.nspname='public' or (n.nspname='auth' and c.relname='users')) and c.relname not like 'care_coordination%' order by 1,2 loop
  extra:=case when target_table.relname='care_instruction_contracts' then ' where name <> ''coordination''' else '' end;
  execute format('select count(*),md5(coalesce(string_agg(h,'''' order by h),'''')) from(select md5((to_jsonb(x)-case when '''||target_table.relname||'''=''care_reminder_config'' then array[''last_tick'',''last_worker''] else array[]::text[] end)::text) h from %I.%I x%s) q',target_table.nspname,target_table.relname,extra) into rows_count,fingerprint;
  data:=data||jsonb_build_array(jsonb_build_object('table',target_table.nspname||'.'||target_table.relname,'rows',rows_count,'fingerprint',fingerprint));
 end loop;
 return jsonb_build_object('data',data,
  'functions',(select md5(string_agg(pg_get_functiondef(p.oid)||coalesce(p.proacl::text,''),E'\n' order by p.oid::regprocedure::text)) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.prokind='f' and p.proname not like 'care_coordination%' and p.proname not in ('care_follow_read','care_follow_read_before_coordination')),
  'policies',(select md5(coalesce(string_agg(to_jsonb(p)::text,E'\n' order by schemaname,tablename,policyname),'')) from pg_policies p where schemaname='public' and tablename not like 'care_coordination%'),
  'tableAccess',(select md5(string_agg(c.relname||c.relrowsecurity::text||coalesce(c.relacl::text,''),E'\n' order by c.relname)) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and c.relname not like 'care_coordination%'),
  'triggers',(select md5(string_agg(pg_get_triggerdef(t.oid),E'\n' order by t.tgrelid::regclass::text,t.tgname)) from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname in('public','auth') and not t.tgisinternal and t.tgname not like 'care_coordination%' and c.relname not like 'care_coordination%'),
  'constraints',(select md5(string_agg(c.relname||co.conname||pg_get_constraintdef(co.oid),E'\n' order by c.relname,co.conname)) from pg_constraint co join pg_class c on c.oid=co.conrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname not like 'care_coordination%'));
end $$;
select pg_temp.cu08_snapshot() as snapshot;
