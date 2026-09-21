-- ADR-022 revisada 2026-09-21. Limpieza automática; sin tratamiento especial de backups.
-- Requiere 202609180001. No habilita la persistencia: se verifica el job antes de activar.
create extension if not exists pg_cron with schema pg_catalog;

create table public.ux04b_cleanup_status (
  singleton boolean primary key default true check (singleton),
  last_attempt_at timestamptz,
  last_success_at timestamptz,
  last_error_code text
);
insert into public.ux04b_cleanup_status(singleton) values (true);
alter table public.ux04b_cleanup_status enable row level security;
revoke all on public.ux04b_cleanup_status from public, anon, authenticated, service_role;

create function public.ux04b_cleanup_tick() returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  -- Serializar también ejecuciones técnicas de comprobación con el job periódico.
  perform pg_advisory_xact_lock(210001, 4);
  begin
    perform public.ux04b_purge();
    update public.ux04b_cleanup_status set last_attempt_at=clock_timestamp(),
      last_success_at=clock_timestamp(),last_error_code=null where singleton;
    return true;
  exception when others then
    -- El subbloque revierte toda la purga; el siguiente ciclo reintenta automáticamente.
    -- Solo código técnico: sin mensaje SQL, IDs, textos ni contenido clínico.
    update public.ux04b_cleanup_status set last_attempt_at=clock_timestamp(),
      last_error_code=sqlstate where singleton;
    raise warning 'UX04B: fallo de limpieza automática, SQLSTATE %', sqlstate;
    return false;
  end;
end $$;
revoke all on function public.ux04b_cleanup_tick() from public, anon, authenticated, service_role;

select cron.schedule('ux04b-purge-expired', '*/5 * * * *', 'select public.ux04b_cleanup_tick();');

-- Vista exclusivamente operativa para /admin. El service role solo lee este resumen;
-- no recibe acceso al contenido parcial ni permiso para ejecutar la purga.
create view public.ux04b_cleanup_health as
select s.last_attempt_at,s.last_success_at,s.last_error_code,
  exists(select 1 from cron.job j where j.jobname='ux04b-purge-expired' and j.active
    and j.schedule='*/5 * * * *' and j.command='select public.ux04b_cleanup_tick();') as scheduled
from public.ux04b_cleanup_status s where singleton;
revoke all on public.ux04b_cleanup_health from public, anon, authenticated, service_role;
grant select on public.ux04b_cleanup_health to service_role;
