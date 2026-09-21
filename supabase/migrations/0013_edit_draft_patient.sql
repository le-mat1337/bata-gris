-- Edición atómica de ficha desde borradores, con RLS y sin alterar otras consultas.
begin;
create function public.update_draft_patient(consultation_id_input uuid, patient_input jsonb)
returns void language plpgsql security invoker set search_path = public
as $$
declare
  consultation_row public.consultations%rowtype;
  old_patient public.patients%rowtype;
  new_patient public.patients%rowtype;
  target_patient_id uuid;
begin
  select * into consultation_row from public.consultations
    where id = consultation_id_input and doctor_id = auth.uid() for update;
  if not found then raise exception 'Consultation not found' using errcode = 'P0002'; end if;
  if consultation_row.status <> 'draft' then
    raise exception 'Consultation is not a draft' using errcode = 'P0001';
  end if;

  -- Solo se escriben las columnas enumeradas abajo; nunca IDs del payload.
  new_patient := jsonb_populate_record(null::public.patients, patient_input);
  new_patient.gender := coalesce(new_patient.gender, 'unknown');
  if new_patient.coverage_status = 'without_coverage' then new_patient.coverage := null; end if;
  target_patient_id := consultation_row.patient_id;
  if target_patient_id is not null then
    select * into old_patient from public.patients
      where id = target_patient_id and doctor_id = auth.uid() for update;
    if not found then raise exception 'Patient not found' using errcode = 'P0002'; end if;
    -- Conservar la edad legacy si nunca hubo fecha de nacimiento.
    if old_patient.birth_date is null and new_patient.birth_date is null then
      new_patient.age := old_patient.age;
    end if;
    if row(new_patient.full_name, new_patient.first_name, new_patient.last_name, new_patient.dni, new_patient.birth_date, new_patient.age, new_patient.gender, new_patient.nationality, new_patient.address, new_patient.locality, new_patient.country, new_patient.postal_code, new_patient.phone, new_patient.email, new_patient.coverage, new_patient.coverage_status, new_patient.complementary_studies)
      is not distinct from row(old_patient.full_name, old_patient.first_name, old_patient.last_name, old_patient.dni, old_patient.birth_date, old_patient.age, old_patient.gender, old_patient.nationality, old_patient.address, old_patient.locality, old_patient.country, old_patient.postal_code, old_patient.phone, old_patient.email, old_patient.coverage, old_patient.coverage_status, old_patient.complementary_studies) then
      return;
    end if;
    if exists (select 1 from public.consultations
      where patient_id = target_patient_id and id <> consultation_id_input) then
      target_patient_id := null;
    end if;
  end if;

  if target_patient_id is null then
    insert into public.patients (doctor_id, full_name, first_name, last_name, dni, birth_date, age, gender, nationality, address, locality, country, postal_code, phone, email, coverage, coverage_status, complementary_studies)
      values (auth.uid(), new_patient.full_name, new_patient.first_name, new_patient.last_name, new_patient.dni, new_patient.birth_date, new_patient.age, new_patient.gender, new_patient.nationality, new_patient.address, new_patient.locality, new_patient.country, new_patient.postal_code, new_patient.phone, new_patient.email, new_patient.coverage, new_patient.coverage_status, new_patient.complementary_studies)
      returning id into target_patient_id;
  else
    update public.patients set full_name = new_patient.full_name,
      first_name = new_patient.first_name,
      last_name = new_patient.last_name,
      dni = new_patient.dni,
      birth_date = new_patient.birth_date,
      age = new_patient.age,
      gender = new_patient.gender,
      nationality = new_patient.nationality,
      address = new_patient.address,
      locality = new_patient.locality,
      country = new_patient.country,
      postal_code = new_patient.postal_code,
      phone = new_patient.phone,
      email = new_patient.email,
      coverage = new_patient.coverage,
      coverage_status = new_patient.coverage_status,
      complementary_studies = new_patient.complementary_studies
      where id = target_patient_id and doctor_id = auth.uid();
  end if;
  update public.consultations set patient_id = target_patient_id, last_activity_at = now()
    where id = consultation_id_input;
  insert into public.audit_logs (consultation_id, actor_id, action, before, after)
    values (consultation_id_input, auth.uid(), 'draft_patient_updated', null,
      jsonb_build_object('status', 'draft', 'patient_linked', true));
end;
$$;
revoke all on function public.update_draft_patient(uuid, jsonb) from public;
grant execute on function public.update_draft_patient(uuid, jsonb) to authenticated;
commit;
