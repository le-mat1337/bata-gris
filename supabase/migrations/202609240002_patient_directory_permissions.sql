-- Cloud puede otorgar EXECUTE por defecto a anon y service_role.
-- El directorio se consume únicamente bajo la sesión autenticada y RLS.
revoke all on function public.patient_directory(text,text,text,date,timestamptz,text[],jsonb)
  from public, anon, service_role;
grant execute on function public.patient_directory(text,text,text,date,timestamptz,text[],jsonb)
  to authenticated;
