-- C2b (ADR-041): avisos de la cuenta sobre el canal de CU-06. Fixtures ficticias locales; todo se revierte. Sin Auth,
-- SMTP ni red. Los relojes privados se controlan; las RPC públicas usan el de PostgreSQL.
begin;
-- Comparte la exclusión del cron: no correr contra un ciclo real.
select pg_advisory_xact_lock(6060606);
select set_config('test.cu06',(select count(*) from public.care_reminder_jobs)::text,true);
insert into public.hospitals(id,name) values('95000000-0000-4000-8000-000000000001','Hospital C2b prueba');
insert into auth.users(id,email) values
 ('95000000-0000-4000-8000-000000000010','c2b-admin@example.invalid'),
 ('95000000-0000-4000-8000-000000000011','c2b-doctor@example.invalid'),
 ('95000000-0000-4000-8000-000000000020','c2b-owner@example.invalid'),
 ('95000000-0000-4000-8000-000000000022','c2b-stranger@example.invalid');
insert into public.admin_users(user_id,email) values('95000000-0000-4000-8000-000000000010','c2b-admin@example.invalid');
insert into public.doctors(id,name,email,license_number,organization_id) values
 ('95000000-0000-4000-8000-000000000011','Médico C2b','c2b-doctor@example.invalid','TEST','95000000-0000-4000-8000-000000000001');
insert into public.patients(id,doctor_id,hospital_id,full_name,dni,birth_date) values
 ('95000000-0000-4000-8000-000000000031','95000000-0000-4000-8000-000000000011','95000000-0000-4000-8000-000000000001','Alex C2b','90009111','1950-02-03'),
 ('95000000-0000-4000-8000-000000000032','95000000-0000-4000-8000-000000000011','95000000-0000-4000-8000-000000000001','Sol C2b','90009222','1955-03-04');
create function pg_temp.invite(p_patient text,p_email text) returns jsonb language sql as $$
 select jsonb_build_object('kind','invite','input',jsonb_build_object('operationId',gen_random_uuid(),'patientId',p_patient,'hospitalId','95000000-0000-4000-8000-000000000001',
  'email',p_email,'name','Cuenta C2b','role','caregiver','relationship','Familia','authorizedBy','patient','authorizationReference','Referencia ficticia de prueba'));
$$;
create function pg_temp.as_user(u text) returns void language sql as $$
 select set_config('request.jwt.claim.sub',u,true);
 select set_config('request.jwt.claims',json_build_object('sub',u,'role','authenticated')::text,true);
$$;
create function pg_temp.cmd(c jsonb) returns jsonb language sql as $$ select public.care_notice_command(c||jsonb_build_object('operationId',gen_random_uuid())) $$;
-- Un trabajo ya vencido, listo para reservar, con la versión vigente.
create function pg_temp.job(p_kind text,p_day date,p_device uuid) returns uuid language sql as $$
 insert into public.care_notice_jobs(actor_id,kind,day,preference_version,device_id,due_at,expires_at,state,next_attempt)
 values('95000000-0000-4000-8000-000000000020',p_kind,p_day,(select version from public.care_notice_preferences where actor_id='95000000-0000-4000-8000-000000000020'),
  p_device,clock_timestamp()-interval '1 minute',clock_timestamp()+interval '14 minutes','scheduled',clock_timestamp()-interval '1 minute') returning id
$$;
-- Reserva ese trabajo y lo autoriza; devuelve lo que recibiría el worker.
create function pg_temp.send(p_id uuid) returns jsonb language plpgsql as $$
declare c jsonb; l uuid; begin
 c:=public.care_notice_claim('fixture-c2b',8);
 select (x->>'lease')::uuid into l from jsonb_array_elements(c) x where (x->>'id')::uuid=p_id;
 assert l is not null,'reservado: '||c::text;
 perform set_config('test.lease',l::text,true);
 return public.care_notice_authorize(p_id,l);
end $$;

do $$ declare a uuid:='95000000-0000-4000-8000-000000000010'; r jsonb; begin
 r:=public.care_admin_command(a,pg_temp.invite('95000000-0000-4000-8000-000000000031','c2b-owner@example.invalid'),repeat('e',64)); assert r->>'status'='200',r::text;
 perform set_config('test.c1',r->>'circleId',true);
 r:=public.care_accept(repeat('e',64),'95000000-0000-4000-8000-000000000020'); assert r->>'status'='200',r::text;
 r:=public.care_admin_command(a,pg_temp.invite('95000000-0000-4000-8000-000000000032','c2b-owner@example.invalid'),repeat('f',64)); assert r->>'status'='200',r::text;
 perform set_config('test.c2',r->>'circleId',true);
 r:=public.care_accept(repeat('f',64),'95000000-0000-4000-8000-000000000020'); assert r->>'status'='200',r::text;
 perform set_config('test.m2',r->>'membershipId',true);
end $$;

-- Dos dispositivos propios y uno ajeno; una organización diaria con una ocasión a las 9:00 en Buenos Aires.
do $$ declare uid uuid:='95000000-0000-4000-8000-000000000020'; c1 uuid:=current_setting('test.c1')::uuid; c2 uuid:=current_setting('test.c2')::uuid;
 iid uuid:=gen_random_uuid(); sid uuid:=gen_random_uuid(); r jsonb; d0 date:=(now() at time zone 'America/Argentina/Buenos_Aires')::date+2; begin
 perform set_config('test.d0',d0::text,true);
 insert into public.care_reminder_devices(id,actor_id,binding_hash,endpoint_hash,endpoint,p256dh,auth_key,public_key,name,enabled,since) values
  ('95000000-0000-4000-8000-0000000000d1',uid,repeat('1',64),repeat('2',64),'https://fcm.googleapis.com/fcm/send/c2b1',repeat('a',87),repeat('b',22),'fixture-c2b','Teléfono C2b',true,now()-interval '1 hour'),
  ('95000000-0000-4000-8000-0000000000d2',uid,repeat('3',64),repeat('4',64),'https://fcm.googleapis.com/fcm/send/c2b2',repeat('a',87),repeat('b',22),'fixture-c2b','Tableta C2b',true,now()-interval '1 hour'),
  ('95000000-0000-4000-8000-0000000000dd','95000000-0000-4000-8000-000000000022',repeat('5',64),repeat('6',64),'https://fcm.googleapis.com/fcm/send/c2bx',repeat('a',87),repeat('b',22),'fixture-c2b','Ajeno',true,now()-interval '1 hour');
 insert into public.care_circle_items(id,circle_id,kind,data,version,created_by,created_by_name,created_at,updated_by,updated_by_name,updated_at,deleted_at) values
  (gen_random_uuid(),c1,'turno',jsonb_build_object('especialidad','Cardiología','fecha',d0,'hora','10:00'),1,uid,'Dueña',now(),uid,'Dueña',now(),null),
  (gen_random_uuid(),c1,'tramite',jsonb_build_object('nombre','Autorización','frecuencia','unico','fecha',null,'marcas','[]'::jsonb),1,uid,'Dueña',now(),uid,'Dueña',now(),null),
  (gen_random_uuid(),c1,'turno',jsonb_build_object('especialidad','Borrado','fecha',d0,'hora','11:00'),1,uid,'Dueña',now(),uid,'Dueña',now(),now()),
  (gen_random_uuid(),c2,'turno',jsonb_build_object('especialidad','Clínica','fecha',d0,'hora','12:00'),1,uid,'Dueña',now(),uid,'Dueña',now(),null);
 perform pg_temp.as_user(uid::text);
 r:=public.care_instruction_command(c1,jsonb_build_object('operationId',gen_random_uuid(),'instructionId',iid,'action','create','expectedVersion',0,'reviewed',true,'attachmentId',null,'reason',null,
  'content',jsonb_build_object('kind','general','receivedText','Pauta ficticia C2b','source',null,'indicationDate',null,'professional',null,'note',null,'medication',null)));
 assert r->>'status'='200',r::text;
 r:=public.care_follow_command(c1,jsonb_build_object('operationId',gen_random_uuid(),'scheduleId',sid,'instructionId',iid,'sourceVersion',1,'expectedVersion',0,'action','activate','reviewed',true,
  'config',jsonb_build_object('zone','America/Argentina/Buenos_Aires','start',(now() at time zone 'America/Argentina/Buenos_Aires')::date::text,'end',null,'mode','daily',
   'slots',jsonb_build_array(jsonb_build_object('label','Mañana','time','09:00')),'weekdays','[]'::jsonb,'hours',null,'anchor',null),
  'key',null,'outcome',null,'precision',null,'date',null,'at',null,'note',null));
 assert r->>'status'='200',r::text;
 -- La ocasión del día del aviso, declarada «Realizada».
 insert into public.care_declarations select sid,o->>'key',1,jsonb_build_object('version',1,'outcome','done','precision','day','date',d0,'at',null,'note',null,'actor',uid,'name','Dueña','recordedAt',now())
  from jsonb_array_elements(public.care_follow_occasions((select s from public.care_schedules s where id=sid),d0,d0)) o;
 assert found,'ocasión del día';
end $$;

-- 1. Comando y lectura.
do $$ declare uid uuid:='95000000-0000-4000-8000-000000000020'; r jsonb; c jsonb; op uuid:=gen_random_uuid(); begin
 perform pg_temp.as_user(uid::text);
 r:=public.care_notice_read();
 assert r->>'status'='200' and r->'preferences'='null'::jsonb and (r->'account'->>'version')::int=0 and jsonb_array_length(r->'devices')=2,r::text;
 assert r ?& array['ready','channelKey','account','preferences','devices','jobs'],r::text;
 c:=jsonb_build_object('action','preferences','operationId',op,'expectedVersion',0,'dia',true,'diaHora','08:00','semana',true,'semanaDia',0,'semanaHora','20:00',
  'zona','America/Argentina/Buenos_Aires','devices',jsonb_build_array('95000000-0000-4000-8000-0000000000d1','95000000-0000-4000-8000-0000000000d2'));
 assert public.care_notice_command(c||'{"devices":[]}')->>'code'='missing_device';
 r:=public.care_notice_command(c); assert r->>'status'='200' and (r->>'version')::int=1 and not (r->>'replayed')::boolean,r::text;
 assert (public.care_notice_command(c)->>'replayed')::boolean,'reintento idéntico';
 assert public.care_notice_command(c||'{"diaHora":"09:00"}')->>'code'='operation_conflict';
 assert pg_temp.cmd(c)->>'code'='version_conflict';
 assert pg_temp.cmd(c||'{"expectedVersion":1,"devices":["95000000-0000-4000-8000-0000000000dd"]}')->>'status'='404','dispositivo ajeno';
 assert pg_temp.cmd(c||'{"expectedVersion":1,"zona":"Zona/Inventada"}')->>'status'='400';
 assert pg_temp.cmd(c||'{"expectedVersion":1,"diaHora":"8:00"}')->>'status'='400';
 assert pg_temp.cmd(c||'{"expectedVersion":1,"semanaDia":7}')->>'status'='400';
 assert pg_temp.cmd((c||'{"expectedVersion":1}')-'zona')->>'status'='400','falta una clave';
 assert pg_temp.cmd(c||'{"expectedVersion":1,"extra":1}')->>'status'='400','clave de más';
 assert pg_temp.cmd(c||'{"expectedVersion":1,"devices":["95000000-0000-4000-8000-0000000000d1","95000000-0000-4000-8000-0000000000d1"]}')->>'status'='400','repetido';
 -- La cuenta nunca había decidido: encender un aviso la habilita.
 assert (select enabled and version=1 from public.care_reminder_accounts where actor_id=uid),'cuenta habilitada';
 r:=public.care_notice_read();
 assert r->'preferences'->>'version'='1' and r->'preferences'->>'diaHora'='08:00' and r->'preferences'->>'zona'='America/Argentina/Buenos_Aires'
  and jsonb_array_length(r->'preferences'->'devices')=2,r::text;
 -- Sin perfil de cuidado no hay nada.
 perform pg_temp.as_user('95000000-0000-4000-8000-000000000022');
 assert public.care_notice_read()->>'status'='404';
 assert pg_temp.cmd(c)->>'status'='404';
end $$;

-- 2. Generación: 8:00 en Buenos Aires son las 11:00 UTC; hoy y mañana, uno por dispositivo; el check-in el domingo.
do $$ declare d0 date:=current_setting('test.d0')::date; n0 timestamptz; sd date; k int; begin
 n0:=(d0+time '07:00') at time zone 'America/Argentina/Buenos_Aires';
 perform public.care_notice_materialize(n0);
 assert (select count(*) from public.care_notice_jobs where kind='dia')=4,'dos días por dos dispositivos';
 assert (select due_at from public.care_notice_jobs where kind='dia' and day=d0 and device_id='95000000-0000-4000-8000-0000000000d1')=(d0+time '11:00') at time zone 'UTC';
 assert (select due_at from public.care_notice_jobs where kind='dia' and day=d0+1 and device_id='95000000-0000-4000-8000-0000000000d2')=(d0+1+time '11:00') at time zone 'UTC';
 assert (select bool_and(expires_at=due_at+interval '15 minutes' and state='scheduled') from public.care_notice_jobs);
 sd:=d0+((7-extract(dow from d0)::int)%7);
 assert (select min(day) from public.care_notice_jobs where kind='semana')=sd,'próximo domingo';
 assert (select due_at from public.care_notice_jobs where kind='semana' and day=sd limit 1)=(sd+time '23:00') at time zone 'UTC','domingo 20:00';
 select count(*) into k from public.care_notice_jobs;
 perform public.care_notice_materialize(n0+interval '1 minute');
 assert (select count(*) from public.care_notice_jobs)=k,'sin duplicados';
 -- Después de las 8:00 de hoy, el de hoy ya no se genera.
 delete from public.care_notice_jobs; update public.care_notice_preferences set generated_at=null;
 perform public.care_notice_materialize((d0+time '12:00') at time zone 'America/Argentina/Buenos_Aires');
 assert not exists(select 1 from public.care_notice_jobs where kind='dia' and day=d0) and exists(select 1 from public.care_notice_jobs where kind='dia' and day=d0+1);
 delete from public.care_notice_jobs; update public.care_notice_preferences set generated_at=null;
 perform public.care_notice_materialize(n0);
 perform set_config('test.n0',n0::text,true);
end $$;

-- 3. Cambios: otra hora reprograma el mismo trabajo; la pausa explícita se respeta y reanudar vuelve a programar.
do $$ declare uid uuid:='95000000-0000-4000-8000-000000000020'; d0 date:=current_setting('test.d0')::date; n0 timestamptz:=current_setting('test.n0')::timestamptz; j uuid; r jsonb; c jsonb; begin
 perform pg_temp.as_user(uid::text);
 select id into j from public.care_notice_jobs where kind='dia' and day=d0 and device_id='95000000-0000-4000-8000-0000000000d1';
 c:=jsonb_build_object('action','preferences','expectedVersion',1,'dia',true,'diaHora','09:00','semana',true,'semanaDia',0,'semanaHora','20:00',
  'zona','America/Argentina/Buenos_Aires','devices',jsonb_build_array('95000000-0000-4000-8000-0000000000d1','95000000-0000-4000-8000-0000000000d2'));
 r:=pg_temp.cmd(c); assert r->>'status'='200',r::text;
 assert (select state='cancelled' and reason='preference_changed' from public.care_notice_jobs where id=j);
 perform public.care_notice_materialize(n0+interval '2 minutes');
 assert (select state='scheduled' and reason is null and preference_version=2 and due_at=(d0+time '12:00') at time zone 'UTC' from public.care_notice_jobs where id=j),'misma identidad, hora nueva';
 r:=pg_temp.cmd(jsonb_build_object('action','account','expectedVersion',1,'enabled',false)); assert r->>'status'='200',r::text;
 perform public.care_notice_maintenance(n0+interval '3 minutes');
 assert (select state='cancelled' and reason='account_paused' from public.care_notice_jobs where id=j);
 r:=pg_temp.cmd(c||'{"expectedVersion":2}'); assert r->>'status'='200',r::text;
 assert (select not enabled and version=2 from public.care_reminder_accounts where actor_id=uid),'la pausa explícita sigue';
 perform public.care_notice_materialize(n0+interval '4 minutes');
 assert (select state='cancelled' from public.care_notice_jobs where id=j),'en pausa no se programa';
 r:=pg_temp.cmd(jsonb_build_object('action','account','expectedVersion',2,'enabled',true)); assert r->>'status'='200',r::text;
 perform public.care_notice_materialize(n0+interval '5 minutes');
 assert (select state='scheduled' and preference_version=3 from public.care_notice_jobs where id=j),'reanudar vuelve a programar';
end $$;

-- 4. Envío: reserva, autorización con lo necesario para contar (del día del aviso, aunque salga otro día) y cierre.
do $$ declare uid uuid:='95000000-0000-4000-8000-000000000020'; d0 date:=current_setting('test.d0')::date; j uuid; w jsonb; begin
 update public.care_reminder_config set enabled=true,public_key='fixture-c2b';
 update public.care_reminder_accounts set since=now()-interval '2 hours' where actor_id=uid;
 update public.care_notice_preferences set since=now()-interval '2 hours' where actor_id=uid;
 assert public.care_notice_claim('otra-clave',8)='[]'::jsonb,'clave distinta';
 select id into j from public.care_notice_jobs where kind='dia' and day=d0 and device_id='95000000-0000-4000-8000-0000000000d1';
 update public.care_notice_jobs set due_at=clock_timestamp()-interval '1 minute',expires_at=clock_timestamp()+interval '14 minutes',next_attempt=clock_timestamp()-interval '1 minute' where id=j;
 w:=pg_temp.send(j);
 assert w ?& array['id','deviceId','expiresAt','ttl','locale','subscription','kind','dia'] and w->>'kind'='dia' and (w->>'ttl')::int between 1 and 900,w::text;
 assert (w->'dia'->>'hoy')::date=d0,'cuenta el día del aviso: '||w::text;
 assert jsonb_array_length(w->'dia'->'items')=3,'dos círculos, sin el borrado: '||w::text;
 assert w->'dia'->'ocasiones'='{"total":1,"hechas":1}'::jsonb,w::text;
 assert (select attempts=1 and authorized_at is not null from public.care_notice_jobs where id=j);
 assert public.care_notice_finish(j,current_setting('test.lease')::uuid,'nothing');
 assert (select state='cancelled' and reason='nothing_today' from public.care_notice_jobs where id=j);
 assert not public.care_notice_finish(j,current_setting('test.lease')::uuid,'accepted'),'una sola vez';
 -- Con la membresía revocada, ese familiar deja de contar.
 update public.care_memberships set revoked_at=now() where id=current_setting('test.m2')::uuid;
 select id into j from public.care_notice_jobs where kind='dia' and day=d0 and device_id='95000000-0000-4000-8000-0000000000d2';
 update public.care_notice_jobs set due_at=clock_timestamp()-interval '1 minute',expires_at=clock_timestamp()+interval '14 minutes',next_attempt=clock_timestamp()-interval '1 minute' where id=j;
 w:=pg_temp.send(j);
 assert jsonb_array_length(w->'dia'->'items')=2,'sin el círculo revocado: '||w::text;
 assert public.care_notice_finish(j,current_setting('test.lease')::uuid,'accepted');
 assert (select state='accepted' and accepted_at is not null from public.care_notice_jobs where id=j);
 assert public.care_notice_finish(gen_random_uuid(),gen_random_uuid(),'accepted') is false;
 assert public.care_notice_finish(j,current_setting('test.lease')::uuid,'otro') is false;
 -- Lo programado que pasó su vencimiento sin salir queda vencido.
 j:=pg_temp.job('dia',d0+30,'95000000-0000-4000-8000-0000000000d2');
 update public.care_notice_jobs set expires_at=clock_timestamp()-interval '1 second' where id=j;
 perform public.care_notice_maintenance(clock_timestamp());
 assert (select state='expired' and reason='expired' from public.care_notice_jobs where id=j),'vencido';
end $$;

-- 5. Motivos para no enviar.
do $$ declare uid uuid:='95000000-0000-4000-8000-000000000020'; d0 date:=current_setting('test.d0')::date; j uuid; k int; r jsonb; begin
 perform pg_temp.as_user(uid::text);
 -- Check-in ya hecho esa semana (lunes a domingo).
 insert into public.care_weekly_checkins(owner_id,id,week_start,zone,sueno,cansancio,animo,tiempo,ayuda,score,consent)
  values(uid,gen_random_uuid(),date_trunc('week',d0+20)::date,'America/Argentina/Buenos_Aires',1,3,3,1,true,60,true);
 j:=pg_temp.job('semana',d0+20,'95000000-0000-4000-8000-0000000000d2');
 assert pg_temp.send(j) is null;
 assert (select state='cancelled' and reason='already_done' from public.care_notice_jobs where id=j);
 -- Canal apagado entre la reserva y la autorización.
 j:=pg_temp.job('dia',d0+21,'95000000-0000-4000-8000-0000000000d2');
 r:=public.care_notice_claim('fixture-c2b',8);
 update public.care_reminder_config set enabled=false;
 assert public.care_notice_authorize(j,(select lease from public.care_notice_jobs where id=j)) is null;
 assert (select reason='dispatch_disabled' from public.care_notice_jobs where id=j);
 update public.care_reminder_config set enabled=true;
 -- Cuota: seis intentos en 24 h por dispositivo.
 j:=pg_temp.job('dia',d0+22,'95000000-0000-4000-8000-0000000000d2');
 select count(*) into k from public.care_notice_attempts a join public.care_notice_jobs x on x.id=a.job_id where x.device_id='95000000-0000-4000-8000-0000000000d2' and a.authorized_at>now()-interval '1 day';
 insert into public.care_notice_attempts select j,g,gen_random_uuid(),clock_timestamp(),clock_timestamp(),'accepted' from generate_series(1,6-k) g;
 assert pg_temp.send(pg_temp.job('dia',d0+23,'95000000-0000-4000-8000-0000000000d2')) is null;
 assert (select reason='quota' from public.care_notice_jobs where kind='dia' and day=d0+23);
 delete from public.care_notice_attempts where job_id=j;
 -- Cuenta en pausa.
 r:=pg_temp.cmd(jsonb_build_object('action','account','expectedVersion',(select version from public.care_reminder_accounts where actor_id=uid),'enabled',false)); assert r->>'status'='200',r::text;
 j:=pg_temp.job('dia',d0+24,'95000000-0000-4000-8000-0000000000d2');
 -- En otra sentencia: la consulta de la misma sentencia vería la foto anterior al envío.
 assert pg_temp.send(j) is null;
 assert (select reason='account_paused' from public.care_notice_jobs where id=j);
 r:=pg_temp.cmd(jsonb_build_object('action','account','expectedVersion',(select version from public.care_reminder_accounts where actor_id=uid),'enabled',true)); assert r->>'status'='200',r::text;
 update public.care_reminder_accounts set since=now()-interval '2 hours' where actor_id=uid;
 -- Dispositivo quitado desde el panel de CU-06 después de generar el trabajo.
 j:=pg_temp.job('dia',d0+25,'95000000-0000-4000-8000-0000000000d1');
 r:=public.care_reminder_command(current_setting('test.c1')::uuid,jsonb_build_object('action','remove_device','operationId',gen_random_uuid(),'expectedVersion',
  (select version from public.care_reminder_devices where id='95000000-0000-4000-8000-0000000000d1'),'deviceId','95000000-0000-4000-8000-0000000000d1'));
 assert r->>'status'='200',r::text;
 assert pg_temp.send(j) is null;
 assert (select reason='device_removed' from public.care_notice_jobs where id=j);
 -- Quitarlo desde «Avisos para vos» también funciona, y uno ajeno da 404.
 assert pg_temp.cmd(jsonb_build_object('action','remove_device','expectedVersion',1,'deviceId','95000000-0000-4000-8000-0000000000dd'))->>'status'='404';
 r:=pg_temp.cmd(jsonb_build_object('action','remove_device','expectedVersion',1,'deviceId','95000000-0000-4000-8000-0000000000d2')); assert r->>'status'='200',r::text;
 assert (select not enabled and endpoint is null from public.care_reminder_devices where id='95000000-0000-4000-8000-0000000000d2');
end $$;

-- 6. Permisos: las funciones internas no son de la app y nadie de la API lee las tablas.
do $$ declare f text; t text; r text; begin
 foreach f in array array['public.care_notice_claim(text,integer)','public.care_notice_authorize(uuid,uuid)','public.care_notice_finish(uuid,uuid,text)',
  'public.care_notice_materialize(timestamp with time zone)','public.care_notice_maintenance(timestamp with time zone)','public.care_notice_dia(uuid,date)','public.care_notice_account(uuid)'] loop
  assert not has_function_privilege('authenticated',f,'execute') and not has_function_privilege('anon',f,'execute'),f;
 end loop;
 foreach f in array array['public.care_notice_claim(text,integer)','public.care_notice_authorize(uuid,uuid)','public.care_notice_finish(uuid,uuid,text)'] loop
  assert has_function_privilege('service_role',f,'execute'),f;
 end loop;
 assert not has_function_privilege('service_role','public.care_notice_materialize(timestamp with time zone)','execute');
 assert has_function_privilege('authenticated','public.care_notice_read()','execute') and has_function_privilege('authenticated','public.care_notice_command(jsonb)','execute');
 assert not has_function_privilege('anon','public.care_notice_read()','execute') and not has_function_privilege('anon','public.care_notice_command(jsonb)','execute');
 foreach t in array array['public.care_notice_preferences','public.care_notice_jobs','public.care_notice_attempts'] loop
  foreach r in array array['anon','authenticated','service_role'] loop
   assert not has_table_privilege(r,t,'select') and not has_table_privilege(r,t,'insert') and not has_table_privilege(r,t,'update'),t||' '||r;
  end loop;
 end loop;
 assert position('care_notice_materialize' in pg_get_functiondef('public.care_reminder_tick()'::regprocedure))>0
  and position('care_notice_maintenance' in pg_get_functiondef('public.care_reminder_tick()'::regprocedure))>0,'el cron de CU-06 genera los avisos de cuenta';
end $$;

-- 7. Retención de 90 días y los avisos de medicación de CU-06 sin cambios.
do $$ declare j uuid; begin
 insert into public.care_notice_jobs(actor_id,kind,day,preference_version,device_id,due_at,expires_at,state,next_attempt)
  values('95000000-0000-4000-8000-000000000020','dia','2026-01-01',1,'95000000-0000-4000-8000-0000000000d1',now()-interval '100 days',now()-interval '100 days','accepted',now()) returning id into j;
 insert into public.care_notice_jobs(actor_id,kind,day,preference_version,device_id,due_at,expires_at,state,next_attempt)
  values('95000000-0000-4000-8000-000000000020','dia','2026-01-02',1,'95000000-0000-4000-8000-0000000000d1',now()-interval '100 days',now()-interval '100 days','scheduled',now());
 perform public.care_notice_maintenance(now());
 assert not exists(select 1 from public.care_notice_jobs where id=j),'terminado viejo borrado';
 -- Uno viejo que seguía programado se cancela y, como ya pasó la retención, se borra en la misma pasada.
 assert not exists(select 1 from public.care_notice_jobs where day='2026-01-02'),'lo viejo no queda programado';
 assert (select count(*) from public.care_reminder_jobs)=current_setting('test.cu06')::bigint,'CU-06 sin cambios';
end $$;
-- 8. Una cuenta sin decidir que ya eligió avisos de medicación (CU-06) no se habilita al encender un aviso de cuenta:
-- habilitarla los mandaría sin que la persona lo pida.
do $$ declare uid uuid:='95000000-0000-4000-8000-000000000020'; c1 uuid:=current_setting('test.c1')::uuid; mid uuid; sid uuid; r jsonb; begin
 perform pg_temp.as_user(uid::text);
 update public.care_reminder_devices set enabled=true where id='95000000-0000-4000-8000-0000000000d2';
 update public.care_reminder_accounts set enabled=false,version=0 where actor_id=uid;
 select id into mid from public.care_memberships where user_id=uid and circle_id=c1 and revoked_at is null;
 select id into sid from public.care_schedules where circle_id=c1 limit 1;
 insert into public.care_reminder_preferences(actor_id,circle_id,membership_id,schedule_id,version,enabled,times,devices)
  values(uid,c1,mid,sid,1,true,'[]'::jsonb,array['95000000-0000-4000-8000-0000000000d2']::uuid[]);
 r:=pg_temp.cmd(jsonb_build_object('action','preferences','expectedVersion',(select version from public.care_notice_preferences where actor_id=uid),'dia',true,'diaHora','08:00',
  'semana',false,'semanaDia',0,'semanaHora','20:00','zona','America/Argentina/Buenos_Aires','devices',jsonb_build_array('95000000-0000-4000-8000-0000000000d2')));
 assert r->>'status'='200',r::text;
 assert (select not enabled and version=0 from public.care_reminder_accounts where actor_id=uid),'no levanta la pausa de medicación';
end $$;

-- 9. Un error de los avisos de cuenta no corta el ciclo del cron: los recordatorios de CU-06 siguen y las demás cuentas
-- se generan igual. Una zona que la base ya no reconoce hace fallar la generación de esa cuenta.
do $$ declare t timestamptz; begin
 update public.care_reminder_config set enabled=true,url=null,public_key='fixture-c2b';
 insert into auth.users(id,email) values('95000000-0000-4000-8000-000000000023','c2b-rota@example.invalid');
 insert into public.care_profiles(user_id,name) values('95000000-0000-4000-8000-000000000023','Zona rota C2b');
 insert into public.care_reminder_accounts values('95000000-0000-4000-8000-000000000023',true,1,now()-interval '1 hour');
 insert into public.care_reminder_devices(id,actor_id,binding_hash,endpoint_hash,endpoint,p256dh,auth_key,public_key,name,enabled,since) values
  ('95000000-0000-4000-8000-0000000000d3','95000000-0000-4000-8000-000000000023',repeat('7',64),repeat('8',64),'https://fcm.googleapis.com/fcm/send/c2b3',repeat('a',87),repeat('b',22),'fixture-c2b','Rota',true,now()-interval '1 hour');
 insert into public.care_notice_preferences(actor_id,version,dia,dia_hora,semana,semana_dia,semana_hora,zona,devices)
  values('95000000-0000-4000-8000-000000000023',1,true,'08:00',false,0,'20:00','Zona/Rota',array['95000000-0000-4000-8000-0000000000d3']::uuid[]);
 update public.care_reminder_accounts set enabled=true,version=1 where actor_id='95000000-0000-4000-8000-000000000020';
 update public.care_notice_preferences set generated_at=null;
 perform public.care_reminder_tick();
 select last_tick into t from public.care_reminder_config;
 assert t>=now(),'el ciclo terminó';
 assert (select generated_at is not null from public.care_notice_preferences where actor_id='95000000-0000-4000-8000-000000000020'),'la otra cuenta se generó';
 assert (select count(*) from public.care_notice_jobs where kind='dia' and device_id='95000000-0000-4000-8000-0000000000d2' and state='scheduled')>0,'con sus avisos';
end $$;
rollback;
