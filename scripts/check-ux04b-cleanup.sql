-- Solo local, dentro de BEGIN/ROLLBACK. Requiere las migraciones UX-04B instaladas.
create function pg_temp.check_cleanup(ok boolean, label text) returns void language plpgsql as $$
begin if ok is distinct from true then raise exception 'Fallo: %',label; end if; end $$;
select pg_temp.check_cleanup(not has_function_privilege('authenticated','public.ux04b_cleanup_tick()','EXECUTE'),'sin purga clínica');
select pg_temp.check_cleanup(not has_function_privilege('service_role','public.ux04b_cleanup_tick()','EXECUTE'),'sin purga por service role');
select pg_temp.check_cleanup(not has_table_privilege('authenticated','public.ux04b_cleanup_health','SELECT'),'sin metadatos para médico');
select pg_temp.check_cleanup(has_table_privilege('service_role','public.ux04b_cleanup_health','SELECT'),'lectura operativa');
select pg_temp.check_cleanup(not has_table_privilege('service_role','public.ux04b_cleanup_health','UPDATE'),'sin escritura operativa');
select pg_temp.check_cleanup(public.ux04b_cleanup_tick(),'ejecución real inicial');
-- Inyección transaccional de fallo; no afecta al job ni queda instalada al terminar.
create or replace function public.ux04b_purge() returns integer
language plpgsql security definer set search_path='' as $$
begin raise exception using errcode='40001', message='Fallo ficticio de prueba'; end $$;
select pg_temp.check_cleanup(not public.ux04b_cleanup_tick(),'fallo capturado');
select pg_temp.check_cleanup((select last_error_code='40001' and last_success_at is not null from public.ux04b_cleanup_status),'código sin contenido y éxito anterior conservado');
create or replace function public.ux04b_purge() returns integer
language sql security definer set search_path='' as $$ select 0; $$;
select pg_temp.check_cleanup(public.ux04b_cleanup_tick(),'recuperación siguiente ciclo');
select pg_temp.check_cleanup((select last_error_code is null and last_success_at is not null from public.ux04b_cleanup_status),'alarma resuelta tras éxito');
