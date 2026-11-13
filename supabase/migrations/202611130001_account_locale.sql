-- ADR-042: idioma de la interfaz por cuenta (es-AR / en-US), para médicos, administración y cuidado.
-- Aditiva. La fila es la fuente de verdad; se copia a auth.users.raw_app_meta_data.ui_locale para que el proxy,
-- que ya llama a auth.getUser() en cada pedido, conozca el idioma sin otra consulta. app_metadata no lo puede
-- escribir el cliente.
begin;

create table public.account_preferences (
 user_id uuid primary key references auth.users on delete cascade,
 ui_locale text not null check(ui_locale in ('es-AR','en-US')),
 updated_at timestamptz not null default now()
);
alter table public.account_preferences enable row level security;
revoke all on public.account_preferences from public,anon,authenticated;
-- Correos de recuperación iniciados por administración: el servidor lee el idioma de la cuenta destino.
grant select on public.account_preferences to service_role;

-- Voz del cuidado: `variant` guarda la variante regional elegida (vos/tú) y `locale` pasa a ser el idioma efectivo
-- que leen los avisos push y el contexto de bienestar (202610160001, 202611070001, 202610170013), que así no cambian:
-- interfaz en inglés → en-US; interfaz en español → la variante (o es-AR).
alter table public.care_assist_preferences add column variant text check(variant in ('es-AR','es-MX','es-ES'));
update public.care_assist_preferences set variant=locale where variant is null;
alter table public.care_assist_preferences drop constraint care_assist_preferences_locale_check;
alter table public.care_assist_preferences add constraint care_assist_preferences_locale_check
 check(locale in ('es-AR','es-MX','es-ES','en-US'));

-- Copia el idioma a la cuenta y al idioma efectivo de la voz (solo si la persona tiene perfil de cuidado).
create function public.account_locale_apply(p_user uuid,p_locale text) returns void
language plpgsql security definer set search_path='' as $$
begin
 insert into public.account_preferences(user_id,ui_locale) values(p_user,p_locale)
  on conflict(user_id) do update set ui_locale=excluded.ui_locale,updated_at=now();
 update auth.users set raw_app_meta_data=coalesce(raw_app_meta_data,'{}'::jsonb)||jsonb_build_object('ui_locale',p_locale)
  where id=p_user;
 if exists(select 1 from public.care_profiles where user_id=p_user) then
  insert into public.care_assist_preferences(actor_id,locale) values(p_user,case when p_locale='en-US' then 'en-US' else 'es-AR' end)
   on conflict(actor_id) do update set locale=case when p_locale='en-US' then 'en-US' else coalesce(public.care_assist_preferences.variant,'es-AR') end;
 end if;
end $$;
revoke all on function public.account_locale_apply(uuid,text) from public,anon,authenticated,service_role;

-- Lee (sin parámetro) o fija el idioma de la propia cuenta. Un idioma no admitido no cambia nada.
create function public.account_locale(p_locale text default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare chosen text;
begin
 if auth.uid() is null then return null; end if;
 if p_locale is not null then
  if p_locale not in ('es-AR','en-US') then return null; end if;
  perform public.account_locale_apply(auth.uid(),p_locale);
 end if;
 select ui_locale into chosen from public.account_preferences where user_id=auth.uid();
 return jsonb_build_object('locale',chosen);
end $$;
revoke all on function public.account_locale(text) from public,anon,service_role;
grant execute on function public.account_locale(text) to authenticated;

-- Idioma inicial de una cuenta nueva (aceptar invitación, primer ingreso con Google): solo si no eligió uno.
create function public.account_locale_init(p_user uuid,p_locale text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if p_user is null or p_locale not in ('es-AR','en-US')
  or exists(select 1 from public.account_preferences where user_id=p_user) then return false; end if;
 perform public.account_locale_apply(p_user,p_locale);
 return true;
end $$;
revoke all on function public.account_locale_init(uuid,text) from public,anon,authenticated;
grant execute on function public.account_locale_init(uuid,text) to service_role;

-- La variante de voz ya no pisa el idioma efectivo cuando la interfaz está en inglés.
create or replace function public.care_assist_preference(p_locale text default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare chosen text; chosen_variant text; ui text;
begin
 if not public.care_account_enabled(auth.uid()) or not exists(select 1 from public.care_profiles where user_id=auth.uid()) then return null; end if;
 select ui_locale into ui from public.account_preferences where user_id=auth.uid();
 if p_locale is not null then
  if p_locale not in ('es-AR','es-MX','es-ES') then return null; end if;
  insert into public.care_assist_preferences(actor_id,locale,variant)
   values(auth.uid(),case when ui='en-US' then 'en-US' else p_locale end,p_locale)
   on conflict(actor_id) do update set variant=excluded.variant,
    locale=case when ui='en-US' then 'en-US' else excluded.variant end;
 end if;
 select locale,variant into chosen,chosen_variant from public.care_assist_preferences where actor_id=auth.uid();
 return jsonb_build_object('locale',coalesce(chosen,case when ui='en-US' then 'en-US' else 'es-AR' end),
  'variant',coalesce(chosen_variant,'es-AR'),'now',now());
end $$;
revoke all on function public.care_assist_preference(text) from public,anon,service_role;
grant execute on function public.care_assist_preference(text) to authenticated;

commit;
