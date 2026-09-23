-- Solo base descartable; la transacción revierte todas las fixtures.
begin;
create function pg_temp.check(ok boolean, label text) returns void language plpgsql as $$
begin if ok is distinct from true then raise exception 'Fallo: %',label; end if; end $$;
insert into auth.users(id,email) values
('23aa0000-0000-4000-8000-000000000001','compat-a@example.test'),
('23aa0000-0000-4000-8000-000000000002','compat-b@example.test'),
('23aa0000-0000-4000-8000-000000000003','compat-unassigned@example.test');
insert into public.doctors(id,email,name,license_number) values
('23aa0000-0000-4000-8000-000000000001','compat-a@example.test','Ficticio A','QA-A'),
('23aa0000-0000-4000-8000-000000000002','compat-b@example.test','Ficticio B','QA-B');
update public.clinical_result_activation set enabled=false;
update public.ux04b_activation set enabled=true;
insert into public.clinical_preview_doctors(doctor_id) values('23aa0000-0000-4000-8000-000000000001');
set local request.jwt.claim.sub='23aa0000-0000-4000-8000-000000000001';
set local role authenticated;
insert into public.doctors(id,email,name,license_number)
values(auth.uid(),'compat-a@example.test','Perfil actualizado por cliente anterior','QA-NUEVA')
on conflict(id) do update set id=excluded.id,email=excluded.email,name=excluded.name,license_number=excluded.license_number;
select pg_temp.check((select name='Perfil actualizado por cliente anterior' and license_number='QA-NUEVA' from public.doctors where id=auth.uid()),'upsert anterior compatible');
select pg_temp.check(public.clinical_result_available(),'preview habilitada solo para médico seleccionado');
do $$ begin
 begin update public.doctors set email='alterado@example.test' where id=auth.uid();raise exception 'Se permitió email'; exception when insufficient_privilege then null;end;
 begin update public.doctors set id='23aa0000-0000-4000-8000-000000000003' where id=auth.uid();raise exception 'Se permitió identidad'; exception when insufficient_privilege then null;end;
 begin update public.doctors set deactivated_at=now() where id=auth.uid();raise exception 'Se permitió estado'; exception when insufficient_privilege then null;end;
 begin insert into public.clinical_preview_doctors(doctor_id) values(auth.uid());raise exception 'Se permitió activación propia'; exception when insufficient_privilege then null;end;
end $$;
set local request.jwt.claim.sub='23aa0000-0000-4000-8000-000000000002';
select pg_temp.check(not public.clinical_result_available(),'otro médico sin activación');
set local request.jwt.claim.sub='23aa0000-0000-4000-8000-000000000003';
do $$ begin
 begin insert into public.doctors(id,email,name,license_number) values(auth.uid(),'compat-unassigned@example.test','No autorizado','QA');raise exception 'Se permitió autoalta'; exception when insufficient_privilege then null;end;
end $$;
reset role;
insert into public.admin_users(user_id,email) values('23aa0000-0000-4000-8000-000000000003','compat-unassigned@example.test');
set local role authenticated;
insert into public.doctors(id,email,name,license_number) values(auth.uid(),'compat-unassigned@example.test','Admin ficticio','QA-ADMIN');
select pg_temp.check((select count(*)=1 from public.doctors where id=auth.uid()),'bootstrap anterior con rol admin explícito');
reset role;
update public.doctors set deactivated_at=now() where id='23aa0000-0000-4000-8000-000000000001';
set local request.jwt.claim.sub='23aa0000-0000-4000-8000-000000000001';
set local role authenticated;
select pg_temp.check(not public.clinical_result_available(),'médico desactivado sin capacidad');
rollback;
