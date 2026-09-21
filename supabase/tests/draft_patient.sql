-- Fixtures ficticios y rollback: ejecutar después de 0013.
begin;
insert into auth.users (id) values ('aaaaaaaa-0013-4000-8000-000000000001'), ('aaaaaaaa-0013-4000-8000-000000000002');
insert into public.doctors (id, name, license_number, email) values
 ('aaaaaaaa-0013-4000-8000-000000000001', 'Test', 'TEST', 'a@example.invalid'),
 ('aaaaaaaa-0013-4000-8000-000000000002', 'Test', 'TEST', 'b@example.invalid');
insert into public.patients (id, doctor_id, full_name, phone) values
 ('bbbbbbbb-0013-4000-8000-000000000001', 'aaaaaaaa-0013-4000-8000-000000000001', 'Original', '123');
insert into public.consultations (id, doctor_id, patient_id, status) values
 ('cccccccc-0013-4000-8000-000000000001', 'aaaaaaaa-0013-4000-8000-000000000001', 'bbbbbbbb-0013-4000-8000-000000000001', 'draft'),
 ('cccccccc-0013-4000-8000-000000000002', 'aaaaaaaa-0013-4000-8000-000000000001', 'bbbbbbbb-0013-4000-8000-000000000001', 'validated'),
 ('cccccccc-0013-4000-8000-000000000003', 'aaaaaaaa-0013-4000-8000-000000000002', null, 'draft'),
 ('cccccccc-0013-4000-8000-000000000004', 'aaaaaaaa-0013-4000-8000-000000000001', null, 'draft');
set local role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-0013-4000-8000-000000000001', true);
select public.update_draft_patient('cccccccc-0013-4000-8000-000000000001', '{"full_name":"Corregido", "first_name":"Corregido", "gender":"female", "phone":null}');
do $$
declare linked uuid;
begin
 select patient_id into linked from public.consultations where id = 'cccccccc-0013-4000-8000-000000000001';
 if linked = 'bbbbbbbb-0013-4000-8000-000000000001' then raise exception 'Debe separarse la ficha compartida'; end if;
 if not exists (select 1 from public.patients where id = linked and full_name = 'Corregido' and phone is null) then raise exception 'Debe guardar y vaciar campos'; end if;
 if not exists (select 1 from public.patients where id = 'bbbbbbbb-0013-4000-8000-000000000001' and full_name = 'Original' and phone = '123') then raise exception 'No debe cambiar otra consulta'; end if;
 perform public.update_draft_patient('cccccccc-0013-4000-8000-000000000001', '{"full_name":"Segunda edición"}');
 if (select patient_id from public.consultations where id = 'cccccccc-0013-4000-8000-000000000001') <> linked then raise exception 'No duplicar ficha exclusiva'; end if;
 begin
  perform public.update_draft_patient('cccccccc-0013-4000-8000-000000000002', '{}');
  raise exception 'Permitió editar validada' using errcode = 'XX000';
 exception when sqlstate 'P0001' then null; end;
 begin
  perform public.update_draft_patient('cccccccc-0013-4000-8000-000000000003', '{}');
  raise exception 'Permitió editar ajena' using errcode = 'XX000';
 exception when sqlstate 'P0002' then null; end;
 perform public.update_draft_patient('cccccccc-0013-4000-8000-000000000004', '{"full_name":"Nuevo", "doctor_id":"aaaaaaaa-0013-4000-8000-000000000002"}');
 if not exists (select 1 from public.consultations c join public.patients p on p.id = c.patient_id
   where c.id = 'cccccccc-0013-4000-8000-000000000004' and p.doctor_id = auth.uid() and p.full_name = 'Nuevo') then
   raise exception 'Debe agregar paciente propio al borrador anónimo'; end if;
end $$;
rollback;
