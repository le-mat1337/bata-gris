-- LOCAL ONLY. Removes fictitious clinical data; never resets Auth or professional accounts.
\set ON_ERROR_STOP on
\if :{?voice_local_reset}
\else
\echo Usar scripts/reset-voice-local.mjs --confirm-fictitious para verificar el destino local.
\quit
\endif
begin;
do $$ begin
 if current_database()<>'postgres' or inet_server_port()<>5432 then raise exception 'Unexpected local database'; end if;
end $$;
create temporary table preserved_accounts as select (select count(*) from auth.users) users,(select count(*) from public.doctors) doctors;
truncate public.patients, public.consultations cascade;
do $$ begin
 if (select users from preserved_accounts)<>(select count(*) from auth.users) or (select doctors from preserved_accounts)<>(select count(*) from public.doctors) then raise exception 'Account counts changed'; end if;
end $$;
commit;
