-- ADR-042: cada consulta por voz guarda su idioma al iniciarse ('es' o 'en'), tomado del idioma de la interfaz del
-- médico. Define el perfil de transcripción y análisis y los rótulos del PDF. No cambia después: lo guardado no se
-- retraduce. Aditiva: las sesiones existentes quedan en 'es'. Un trigger lo fija para no redefinir voice_start.
begin;

alter table public.voice_sessions add column language text not null default 'es' check(language in ('es','en'));

create function public.voice_session_language() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if tg_op='INSERT' then
  new.language:=coalesce((select case when p.ui_locale='en-US' then 'en' else 'es' end
   from public.account_preferences p where p.user_id=new.doctor_id),'es');
 else
  new.language:=old.language;
 end if;
 return new;
end $$;
revoke all on function public.voice_session_language() from public,anon,authenticated,service_role;
create trigger voice_session_language before insert or update of language on public.voice_sessions
 for each row execute function public.voice_session_language();

commit;
