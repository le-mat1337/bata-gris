-- Piloto (ADR-034): «¿Olvidaste tu contraseña?» crea el mismo enlace de un solo uso que genera
-- administración y la app lo manda por mail. La RPC es solo para service_role: la llama la server
-- action pública, que siempre responde lo mismo, así nadie puede averiguar qué mails tienen cuenta.
-- `created_by` nulo identifica la recuperación pedida por la propia persona.
begin;
alter table public.care_password_resets alter column created_by drop not null;

-- Límites de pedidos. Guarda el SHA-256 del mail, no el mail, y se purga sola a los dos días.
create table public.password_reset_asks (
 id bigint generated always as identity primary key,
 mail_hash text not null check(mail_hash ~ '^[a-f0-9]{64}$'),
 created_at timestamptz not null default clock_timestamp()
);
create index password_reset_asks_mail on public.password_reset_asks(mail_hash,created_at);
alter table public.password_reset_asks enable row level security;
revoke all on public.password_reset_asks from public,anon,authenticated,service_role;

create function public.self_password_reset(p_mail text,p_token_hash text) returns jsonb language plpgsql security definer set search_path='' as $$
declare m text:=lower(btrim(coalesce(p_mail,''))); h text; uid uuid; who text; rid uuid; exp timestamptz;
begin
 if char_length(m) not between 3 and 320 or m !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or coalesce(p_token_hash,'') !~ '^[a-f0-9]{64}$' then return '{"status":400}'; end if;
 h:=encode(sha256(convert_to(m,'UTF8')),'hex');
 perform pg_advisory_xact_lock(hashtextextended('self-password-reset',11));
 delete from public.password_reset_asks where created_at<clock_timestamp()-interval '2 days';
 if (select count(*) from public.password_reset_asks where created_at>clock_timestamp()-interval '1 day')>=500
  or (select count(*) from public.password_reset_asks where mail_hash=h and created_at>clock_timestamp()-interval '1 day')>=3
  then return '{"status":429}'; end if;
 insert into public.password_reset_asks(mail_hash) values(h);

 -- Personal activo de un hospital activo, con la cuenta de Auth habilitada.
 select s.user_id,s.name into uid,who from public.staff_profiles s
  join public.hospitals hp on hp.id=s.hospital_id and hp.active
  join auth.users u on u.id=s.user_id
 where lower(btrim(s.email))=m and s.deactivated_at is null and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now());
 if uid is not null then
  update public.password_reset_requests set status='revoked' where doctor_id=uid and status='pending';
  insert into public.password_reset_requests(doctor_id,token_hash,created_by,expires_at)
   values(uid,p_token_hash,null,now()+interval '3 days') returning id,expires_at into rid,exp;
  insert into public.admin_audit_logs(actor_id,action,target_user_id) values(uid,'password_reset_created',uid);
  return jsonb_build_object('status',200,'kind','staff','name',who,'expiresAt',exp);
 end if;

 -- Cuenta del portal de cuidado con acceso vigente. Una recuperación en curso no se reemplaza.
 select p.user_id,p.name into uid,who from public.care_profiles p join auth.users u on u.id=p.user_id
 where lower(btrim(u.email))=m and public.care_has_access(p.user_id);
 if uid is not null and not exists(select 1 from public.care_password_resets where user_id=uid and status='processing') then
  update public.care_password_resets set status='revoked',finished_at=now(),revoked_by=uid where user_id=uid and status='pending';
  insert into public.care_password_resets(user_id,token_hash,created_by) values(uid,p_token_hash,null) returning id,expires_at into rid,exp;
  insert into public.care_access_audit(actor_id,action,reset_id) values(uid,'self_reset',rid);
  return jsonb_build_object('status',200,'kind','care','name',who,'expiresAt',exp);
 end if;
 return '{"status":200}';
end $$;
revoke all on function public.self_password_reset(text,text) from public,anon,authenticated;
grant execute on function public.self_password_reset(text,text) to service_role;
commit;
