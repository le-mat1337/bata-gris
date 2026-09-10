-- Ejecutar después de 0012 con psql -v ON_ERROR_STOP=1 -f este_archivo.
-- Fixtures aislados: todo se revierte al terminar.
begin;
insert into auth.users (id) values
  ('aaaaaaaa-0012-4000-8000-000000000001'), ('aaaaaaaa-0012-4000-8000-000000000002');
insert into public.doctors (id, name, license_number, email) values
  ('aaaaaaaa-0012-4000-8000-000000000001', 'Test A', 'TEST-A', 'a@example.invalid'),
  ('aaaaaaaa-0012-4000-8000-000000000002', 'Test B', 'TEST-B', 'b@example.invalid');
insert into public.patients (id, doctor_id) values
  ('bbbbbbbb-0012-4000-8000-000000000001', 'aaaaaaaa-0012-4000-8000-000000000001');
insert into public.consultations (id, doctor_id, patient_id, status) values
  ('cccccccc-0012-4000-8000-000000000001', 'aaaaaaaa-0012-4000-8000-000000000001', 'bbbbbbbb-0012-4000-8000-000000000001', 'draft'),
  ('cccccccc-0012-4000-8000-000000000002', 'aaaaaaaa-0012-4000-8000-000000000002', null, 'draft'),
  ('cccccccc-0012-4000-8000-000000000003', 'aaaaaaaa-0012-4000-8000-000000000001', null, 'summarized'),
  ('cccccccc-0012-4000-8000-000000000004', 'aaaaaaaa-0012-4000-8000-000000000001', null, 'ai_generated'),
  ('cccccccc-0012-4000-8000-000000000005', 'aaaaaaaa-0012-4000-8000-000000000001', null, 'validated'),
  ('cccccccc-0012-4000-8000-000000000006', 'aaaaaaaa-0012-4000-8000-000000000001', null, 'transcribed');
insert into public.audit_logs (consultation_id, actor_id, action) values
  ('cccccccc-0012-4000-8000-000000000001', 'aaaaaaaa-0012-4000-8000-000000000001', 'consultation_created');
insert into public.consultation_usage_events (consultation_id, doctor_id, event_type) values
  ('cccccccc-0012-4000-8000-000000000001', 'aaaaaaaa-0012-4000-8000-000000000001', 'consultation_created');
set local role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-0012-4000-8000-000000000001', true);
do $$
declare affected integer;
begin
  -- Un DELETE sin filtro de estado sigue limitado por RLS.
  delete from public.consultations where id::text like 'cccccccc-0012-%';
  get diagnostics affected = row_count;
  if affected <> 1 then raise exception 'Solo debe eliminarse el borrador propio'; end if;
  if not exists (select 1 from public.patients where id = 'bbbbbbbb-0012-4000-8000-000000000001') then
    raise exception 'Debe conservarse el paciente';
  end if;
  if (select count(*) from public.audit_logs where actor_id = auth.uid() and consultation_id is null) <> 2 then
    raise exception 'Deben conservarse auditoría y evento de eliminación';
  end if;
  if not exists (select 1 from public.consultation_usage_events where doctor_id = auth.uid() and consultation_id is null) then
    raise exception 'Debe conservarse la métrica';
  end if;
end $$;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-0012-4000-8000-000000000002', true);
do $$
begin
  if not exists (select 1 from public.consultations where id = 'cccccccc-0012-4000-8000-000000000002') then
    raise exception 'No debe eliminarse el borrador ajeno';
  end if;
  if exists (select 1 from public.audit_logs where actor_id = 'aaaaaaaa-0012-4000-8000-000000000001') then
    raise exception 'No debe exponerse auditoría ajena desvinculada';
  end if;
end $$;
rollback;
