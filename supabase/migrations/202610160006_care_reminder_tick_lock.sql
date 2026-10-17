-- CU-06: serialize scheduler/claims at configuration before locking any jobs.
begin;
create or replace function public.care_reminder_tick() returns void language plpgsql security definer set search_path='' as $$
declare c public.care_reminder_config; n timestamptz:=clock_timestamp(); request_id bigint;
begin
 if not pg_try_advisory_xact_lock(6060606) then return; end if;
 -- Claim also locks configuration before jobs. Keep this order through the whole tick.
 update public.care_reminder_config set last_tick=n where singleton returning * into c;
 perform public.care_reminder_maintenance(n);
 if c.enabled then
  perform public.care_reminder_materialize(n);
  if c.url is not null and length(c.secret)>=32 and c.public_key is not null then
   select net.http_post(url:=c.url,headers:=jsonb_build_object('Content-Type','application/json','x-care-worker-secret',c.secret),body:='{}'::jsonb,timeout_milliseconds:=55000) into request_id;
   update public.care_reminder_config set last_request_id=request_id where singleton;
  end if;
 end if;
end $$;
commit;
