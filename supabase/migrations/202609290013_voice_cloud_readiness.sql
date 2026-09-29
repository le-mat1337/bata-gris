-- Cloud does not necessarily preinstall pg_net, unlike the local Supabase stack.
create extension if not exists pg_net with schema extensions;
-- A manual confirmation seals capture even when no audio exists. Its amendment
-- may start its first recording; unseal only when allocating that new capture.
do $$ declare definition text; needle text:='set capture_id=(p_request->>''captureId'')::uuid,consent_at=now(),capture_expires_at=now()+interval ''24 hours''';
begin
 select pg_get_functiondef('public.voice_command(uuid,jsonb)'::regprocedure) into definition;
 if position(needle in definition)=0 then raise exception 'Unexpected voice_command definition'; end if;
 execute replace(definition,needle,'set capture_sealed=false,capture_id=(p_request->>''captureId'')::uuid,consent_at=now(),capture_expires_at=now()+interval ''24 hours''');
end $$;
