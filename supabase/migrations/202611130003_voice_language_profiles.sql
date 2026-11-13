-- ADR-042: los trabajos nuevos de una consulta en inglés (voice_sessions.language='en', 202611130002) usan los perfiles
-- en inglés: transcripción gpt-4o-transcribe y análisis gpt-6.1-sol, ambos con 'voice-consultation.en.v1'. Las
-- consultas en español conservan exactamente lo que fija 202610050001 (transcripción v1, análisis Sol/v2).
-- En Cloud, publicar ANTES el worker que conoce los perfiles en inglés (como ya exigía 202610050001): un worker
-- anterior rechaza esos trabajos como perfil desconocido y la consulta en inglés falla por el circuito de reintentos.
-- Solo cambian los trabajos nuevos; los existentes, sus reintentos (UPDATE) y las revisiones confirmadas no cambian.
-- La definición es la de 202610050001 sin cambios más el bloque del idioma. to_jsonb(new) tolera filas sin
-- consultation_id: supabase/tests/voice_analysis_profiles.sql aplica esta función a una tabla temporal.
begin;

create or replace function public.voice_job_metadata() returns trigger
language plpgsql set search_path='' as $$
begin
 if new.kind='transcribe' then
  new.model:='gpt-4o-transcribe';
  new.prompt_version:='voice-consultation.v1';
 else
  new.model:='gpt-6.1-sol';
  new.prompt_version:='voice-consultation.v2';
 end if;
 if exists(select 1 from public.voice_sessions s
  where s.consultation_id=(to_jsonb(new)->>'consultation_id')::uuid and s.language='en') then
  new.prompt_version:='voice-consultation.en.v1';
 end if;
 return new;
end $$;
revoke all on function public.voice_job_metadata() from public,anon,authenticated,service_role;

commit;
