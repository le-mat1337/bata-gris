begin;
create function public.hospital_history(p_patient uuid,p_page int default 1,p_status text default 'all',p_oldest boolean default false,p_from timestamptz default null,p_until timestamptz default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if not public.clinical_active() then return '{"status":403}'; end if;
 if not exists(select 1 from public.patients where id=p_patient and hospital_id=public.current_hospital()) then return '{"status":404}'; end if;
 if p_page not between 1 and 1000000 or p_status not in ('all','pending','validated') then return '{"status":400}'; end if;
 with rows as materialized (
 select c.id,c.created_at,c.doctor_id,s.name as author,
 case when c.doctor_id=auth.uid() then c.status::text when r.snapshot is not null then 'validated' else c.status::text end status,
 r.snapshot as doctor_validated_output,
 case when c.doctor_id=auth.uid() then v.document end draft,
 c.doctor_id=auth.uid() as editable
 from public.consultations c join public.staff_profiles s on s.user_id=c.doctor_id
 left join lateral(select snapshot from public.voice_revisions where consultation_id=c.id order by revision desc limit 1) r on true
 left join public.voice_sessions v on v.consultation_id=c.id and c.doctor_id=auth.uid()
 where c.patient_id=p_patient and c.hospital_id=public.current_hospital() and (c.doctor_id=auth.uid() or r.snapshot is not null)
 and (p_from is null or c.created_at>=p_from) and (p_until is null or c.created_at<p_until)
 ), filtered as (select * from rows where p_status='all' or (p_status='validated' and status='validated') or (p_status='pending' and status<>'validated')),
 page as (select * from filtered order by case when p_oldest then created_at end asc,case when not p_oldest then created_at end desc,id offset (p_page-1)*5 limit 5)
 select jsonb_build_object('status',200,'total',(select count(*) from filtered),'rows',coalesce((select jsonb_agg(to_jsonb(page)) from page),'[]')) into result;
 return result;
end $$;
create function public.confirmed_document(p_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare snap jsonb; h uuid;
begin
 if not public.clinical_active() then return null; end if;
 select c.hospital_id,r.snapshot into h,snap from public.consultations c join lateral(select snapshot from public.voice_revisions where consultation_id=c.id order by revision desc limit 1) r on true
 where c.id=p_id and c.hospital_id=public.current_hospital();
 if snap is not null then insert into public.hospital_audit(hospital_id,actor_id,entity_id,action) values(h,auth.uid(),p_id,'confirmed_document_read'); end if;
 return snap;
end $$;
revoke all on function public.hospital_history(uuid,int,text,boolean,timestamptz,timestamptz),public.confirmed_document(uuid) from public,anon,service_role;
grant execute on function public.hospital_history(uuid,int,text,boolean,timestamptz,timestamptz),public.confirmed_document(uuid) to authenticated;
commit;
