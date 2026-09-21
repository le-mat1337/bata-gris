-- La aceptación de invitaciones pasa por el servidor con service_role.
-- Supabase puede conceder EXECUTE a anon/authenticated mediante privilegios
-- predeterminados: revocar solo PUBLIC (0003) no elimina esos permisos directos.
revoke execute on function public.accept_doctor_invitation(text, uuid) from public, anon, authenticated;
grant execute on function public.accept_doctor_invitation(text, uuid) to service_role;
