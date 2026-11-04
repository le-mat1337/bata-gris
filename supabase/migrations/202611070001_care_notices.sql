-- C2b (minuta UX de la CEO del 29/10, ADR-041): avisos de la cuenta sobre el canal de CU-06. «Tenés N cosas para hoy» a
-- la hora elegida (8:00 por defecto) y el recordatorio del check-in semanal (domingo 20:00 por defecto). Son de la
-- cuidadora, no de una persona cuidada: una preferencia por cuenta, con los dispositivos, la pausa de cuenta, la
-- configuración, el cron y el worker de CU-06. Tablas propias para no tocar el motor de medicación, que está atado a una
-- organización de CU-03. El número del aviso lo calcula el worker con las reglas de «Tu día de hoy» (lib/care/hoy.ts)
-- sobre los datos que devuelve la autorización. Aditiva; el canal sigue apagado mientras care_reminder_config lo esté.
begin;
create table public.care_notice_preferences(
 actor_id uuid primary key references auth.users,
 version int not null check(version>0),
 dia boolean not null,
 dia_hora text not null check(dia_hora ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
 semana boolean not null,
 semana_dia smallint not null check(semana_dia between 0 and 6),
 semana_hora text not null check(semana_hora ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
 zona text not null check(char_length(zona) between 1 and 64),
 devices uuid[] not null check(cardinality(devices)<=5),
 since timestamptz not null default now(),
 generated_at timestamptz
);
create index care_notice_generation on public.care_notice_preferences(generated_at nulls first) where dia or semana;
-- Un dispositivo borrado por la retención de CU-06 se lleva sus avisos de cuenta.
create table public.care_notice_jobs(
 id uuid primary key default gen_random_uuid(),
 actor_id uuid not null references auth.users,
 kind text not null check(kind in ('dia','semana')),
 day date not null,
 preference_version int not null,
 device_id uuid not null references public.care_reminder_devices on delete cascade,
 due_at timestamptz not null, expires_at timestamptz not null,
 state text not null check(state in ('scheduled','processing','accepted','temporary_failure','permanent_failure','uncertain','cancelled','expired')),
 reason text, attempts int not null default 0, next_attempt timestamptz not null,
 lease uuid, lease_until timestamptz, authorized_at timestamptz, accepted_at timestamptz,
 updated_at timestamptz not null default now(),
 unique(actor_id,kind,day,device_id)
);
create index care_notice_due on public.care_notice_jobs(next_attempt,due_at) where state in ('scheduled','temporary_failure');
create index care_notice_own on public.care_notice_jobs(actor_id,due_at);
create table public.care_notice_attempts(
 job_id uuid not null references public.care_notice_jobs on delete cascade, number int not null,
 lease uuid not null unique, authorized_at timestamptz not null, finished_at timestamptz,
 result text, primary key(job_id,number)
);
do $$ declare t text; begin
 foreach t in array array['preferences','jobs','attempts'] loop
  execute format('alter table public.care_notice_%I enable row level security',t);
  execute format('revoke all on public.care_notice_%I from public,anon,authenticated,service_role',t);
 end loop;
end $$;

-- Cuenta de cuidado utilizable: usuario vigente y con perfil de cuidado.
create function public.care_notice_account(p_actor uuid) returns boolean language sql stable security definer set search_path='' as $$
 select p_actor is not null and public.care_account_enabled(p_actor) and exists(select 1 from public.care_profiles where user_id=p_actor);
$$;

create function public.care_notice_read() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare uid uuid:=auth.uid(); ready boolean;
begin
 if not public.care_notice_account(uid) then return '{"status":404}'; end if;
 select enabled and public_key is not null and last_tick>now()-interval '3 minutes' and last_worker>now()-interval '3 minutes' into ready from public.care_reminder_config;
 return jsonb_build_object('status',200,'ready',coalesce(ready,false),'channelKey',(select public_key from public.care_reminder_config),
  'account',coalesce((select jsonb_build_object('enabled',enabled,'version',version) from public.care_reminder_accounts where actor_id=uid),'{"enabled":false,"version":0}'),
  'preferences',(select jsonb_build_object('version',version,'dia',dia,'diaHora',dia_hora,'semana',semana,'semanaDia',semana_dia,'semanaHora',semana_hora,'zona',zona,'devices',to_jsonb(devices))
   from public.care_notice_preferences where actor_id=uid),
  'devices',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'enabled',enabled,'version',version) order by updated_at desc) from public.care_reminder_devices where actor_id=uid),'[]'),
  -- Los próximos y los últimos: los 20 de fecha más tarde, en orden.
  'jobs',coalesce((select jsonb_agg(jsonb_build_object('id',id,'kind',kind,'day',day,'at',due_at,'deviceId',device_id,'state',state,'reason',reason) order by due_at,id)
   from (select * from public.care_notice_jobs where actor_id=uid order by due_at desc,id limit 20) x),'[]'));
end $$;

create function public.care_notice_command(p_command jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); op uuid; rh text; prior public.care_reminder_operations; a text; ver int; acc public.care_reminder_accounts;
 p public.care_notice_preferences; devs uuid[]; r jsonb; on_any boolean; hora text:='^([01][0-9]|2[0-3]):[0-5][0-9]$';
 id_re text:='^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'; ks text[];
begin
 if not public.care_notice_account(uid) then return '{"status":404}'; end if;
 -- Contrato estricto: la ruta valida con zod (lib/care/avisos.ts); la base vuelve a validar forma y tipos.
 if jsonb_typeof(p_command)<>'object' then return '{"status":400}'; end if;
 a:=p_command->>'action';
 select array_agg(k order by k) into ks from jsonb_object_keys(p_command) k;
 if not (a='preferences' and ks=array['action','devices','dia','diaHora','expectedVersion','operationId','semana','semanaDia','semanaHora','zona']
  or a='account' and ks=array['action','enabled','expectedVersion','operationId']
  or a='remove_device' and ks=array['action','deviceId','expectedVersion','operationId']) then return '{"status":400}'; end if;
 if jsonb_typeof(p_command->'operationId')<>'string' or (p_command->>'operationId') !~* id_re or jsonb_typeof(p_command->'expectedVersion')<>'number'
  or (p_command->>'expectedVersion') !~ '^[0-9]{1,9}$' then return '{"status":400}'; end if;
 if a='account' and jsonb_typeof(p_command->'enabled')<>'boolean' then return '{"status":400}'; end if;
 if a='remove_device' and (jsonb_typeof(p_command->'deviceId')<>'string' or (p_command->>'deviceId') !~* id_re) then return '{"status":400}'; end if;
 if a='preferences' then
  if jsonb_typeof(p_command->'dia')<>'boolean' or jsonb_typeof(p_command->'semana')<>'boolean'
   or jsonb_typeof(p_command->'diaHora')<>'string' or (p_command->>'diaHora') !~ hora
   or jsonb_typeof(p_command->'semanaHora')<>'string' or (p_command->>'semanaHora') !~ hora
   or jsonb_typeof(p_command->'semanaDia')<>'number' or (p_command->>'semanaDia') !~ '^[0-6]$'
   or jsonb_typeof(p_command->'zona')<>'string' or not exists(select 1 from pg_catalog.pg_timezone_names where name=p_command->>'zona')
   or jsonb_typeof(p_command->'devices')<>'array' or jsonb_array_length(p_command->'devices')>5
   or exists(select 1 from jsonb_array_elements(p_command->'devices') x where jsonb_typeof(x)<>'string' or x#>>'{}' !~* id_re)
  then return '{"status":400}'; end if;
  select coalesce(array_agg(x::uuid),'{}'::uuid[]) into devs from jsonb_array_elements_text(p_command->'devices') x;
  if (select count(distinct x) from unnest(devs) x)<>cardinality(devs) then return '{"status":400}'; end if;
 end if;
 perform 1 from auth.users where id=uid for share;
 -- Mismo candado por cuenta que los comandos de CU-06: los dos escriben la cuenta y los dispositivos.
 perform pg_advisory_xact_lock(hashtextextended(uid::text,606));
 op:=(p_command->>'operationId')::uuid; rh:=encode(extensions.digest('care-notice:'||p_command::text,'sha256'),'hex');
 select * into prior from public.care_reminder_operations where actor_id=uid and operation_id=op;
 if found then
  if prior.request_hash<>rh then return '{"status":409,"code":"operation_conflict"}'; end if;
  return prior.receipt||'{"replayed":true}'::jsonb;
 end if;
 insert into public.care_reminder_accounts(actor_id) values(uid) on conflict do nothing;
 select * into acc from public.care_reminder_accounts where actor_id=uid for update;
 if a='account' then
  if acc.version<>(p_command->>'expectedVersion')::int then return '{"status":409,"code":"version_conflict"}'; end if;
  update public.care_reminder_accounts set enabled=(p_command->>'enabled')::boolean,version=version+1,since=now() where actor_id=uid;
  ver:=acc.version;
 elsif a='remove_device' then
  select version into ver from public.care_reminder_devices where id=(p_command->>'deviceId')::uuid and actor_id=uid for update;
  if ver is null then return '{"status":404}'; end if;
  if ver<>(p_command->>'expectedVersion')::int then return '{"status":409,"code":"version_conflict"}'; end if;
  update public.care_reminder_devices set enabled=false,endpoint=null,p256dh=null,auth_key=null,version=version+1,updated_at=now() where id=(p_command->>'deviceId')::uuid;
 else
  select * into p from public.care_notice_preferences where actor_id=uid for update;
  if coalesce(p.version,0)<>(p_command->>'expectedVersion')::int then return '{"status":409,"code":"version_conflict"}'; end if;
  on_any:=(p_command->>'dia')::boolean or (p_command->>'semana')::boolean;
  if on_any and cardinality(devs)=0 then return '{"status":400,"code":"missing_device"}'; end if;
  if exists(select 1 from unnest(devs) x where not exists(select 1 from public.care_reminder_devices where id=x and actor_id=uid and (enabled or not on_any))) then return '{"status":404}'; end if;
  insert into public.care_notice_preferences(actor_id,version,dia,dia_hora,semana,semana_dia,semana_hora,zona,devices)
   values(uid,1,(p_command->>'dia')::boolean,p_command->>'diaHora',(p_command->>'semana')::boolean,(p_command->>'semanaDia')::smallint,p_command->>'semanaHora',p_command->>'zona',devs)
   on conflict(actor_id) do update set version=care_notice_preferences.version+1,dia=excluded.dia,dia_hora=excluded.dia_hora,semana=excluded.semana,
    semana_dia=excluded.semana_dia,semana_hora=excluded.semana_hora,zona=excluded.zona,devices=excluded.devices,since=now(),generated_at=null
   returning * into p;
  -- Lo no intentado de versiones anteriores se cancela; la generación lo reprograma con la versión nueva si corresponde.
  update public.care_notice_jobs set state='cancelled',reason='preference_changed',updated_at=now()
   where actor_id=uid and preference_version<p.version and state in ('scheduled','temporary_failure') and authorized_at is null;
  -- Una cuenta que nunca decidió queda habilitada al encender un aviso; una pausa explícita se respeta. Si ya eligió avisos
  -- de medicación (CU-06), habilitarla los mandaría sin que lo pida: queda en pausa y la tarjeta ofrece reanudar.
  if on_any and acc.version=0 and not acc.enabled and not exists(select 1 from public.care_reminder_preferences where actor_id=uid and enabled) then
   update public.care_reminder_accounts set enabled=true,version=1,since=now() where actor_id=uid;
  end if;
  ver:=p.version-1;
 end if;
 r:=jsonb_build_object('status',200,'version',coalesce(ver,0)+1,'replayed',false);
 insert into public.care_reminder_operations values(uid,op,rh,r,now());
 return r;
end $$;

-- Motivo para no enviar, o null. Mismas reglas de cuenta y dispositivo que care_reminder_reason (CU-06); el reloj solo lo
-- pasan el mantenimiento y la autorización.
create function public.care_notice_reason(j public.care_notice_jobs,n timestamptz) returns text language plpgsql stable security definer set search_path='' as $$
declare a public.care_reminder_accounts; p public.care_notice_preferences; d public.care_reminder_devices;
begin
 if not public.care_notice_account(j.actor_id) then return 'account_unavailable'; end if;
 select * into a from public.care_reminder_accounts where actor_id=j.actor_id;
 if not coalesce(a.enabled,false) then return 'account_paused'; end if;
 select * into p from public.care_notice_preferences where actor_id=j.actor_id;
 if p.version is distinct from j.preference_version or not coalesce(case j.kind when 'dia' then p.dia else p.semana end,false) then return 'preference_changed'; end if;
 select * into d from public.care_reminder_devices where id=j.device_id;
 if not coalesce(d.enabled,false) or d.actor_id<>j.actor_id or not j.device_id=any(p.devices) then return 'device_removed'; end if;
 if d.expires_at<=n then return 'subscription_expired'; end if;
 if d.public_key is distinct from (select public_key from public.care_reminder_config) then return 'subscription_expired'; end if;
 if j.due_at<greatest(a.since,p.since,d.since) then return 'before_activation'; end if;
 if j.expires_at<=n then return 'expired'; end if;
 -- La semana del check-in va de lunes a domingo: la del día del aviso.
 if j.kind='semana' and exists(select 1 from public.care_weekly_checkins where owner_id=j.actor_id and week_start=date_trunc('week',j.day)::date) then return 'already_done'; end if;
 return null;
end $$;

-- Hoy y mañana para el aviso de la mañana; el próximo día elegido dentro de 8 días para el check-in. Un trabajo nunca
-- intentado conserva su identidad y se reprograma si cambió la versión o se había cancelado (pausa, cambio).
-- Como la generación de CU-06 (202610160005): nunca espera un dispositivo que otro proceso tiene tomado (un cierre de envío
-- lo bloquea antes del trabajo); se salta y se reintenta en el ciclo siguiente. Un error en una cuenta no frena a las demás.
create function public.care_notice_materialize(n timestamptz) returns int language plpgsql security definer set search_path='' as $$
declare p public.care_notice_preferences; a public.care_reminder_accounts; d public.care_reminder_devices; hoy date; dd date; i int; k text; due timestamptz; count_rows int:=0; c int;
begin
 for p in select * from public.care_notice_preferences where (dia or semana) and (generated_at is null or generated_at<n-interval '30 seconds')
  order by generated_at nulls first limit 200 for update skip locked loop
  select * into a from public.care_reminder_accounts where actor_id=p.actor_id;
  begin
  if coalesce(a.enabled,false) and public.care_notice_account(p.actor_id) then
   hoy:=(n at time zone p.zona)::date;
   for i in 0..8 loop
    dd:=hoy+i;
    foreach k in array array['dia','semana'] loop
     continue when k='dia' and (not p.dia or i>1);
     continue when k='semana' and (not p.semana or extract(dow from dd)<>p.semana_dia);
     due:=(dd+(case k when 'dia' then p.dia_hora else p.semana_hora end)::time) at time zone p.zona;
     for d in select * from public.care_reminder_devices where id=any(p.devices) and actor_id=p.actor_id and enabled and (expires_at is null or expires_at>due) for share skip locked loop
      continue when due<greatest(p.since,a.since,d.since,n);
      insert into public.care_notice_jobs(actor_id,kind,day,preference_version,device_id,due_at,expires_at,state,next_attempt)
       values(p.actor_id,k,dd,p.version,d.id,due,due+interval '15 minutes','scheduled',due)
       on conflict(actor_id,kind,day,device_id) do update set preference_version=excluded.preference_version,due_at=excluded.due_at,
        expires_at=excluded.expires_at,next_attempt=excluded.next_attempt,state='scheduled',reason=null,updated_at=n
       where care_notice_jobs.attempts=0 and care_notice_jobs.authorized_at is null and care_notice_jobs.state in ('scheduled','cancelled')
        and (care_notice_jobs.state='cancelled' or care_notice_jobs.due_at<>excluded.due_at or care_notice_jobs.preference_version<>excluded.preference_version);
      get diagnostics c=row_count; count_rows:=count_rows+c;
     end loop;
    end loop;
   end loop;
  end if;
  exception when others then
   -- Solo el código: sin datos de la cuenta. Se reintenta en el ciclo siguiente.
   raise warning 'care_notice_materialize: %',sqlstate;
  end;
  update public.care_notice_preferences set generated_at=n where actor_id=p.actor_id;
 end loop;
 return count_rows;
end $$;

create function public.care_notice_maintenance(n timestamptz) returns void language plpgsql security definer set search_path='' as $$
declare j public.care_notice_jobs; why text;
begin
 for j in select * from public.care_notice_jobs where state in ('scheduled','processing','temporary_failure') order by updated_at limit 2000 for update skip locked loop
  why:=public.care_notice_reason(j,n);
  if why is not null then
   update public.care_notice_jobs set state=case when authorized_at is not null and state='processing' then 'uncertain' when why='expired' then 'expired' else 'cancelled' end,reason=why,updated_at=n where id=j.id;
  elsif j.state='processing' and j.lease_until<=n then
   update public.care_notice_jobs set state=case when authorized_at is null then 'scheduled' else 'uncertain' end,
    reason=case when authorized_at is null then null else 'lease_lost' end,next_attempt=n,updated_at=n where id=j.id;
  else
   update public.care_notice_jobs set updated_at=n where id=j.id;
  end if;
 end loop;
 delete from public.care_notice_jobs where id in (select id from public.care_notice_jobs where expires_at<n-interval '90 days' and state not in ('scheduled','processing','temporary_failure') limit 1000);
end $$;

-- Reparto por turnos entre cuentas, como care_reminder_claim; el worker pide solo la capacidad que le queda.
create function public.care_notice_claim(p_public_key text,p_limit int) returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb; n timestamptz:=clock_timestamp();
begin
 if not exists(select 1 from public.care_reminder_config where enabled and public_key=p_public_key) then return '[]'; end if;
 update public.care_reminder_config set last_worker=n where singleton;
 with ranked as (
  select id,row_number() over(partition by actor_id order by due_at,id) rn,
   (select max(authorized_at) from public.care_notice_jobs hist where hist.actor_id=j.actor_id) last_sent
  from public.care_notice_jobs j where state in ('scheduled','temporary_failure') and next_attempt<=n and due_at<=n and expires_at>n and attempts<3
 ), chosen as (
  select j.id from public.care_notice_jobs j join ranked r on r.id=j.id
  order by r.rn,r.last_sent nulls first,j.due_at,j.id limit least(greatest(coalesce(p_limit,0),0),8) for update of j skip locked
 ), claimed as (
  update public.care_notice_jobs j set state='processing',lease=gen_random_uuid(),lease_until=n+interval '60 seconds',authorized_at=null,updated_at=n
  from chosen c where j.id=c.id and j.state in ('scheduled','temporary_failure') returning j.id,j.lease
 ) select coalesce(jsonb_agg(jsonb_build_object('id',id,'lease',lease)),'[]') into result from claimed;
 return result;
end $$;

-- Lo que necesita el worker para contar «Tenés N cosas para hoy» (pendientesDelDia en lib/care/hoy.ts) del día del aviso,
-- aunque salga después de la medianoche: turnos y trámites de los círculos que la cuenta ve en el inicio, y las
-- ocasiones de ese día de cada organización abierta, como el seguimiento de «Tu día de hoy».
create function public.care_notice_dia(p_actor uuid,p_day date) returns jsonb language sql stable security definer set search_path='' as $$
 with circles as (
  select c.id from public.care_memberships m join public.care_circles c on c.id=m.circle_id
  left join public.patients pa on pa.id=c.patient_id and pa.hospital_id=c.hospital_id
  left join public.hospitals h on h.id=c.hospital_id
  left join public.care_circle_people pp on pp.circle_id=c.id
  where m.user_id=p_actor and m.revoked_at is null and ((c.kind='hospital' and pa.id is not null and h.active) or (c.kind='personal' and pp.circle_id is not null))
 ), occ as (
  select o.value from public.care_schedules s
  cross join lateral jsonb_array_elements(public.care_follow_occasions(s,p_day,p_day)) o(value)
  where s.circle_id in (select id from circles) and s.config->>'mode' in ('daily','weekly','once','interval')
   and not exists(select 1 from public.care_delivery_closure(s)) and not coalesce((o.value->>'cancelled')::boolean,false)
 )
 select jsonb_build_object('hoy',p_day,
  'items',coalesce((select jsonb_agg(jsonb_build_object('kind',i.kind,'data',i.data) order by i.created_at,i.id) from public.care_circle_items i
   where i.circle_id in (select id from circles) and i.kind in ('turno','tramite') and i.deleted_at is null),'[]'::jsonb),
  'ocasiones',jsonb_build_object('total',(select count(*) from occ),'hechas',(select count(*) from occ where value->'history'->0->>'outcome'='done')));
$$;

create function public.care_notice_authorize(p_id uuid,p_lease uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare j public.care_notice_jobs; d public.care_reminder_devices; why text; n timestamptz;
begin
 select * into j from public.care_notice_jobs where id=p_id and lease=p_lease;
 if not found then return null; end if;
 -- Usuario → cuenta → preferencias → dispositivo → trabajo, el mismo orden que CU-06.
 perform 1 from auth.users where id=j.actor_id for share;
 perform 1 from public.care_reminder_accounts where actor_id=j.actor_id for update;
 perform 1 from public.care_notice_preferences where actor_id=j.actor_id for share;
 perform 1 from public.care_reminder_devices where id=j.device_id for share;
 select * into j from public.care_notice_jobs where id=p_id and lease=p_lease for update;
 n:=clock_timestamp();
 if not found or j.state<>'processing' or j.lease_until<=n or j.authorized_at is not null then return null; end if;
 why:=public.care_notice_reason(j,n);
 if why is null and not exists(select 1 from public.care_reminder_config where enabled) then why:='dispatch_disabled'; end if;
 if why is null and (select count(*) from public.care_notice_attempts a join public.care_notice_jobs x on x.id=a.job_id where x.device_id=j.device_id and a.authorized_at>n-interval '1 day')>=6 then why:='quota'; end if;
 if why is not null then
  update public.care_notice_jobs set state=case when why='expired' then 'expired' else 'cancelled' end,reason=why,updated_at=n where id=j.id; return null;
 end if;
 update public.care_notice_jobs set authorized_at=n,attempts=attempts+1,updated_at=n where id=j.id;
 insert into public.care_notice_attempts values(j.id,j.attempts+1,p_lease,n,null,null);
 select * into d from public.care_reminder_devices where id=j.device_id;
 return jsonb_build_object('id',j.id,'deviceId',j.device_id,'expiresAt',j.expires_at,'ttl',greatest(0,floor(extract(epoch from j.expires_at-n)))::int,
  'locale',coalesce((select locale from public.care_assist_preferences where actor_id=j.actor_id),'es-AR'),
  'subscription',jsonb_build_object('endpoint',d.endpoint,'keys',jsonb_build_object('p256dh',d.p256dh,'auth',d.auth_key)),
  'kind',j.kind,'dia',case when j.kind='dia' then public.care_notice_dia(j.actor_id,j.day) end);
end $$;

-- Los resultados de care_reminder_finish más «nothing»: el worker contó cero cosas para hoy y no envió.
create function public.care_notice_finish(p_id uuid,p_lease uuid,p_result text) returns boolean language plpgsql security definer set search_path='' as $$
declare j public.care_notice_jobs; st text; why text; n timestamptz:=clock_timestamp();
begin
 if p_result is null or p_result not in ('accepted','temporary','rejected','gone','network_unknown','invalid_response','nothing') then return false; end if;
 select * into j from public.care_notice_jobs where id=p_id and lease=p_lease;
 if not found then return false; end if;
 perform 1 from public.care_reminder_devices where id=j.device_id for update;
 select * into j from public.care_notice_jobs where id=p_id and lease=p_lease for update;
 if j.authorized_at is null or not exists(select 1 from public.care_notice_attempts where job_id=p_id and lease=p_lease and finished_at is null) then return false; end if;
 st:=case p_result when 'accepted' then 'accepted' when 'nothing' then 'cancelled'
  when 'temporary' then case when j.attempts<3 and j.expires_at>n+interval '60 seconds' then 'temporary_failure' else 'permanent_failure' end
  when 'gone' then 'permanent_failure' when 'rejected' then 'permanent_failure' else 'uncertain' end;
 why:=case p_result when 'accepted' then null when 'nothing' then 'nothing_today' when 'temporary' then 'provider_temporary' when 'gone' then 'subscription_expired'
  when 'rejected' then 'provider_rejected' else p_result end;
 update public.care_notice_attempts set finished_at=n,result=p_result where job_id=p_id and lease=p_lease;
 update public.care_notice_jobs set state=st,reason=coalesce(j.reason,why),accepted_at=case when p_result='accepted' then n else accepted_at end,
  next_attempt=n+case when j.attempts=1 then interval '60 seconds' else interval '180 seconds' end,updated_at=n where id=p_id;
 if p_result='gone' then update public.care_reminder_devices set enabled=false,endpoint=null,p256dh=null,auth_key=null,version=version+1,updated_at=n where id=j.device_id; end if;
 return true;
end $$;

-- El cron de CU-06 (202610160006) también mantiene y genera los avisos de cuenta, con el mismo candado y orden. Cada
-- paso de C2b va en su propia subtransacción: un error ahí no corta los recordatorios de medicación ni el llamado al worker.
create or replace function public.care_reminder_tick() returns void language plpgsql security definer set search_path='' as $$
declare c public.care_reminder_config; n timestamptz:=clock_timestamp(); request_id bigint;
begin
 if not pg_try_advisory_xact_lock(6060606) then return; end if;
 -- Claim also locks configuration before jobs. Keep this order through the whole tick.
 update public.care_reminder_config set last_tick=n where singleton returning * into c;
 perform public.care_reminder_maintenance(n);
 begin perform public.care_notice_maintenance(n); exception when others then raise warning 'care_notice_maintenance: %',sqlstate; end;
 if c.enabled then
  perform public.care_reminder_materialize(n);
  begin perform public.care_notice_materialize(n); exception when others then raise warning 'care_notice_materialize: %',sqlstate; end;
  if c.url is not null and length(c.secret)>=32 and c.public_key is not null then
   select net.http_post(url:=c.url,headers:=jsonb_build_object('Content-Type','application/json','x-care-worker-secret',c.secret),body:='{}'::jsonb,timeout_milliseconds:=55000) into request_id;
   update public.care_reminder_config set last_request_id=request_id where singleton;
  end if;
 end if;
end $$;

revoke all on function public.care_notice_account(uuid),public.care_notice_read(),public.care_notice_command(jsonb),
 public.care_notice_reason(public.care_notice_jobs,timestamptz),public.care_notice_materialize(timestamptz),public.care_notice_maintenance(timestamptz),
 public.care_notice_claim(text,int),public.care_notice_dia(uuid,date),public.care_notice_authorize(uuid,uuid),public.care_notice_finish(uuid,uuid,text)
 from public,anon,authenticated,service_role;
grant execute on function public.care_notice_read(),public.care_notice_command(jsonb) to authenticated;
grant execute on function public.care_notice_claim(text,int),public.care_notice_authorize(uuid,uuid),public.care_notice_finish(uuid,uuid,text) to service_role;
commit;
