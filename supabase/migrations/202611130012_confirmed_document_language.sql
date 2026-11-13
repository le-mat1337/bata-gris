-- ADR-042: confirmed_document también devuelve el idioma de la consulta, para que el PDF que descarga otro profesional
-- del hospital lleve los rótulos en el idioma del documento (voice_sessions solo la lee quien grabó, por RLS).
-- Aditiva: misma firma, mismo control de hospital y misma auditoría que 202609300004; las sesiones sin idioma son 'es'.
begin;
create or replace function public.confirmed_document(p_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare snap jsonb; h uuid; lang text;
begin
 if not public.clinical_active() then return null; end if;
 select c.hospital_id,r.snapshot,coalesce(s.language,'es') into h,snap,lang from public.consultations c
 join lateral(select snapshot from public.voice_revisions where consultation_id=c.id order by revision desc limit 1) r on true
 left join public.voice_sessions s on s.consultation_id=c.id
 where c.id=p_id and c.hospital_id=public.current_hospital();
 if snap is not null then insert into public.hospital_audit(hospital_id,actor_id,entity_id,action) values(h,auth.uid(),p_id,'confirmed_document_read'); end if;
 return case when snap is null then null else snap||jsonb_build_object('language',lang) end;
end $$;
revoke all on function public.confirmed_document(uuid) from public,anon,service_role;
grant execute on function public.confirmed_document(uuid) to authenticated;
commit;
