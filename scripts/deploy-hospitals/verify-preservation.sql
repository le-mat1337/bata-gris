do $$ declare s jsonb; item record; actual text; begin
 select checkpoint into strict s from deployment_private.hospital_rollout where singleton;
 if s is null then raise exception 'Checkpoint missing'; end if;
 for item in select * from jsonb_each_text(s->'doctors') loop
  select md5((to_jsonb(d)-'organization_id'-'updated_at')::text) into actual from public.doctors d where id=item.key::uuid;
  if actual is distinct from item.value then raise exception 'Doctor changed: %',item.key; end if;
 end loop;
 for item in select * from jsonb_each_text(s->'patients') loop
  -- The hospital backfill runs the existing administrative trigger once per patient.
  -- Compare the original payload with exactly that one version increment accounted for.
  select md5(((to_jsonb(p)-'hospital_id'-'updated_at')||jsonb_build_object('admin_version',p.admin_version-1))::text) into actual from public.patients p where id=item.key::uuid;
  if actual is distinct from item.value then raise exception 'Patient changed: %',item.key; end if;
 end loop;
 for item in select * from jsonb_each_text(s->'consultations') loop
  select md5((to_jsonb(c)-'hospital_id'-'updated_at')::text) into actual from public.consultations c where id=item.key::uuid;
  if actual is distinct from item.value then raise exception 'Consultation changed: %',item.key; end if;
 end loop;
 for item in select * from jsonb_each_text(s->'credentials') loop
  select md5(coalesce(encrypted_password,'')) into actual from auth.users where id=item.key::uuid;
  if actual is distinct from item.value then raise exception 'Credentials changed: %',item.key; end if;
 end loop;
 if exists(select 1 from public.doctors d left join public.staff_profiles s on s.user_id=d.id where s.role is distinct from 'doctor' or s.hospital_id is distinct from d.organization_id)
 or exists(select 1 from public.patients p join public.staff_profiles s on s.user_id=p.doctor_id where p.hospital_id<>s.hospital_id)
 or exists(select 1 from public.consultations c join public.staff_profiles s on s.user_id=c.doctor_id where c.hospital_id<>s.hospital_id)
 then raise exception 'Hospital membership mismatch'; end if;
end $$;
select 'Original accounts, credentials, patients and consultations preserved' as result;
