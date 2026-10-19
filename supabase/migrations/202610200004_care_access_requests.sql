-- «¿No tenés código? Solicitar demo» de la landing del prototipo: guarda solo el mail para que
-- administración decida si invita. Nunca da acceso por sí mismo. Escritura pública acotada.
begin;
create table public.care_access_requests (
 id uuid primary key default gen_random_uuid(),
 mail text not null check(char_length(mail) between 3 and 320 and mail ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
 created_at timestamptz not null default clock_timestamp(),
 reviewed_at timestamptz
);
create unique index care_access_requests_daily on public.care_access_requests(lower(mail),((created_at at time zone 'UTC')::date));
alter table public.care_access_requests enable row level security;
revoke all on public.care_access_requests from public,anon,authenticated,service_role;

create function public.care_request_access(p_mail text) returns jsonb language plpgsql security definer set search_path='' as $$
declare m text:=lower(btrim(coalesce(p_mail,'')));
begin
 if char_length(m) not between 3 and 320 or m !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then return '{"status":400}'; end if;
 perform pg_advisory_xact_lock(hashtextextended('care-access-requests',7));
 if (select count(*) from public.care_access_requests where created_at>clock_timestamp()-interval '1 day')>=500 then return '{"status":429}'; end if;
 insert into public.care_access_requests(mail) values(m) on conflict do nothing;
 return '{"status":200}';
end $$;

create function public.care_access_requests_list() returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.admin_users where user_id=auth.uid()) then return '{"status":404}'; end if;
 return jsonb_build_object('status',200,'items',coalesce((select jsonb_agg(jsonb_build_object('id',id,'mail',mail,'at',created_at) order by created_at desc)
  from (select * from public.care_access_requests where reviewed_at is null order by created_at desc limit 200) r),'[]'));
end $$;

revoke all on function public.care_request_access(text),public.care_access_requests_list() from public,anon,authenticated,service_role;
grant execute on function public.care_request_access(text) to anon,authenticated;
grant execute on function public.care_access_requests_list() to authenticated;
commit;
