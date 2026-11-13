-- ADR-042: el borrador inicial de una consulta (public.voice_empty(), que inserta voice_start) trae el único texto
-- fijo «Información insuficiente» en triage.rationale. En una sesión en inglés se guarda en inglés desde el inicio,
-- así una consulta finalizada sin IA no queda con ese texto en español y el modelo no lo recibe en el borrador.
-- Aditiva: reemplaza la función del trigger de 202611130002 (mismo trigger, mismo comportamiento para 'es').
begin;

create or replace function public.voice_session_language() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if tg_op='INSERT' then
  new.language:=coalesce((select case when p.ui_locale='en-US' then 'en' else 'es' end
   from public.account_preferences p where p.user_id=new.doctor_id),'es');
  if new.language='en' and new.document#>>'{triage,rationale}'='Información insuficiente' then
   new.document:=jsonb_set(new.document,'{triage,rationale}','"Insufficient information"');
  end if;
 else
  new.language:=old.language;
 end if;
 return new;
end $$;
revoke all on function public.voice_session_language() from public,anon,authenticated,service_role;

commit;
