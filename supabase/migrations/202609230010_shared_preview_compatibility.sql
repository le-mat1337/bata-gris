-- Compatibilidad durante la convivencia de la app publicada y la preview.
-- El cliente anterior guarda el perfil con UPSERT(id,email,name,license_number).
-- Se permite repetir id/email, nunca cambiar identidad, habilitar cuentas ni
-- crear un perfil propio sin la autorización administrativa existente.
create function public.clinical_profile_write_guard() returns trigger
language plpgsql security definer set search_path='' as $$
declare existing public.doctors%rowtype;
begin
  if current_setting('role',true)='authenticated' or auth.role()='authenticated' then
    if new.id is distinct from auth.uid() then
      raise exception using errcode='42501',message='Perfil no disponible';
    end if;
    if tg_op='UPDATE' then
      if new.id is distinct from old.id or new.email is distinct from old.email
        or new.deactivated_at is distinct from old.deactivated_at
        or new.organization_id is distinct from old.organization_id
        or new.created_at is distinct from old.created_at then
        raise exception using errcode='42501',message='Campo de perfil no editable';
      end if;
    else
      select * into existing from public.doctors where id=new.id;
      if found then
        if new.email is distinct from existing.email then
          raise exception using errcode='42501',message='Campo de perfil no editable';
        end if;
      elsif not public.is_app_admin() then
        raise exception using errcode='42501',message='Perfil no asignado';
      end if;
    end if;
  end if;
  return new;
end $$;
revoke all on function public.clinical_profile_write_guard() from public,anon,authenticated,service_role;
create trigger clinical_profile_write_guard before insert or update on public.doctors
for each row execute function public.clinical_profile_write_guard();
grant insert(id,email,name,license_number),update(id,email) on public.doctors to authenticated;

-- Una preview que comparte DB puede probarse con un médico explícito sin
-- encender globalmente las escrituras v2. La tabla solo la gestiona el operador.
create table public.clinical_preview_doctors(
  doctor_id uuid primary key references public.doctors(id),
  enabled_at timestamptz not null default clock_timestamp()
);
alter table public.clinical_preview_doctors enable row level security;
revoke all on public.clinical_preview_doctors from public,anon,authenticated,service_role;
create or replace function public.clinical_result_available() returns boolean
language sql stable security definer set search_path='' as $$
  select public.clinical_active() and public.ux04b_available() and (
    coalesce((select enabled from public.clinical_result_activation where id),false)
    or exists(select 1 from public.clinical_preview_doctors where doctor_id=auth.uid())
  );
$$;
