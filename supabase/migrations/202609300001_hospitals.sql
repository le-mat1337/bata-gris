-- Hospital tenancy. Existing physicians deliberately get separate fictitious centers.
begin;
create table public.hospitals (
 id uuid primary key default gen_random_uuid(), name text not null check(length(btrim(name)) between 2 and 160),
 zone text not null default 'America/Argentina/Tucuman', active boolean not null default true,
 created_at timestamptz not null default now()
);
create table public.staff_profiles (
 user_id uuid primary key references auth.users(id), hospital_id uuid not null references public.hospitals(id),
 role text not null check(role in ('doctor','secretary')), name text not null, email text not null,
 deactivated_at timestamptz, created_at timestamptz not null default now()
);
insert into public.hospitals(id,name) select id,'Centro ficticio · '||left(name,130) from public.doctors;
insert into public.staff_profiles(user_id,hospital_id,role,name,email,deactivated_at)
 select id,id,'doctor',name,email,deactivated_at from public.doctors;
update public.doctors set organization_id=id;
alter table public.patients add column hospital_id uuid references public.hospitals(id);
update public.patients set hospital_id=doctor_id;
alter table public.patients alter column hospital_id set not null;
-- Retain doctor_id as the historical creator (including secretarial creators), not ownership.
alter table public.patients drop constraint patients_doctor_id_fkey;
alter table public.patients add constraint patients_creator_fkey foreign key(doctor_id) references auth.users(id);
alter table public.patient_registration_attempts drop constraint patient_registration_attempts_doctor_id_fkey;
alter table public.patient_registration_attempts add constraint registration_actor_fkey foreign key(doctor_id) references auth.users(id);
alter table public.consultations add column hospital_id uuid references public.hospitals(id);
update public.consultations set hospital_id=doctor_id;
alter table public.consultations alter column hospital_id set not null;
create index patients_hospital on public.patients(hospital_id,created_at,id);
create index consultations_hospital_patient on public.consultations(hospital_id,patient_id,created_at,id);

create function public.current_hospital() returns uuid language sql stable security definer set search_path='' as $$
 select s.hospital_id from public.staff_profiles s join public.hospitals h on h.id=s.hospital_id
 where s.user_id=auth.uid() and s.deactivated_at is null and h.active
$$;
create function public.staff_role() returns text language sql stable security definer set search_path='' as $$
 select role from public.staff_profiles where user_id=auth.uid() and hospital_id=public.current_hospital()
$$;
create or replace function public.clinical_active() returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(public.staff_role()='doctor',false)
$$;
create function public.hospital_row_guard() returns trigger language plpgsql security definer set search_path='' as $$
declare h uuid;
begin
 if tg_op='UPDATE' then
  if new.hospital_id is distinct from old.hospital_id or new.doctor_id is distinct from old.doctor_id then raise exception 'Pertenencia inmutable' using errcode='23514'; end if;
 else
  select hospital_id into h from public.staff_profiles where user_id=new.doctor_id;
  new.hospital_id:=coalesce(new.hospital_id,h);
  if h is null or new.hospital_id<>h then raise exception 'Hospital incompatible' using errcode='23514'; end if;
 end if;
 if tg_table_name='consultations' and new.patient_id is not null then
  if not exists(select 1 from public.patients where id=new.patient_id and hospital_id=new.hospital_id) then raise exception 'Paciente no disponible' using errcode='23514'; end if;
 end if;
 return new;
end $$;
-- Separate triggers: patient records do not have patient_id.
create function public.patient_hospital_guard() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' then
  if new.hospital_id<>old.hospital_id or new.doctor_id<>old.doctor_id then raise exception 'Pertenencia inmutable' using errcode='23514'; end if;
 else
  new.hospital_id:=coalesce(new.hospital_id,(select hospital_id from public.staff_profiles where user_id=new.doctor_id));
  if new.hospital_id is distinct from (select hospital_id from public.staff_profiles where user_id=new.doctor_id) then raise exception 'Hospital incompatible'; end if;
 end if; return new;
end $$;
create trigger hospital_patient before insert or update on public.patients for each row execute function public.patient_hospital_guard();
create trigger hospital_consultation before insert or update on public.consultations for each row execute function public.hospital_row_guard();

-- Patients remain inaccessible directly to secretaries: administrative reads go through a projection.
drop policy "own patients select" on public.patients;
drop policy "own patients insert" on public.patients;
drop policy "own patients update" on public.patients;
create policy hospital_patients_read on public.patients for select to authenticated using(hospital_id=public.current_hospital());
create policy hospital_patients_insert on public.patients for insert to authenticated with check(hospital_id=public.current_hospital() and doctor_id=auth.uid());
create policy hospital_patients_update on public.patients for update to authenticated using(hospital_id=public.current_hospital()) with check(hospital_id=public.current_hospital());
drop policy "own consultations insert" on public.consultations;
drop policy "own consultations update" on public.consultations;
drop policy clinical_active_consultations on public.consultations;
create policy consultation_insert on public.consultations for insert to authenticated with check(doctor_id=auth.uid() and hospital_id=public.current_hospital());
create policy consultation_update on public.consultations for update to authenticated using(doctor_id=auth.uid()) with check(doctor_id=auth.uid() and hospital_id=public.current_hospital());
create policy clinical_active_consultations on public.consultations as restrictive for all to authenticated using(public.clinical_active() and hospital_id=public.current_hospital()) with check(public.clinical_active() and hospital_id=public.current_hospital() and (patient_id is null or exists(select 1 from public.patients p where p.id=patient_id and p.hospital_id=public.current_hospital())));

alter table public.hospitals enable row level security;
alter table public.staff_profiles enable row level security;
revoke all on public.hospitals,public.staff_profiles from public,anon,authenticated;
grant select on public.hospitals,public.staff_profiles to authenticated;
grant all on public.hospitals,public.staff_profiles to service_role;
create policy own_hospital on public.hospitals for select to authenticated using(id=public.current_hospital() or public.is_app_admin());
create policy staff_visible on public.staff_profiles for select to authenticated using(user_id=auth.uid() or (hospital_id=public.current_hospital() and (public.staff_role()='secretary' or role='doctor')) or public.is_app_admin());
create function public.staff_immutable() returns trigger language plpgsql set search_path='' as $$
begin
 if new.user_id<>old.user_id or new.hospital_id<>old.hospital_id or new.role<>old.role then raise exception 'No se permiten traslados ni cambios de rol'; end if;
 return new;
end $$;
create trigger staff_immutable before update on public.staff_profiles for each row execute function public.staff_immutable();
create function public.sync_doctor_staff() returns trigger language plpgsql security definer set search_path='' as $$
declare hid uuid;
begin
 if tg_op='INSERT' then
  select hospital_id into hid from public.staff_profiles where user_id=new.id and role='doctor';
  if hid is null then
   if exists(select 1 from public.staff_profiles where user_id=new.id) then raise exception 'Rol incompatible'; end if;
   hid:=coalesce(new.organization_id,gen_random_uuid());
   if new.organization_id is null then insert into public.hospitals(id,name) values(hid,'Centro ficticio · '||left(new.name,130)); end if;
   insert into public.staff_profiles(user_id,hospital_id,role,name,email,deactivated_at) values(new.id,hid,'doctor',new.name,new.email,new.deactivated_at);
  end if;
  new.organization_id:=hid;
 else
  if new.organization_id is distinct from old.organization_id then raise exception 'Pertenencia inmutable'; end if;
  update public.staff_profiles set name=new.name,email=new.email,deactivated_at=new.deactivated_at where user_id=new.id;
 end if;
 return new;
end $$;
create trigger sync_doctor_staff before insert or update on public.doctors for each row execute function public.sync_doctor_staff();

create function public.patient_admin_read(p_id uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select case when public.clinical_active() then to_jsonb(p) else to_jsonb(p)-'complementary_studies' end
 from public.patients p where id=p_id and hospital_id=public.current_hospital()
$$;
create table public.hospital_audit (
 id bigint generated always as identity primary key,hospital_id uuid not null references public.hospitals,
 actor_id uuid references auth.users,entity_id uuid,action text not null,details jsonb not null default '{}',created_at timestamptz not null default now()
);
alter table public.hospital_audit enable row level security;
revoke all on public.hospital_audit from public,anon,authenticated;
grant all on public.hospital_audit to service_role;

-- Invitations keep the established one-use link protocol, now carrying an immutable destination and role.
alter table public.doctor_invitations add column hospital_id uuid references public.hospitals;
alter table public.doctor_invitations add column staff_role text not null default 'doctor' check(staff_role in ('doctor','secretary'));
alter table public.doctor_invitations alter column license_number drop not null;
-- Outstanding legacy invitations get a private center, preserving their previous isolation.
insert into public.hospitals(id,name) select id,'Centro ficticio · '||left(name,130) from public.doctor_invitations;
update public.doctor_invitations set hospital_id=id;
alter table public.doctor_invitations alter column hospital_id set not null;
alter table public.password_reset_requests drop constraint password_reset_requests_doctor_id_fkey;
alter table public.password_reset_requests add constraint reset_staff_fkey foreign key(doctor_id) references public.staff_profiles(user_id);

create or replace function public.accept_doctor_invitation(p_token_hash text,p_user_id uuid) returns text language plpgsql security definer set search_path='' as $$
declare i public.doctor_invitations%rowtype;
begin
 select * into i from public.doctor_invitations where token_hash=p_token_hash for update;
 if not found or i.status<>'pending' or i.expires_at<=now() then return 'unavailable'; end if;
 if not exists(select 1 from public.hospitals where id=i.hospital_id and active) or not exists(select 1 from auth.users where id=p_user_id and lower(email)=lower(i.email)) then return 'unavailable'; end if;
 insert into public.staff_profiles(user_id,hospital_id,role,name,email) values(p_user_id,i.hospital_id,i.staff_role,i.name,i.email);
 if i.staff_role='doctor' then
  if nullif(btrim(i.license_number),'') is null then raise exception 'Matrícula requerida'; end if;
  insert into public.doctors(id,name,email,license_number,organization_id) values(p_user_id,i.name,i.email,i.license_number,i.hospital_id);
 end if;
 update public.doctor_invitations set status='accepted',accepted_at=now() where id=i.id;
 insert into public.hospital_audit(hospital_id,actor_id,entity_id,action) values(i.hospital_id,p_user_id,p_user_id,'invitation_accepted');
 return 'ok';
end $$;
revoke all on function public.accept_doctor_invitation(text,uuid) from public,anon,authenticated;
grant execute on function public.accept_doctor_invitation(text,uuid) to service_role;
revoke all on function public.current_hospital(),public.staff_role(),public.patient_admin_read(uuid) from public,anon;
grant execute on function public.current_hospital(),public.staff_role(),public.patient_admin_read(uuid) to authenticated;
revoke all on function public.hospital_row_guard(),public.patient_hospital_guard(),public.sync_doctor_staff(),public.staff_immutable() from public,anon,authenticated,service_role;
commit;
