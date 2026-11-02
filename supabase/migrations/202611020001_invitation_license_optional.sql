-- Piloto (ADR-034): la matrícula deja de ser obligatoria al invitar a un médico. Si la invitación
-- no la trae, la cuenta nace con matrícula vacía y el layout protegido manda al médico a /profile
-- para completarla antes de usar la app. Misma función que 202609300001_hospitals.sql, salvo eso.
begin;
create or replace function public.accept_doctor_invitation(p_token_hash text,p_user_id uuid) returns text language plpgsql security definer set search_path='' as $$
declare i public.doctor_invitations%rowtype;
begin
 select * into i from public.doctor_invitations where token_hash=p_token_hash for update;
 if not found or i.status<>'pending' or i.expires_at<=now() then return 'unavailable'; end if;
 if not exists(select 1 from public.hospitals where id=i.hospital_id and active) or not exists(select 1 from auth.users where id=p_user_id and lower(email)=lower(i.email)) then return 'unavailable'; end if;
 insert into public.staff_profiles(user_id,hospital_id,role,name,email) values(p_user_id,i.hospital_id,i.staff_role,i.name,i.email);
 if i.staff_role='doctor' then
  insert into public.doctors(id,name,email,license_number,organization_id) values(p_user_id,i.name,i.email,coalesce(btrim(i.license_number),''),i.hospital_id);
 end if;
 update public.doctor_invitations set status='accepted',accepted_at=now() where id=i.id;
 insert into public.hospital_audit(hospital_id,actor_id,entity_id,action) values(i.hospital_id,p_user_id,p_user_id,'invitation_accepted');
 return 'ok';
end $$;
revoke all on function public.accept_doctor_invitation(text,uuid) from public,anon,authenticated;
grant execute on function public.accept_doctor_invitation(text,uuid) to service_role;
commit;
