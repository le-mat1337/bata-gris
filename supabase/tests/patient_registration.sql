-- Solo fixtures sintéticos y rollback. Ejecutar después de 20260925203524.
begin;
insert into auth.users (id) values ('aaaaaaaa-0925-4000-8000-000000000001'),('aaaaaaaa-0925-4000-8000-000000000002');
insert into public.doctors(id,name,license_number,email) values
 ('aaaaaaaa-0925-4000-8000-000000000001','Ficticio','TEST','alta-a@example.invalid'),
 ('aaaaaaaa-0925-4000-8000-000000000002','Ficticio','TEST','alta-b@example.invalid');
insert into public.patients(id,doctor_id,full_name,dni,document_type,document_country,nationalities,nationality,contact_owner,responsible_name,responsible_relationship,apartment) values
 ('bbbbbbbb-0925-4000-8000-000000000001','aaaaaaaa-0925-4000-8000-000000000001','Original ficticio','00123456','passport','US','{AR,US}','Argentina, Estados Unidos','responsible','Responsable ficticio','Madre','2 B'),
 ('bbbbbbbb-0925-4000-8000-000000000002','aaaaaaaa-0925-4000-8000-000000000002','Ajeno ficticio','00123456','passport','US','{}',null,'patient',null,null,null);
insert into public.consultations(id,doctor_id,patient_id,status) values
 ('cccccccc-0925-4000-8000-000000000001','aaaaaaaa-0925-4000-8000-000000000001','bbbbbbbb-0925-4000-8000-000000000001','draft'),
 ('cccccccc-0925-4000-8000-000000000002','aaaaaaaa-0925-4000-8000-000000000001','bbbbbbbb-0925-4000-8000-000000000001','draft');
set local role authenticated;
select set_config('request.jwt.claim.sub','aaaaaaaa-0925-4000-8000-000000000001',true);
do $$
declare result jsonb; again jsonb; linked uuid; document jsonb := '{"full_name":"Alta ficticia","dni":"00.123.456","document_type":"passport","document_country":"US"}';
begin
 if (select count(*) from public.patient_document_matches('passport','US','00-123.456')) <> 1 then raise exception 'Falla normalización o aislamiento'; end if;
 if (select count(*) from public.patient_document_matches('dni','US','00123456')) <> 0 then raise exception 'Mezcla tipos'; end if;
 if (select count(*) from public.patient_document_matches('passport','AR','00123456')) <> 0 then raise exception 'Mezcla países'; end if;
 result := public.register_patient(document,'dddddddd-0925-4000-8000-000000000001');
 if result->>'code' <> 'document_match' then raise exception 'Debe pedir confirmación'; end if;
 result := public.register_patient(document,'dddddddd-0925-4000-8000-000000000001',array['bbbbbbbb-0925-4000-8000-000000000001'::uuid]);
 if result->>'patientId' is null then raise exception 'No creó ficha separada'; end if;
 again := public.register_patient(document,'dddddddd-0925-4000-8000-000000000001');
 if result <> again then raise exception 'Reintento no idempotente'; end if;
 again := public.register_patient(document,'dddddddd-0925-4000-8000-000000000002',array['bbbbbbbb-0925-4000-8000-000000000001'::uuid]);
 if again->>'code' <> 'document_match' then raise exception 'No detectó la nueva coincidencia'; end if;
 perform public.update_draft_patient('cccccccc-0925-4000-8000-000000000001','{"full_name":"Corregido ficticio","dni":"00123456","nationality":"Argentina, Estados Unidos","phone":"+14155552671"}');
 select patient_id into linked from public.consultations where id='cccccccc-0925-4000-8000-000000000001';
 if linked='bbbbbbbb-0925-4000-8000-000000000001' then raise exception 'Modificó ficha compartida'; end if;
 if not exists(select 1 from public.patients where id=linked and document_type='passport' and document_country='US' and nationalities='{AR,US}' and responsible_name='Responsable ficticio' and apartment='2 B') then raise exception 'Perdió metadatos en copia'; end if;
end;
$$;
rollback;
