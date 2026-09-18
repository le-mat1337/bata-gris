-- Ejecutar SOLO tras inspección, en la MISMA transacción que la migración y con
-- ROLLBACK final. No aplica migraciones automáticamente ni instala jobs.
-- Ficticios: IDs de este archivo; ninguna consulta existente se modifica.
create function pg_temp.check(ok boolean, label text) returns void language plpgsql as $$
begin if ok is distinct from true then raise exception 'Fallo: %',label; end if; end $$;
-- Falla técnica inyectada exclusivamente dentro del rollback para verificar atomicidad.
create function pg_temp.reject_final_audit() returns trigger language plpgsql as $$
begin
 if new.consultation_id='040b0000-0000-4000-8000-000000000003' and new.action='partial_review_validated'
   and current_setting('ux04b.test_fail',true)='yes' then raise exception using message='Fallo técnico simulado',errcode='P0001'; end if;
 return new;
end $$;
create trigger ux04b_test_audit before insert on public.audit_logs for each row execute function pg_temp.reject_final_audit();
insert into auth.users(id,email) values
 ('040b0000-0000-4000-8000-000000000001','ux04b-sql-a@example.test'),
 ('040b0000-0000-4000-8000-000000000002','ux04b-sql-b@example.test');
insert into public.doctors(id,name,email,license_number) values
 ('040b0000-0000-4000-8000-000000000001','Ficticio A','ux04b-sql-a@example.test','FICTICIO'),
 ('040b0000-0000-4000-8000-000000000002','Ficticio B','ux04b-sql-b@example.test','FICTICIO');
insert into public.consultations(id,doctor_id,status,ai_output) values
 ('040b0000-0000-4000-8000-000000000003','040b0000-0000-4000-8000-000000000001','ai_generated',
 '{"structuredData":{"motivoConsulta":{"estado":"no_informado"},"sintomas":{"estado":"no_informado"},"alergias":{"estado":"no_informado"},"medicacionActual":{"estado":"no_informado"},"antecedentesPersonales":{"estado":"no_informado"},"antecedentesFamiliares":{"estado":"no_informado"},"antecedentesQuirurgicos":{"estado":"no_informado"},"habitosToxicos":{"estado":"no_informado"},"signosVitales":{"estado":"no_informado"},"datosContextuales":{"edadMencionada":null,"generoMencionado":null,"embarazoMencionado":"no_informado"}},"analysis":{"resumenClinico":"Caso ficticio UX04B para verificar recuperación.","triage":{"nivel":"bajo","scoreNumerico":1,"fundamento":"Fixture ficticio, sin evaluación clínica","redFlags":["Alerta ficticia"],"esOrientativo":true},"diagnosticosDiferenciales":[{"nombre":"Diferencial ficticio","probabilidad":"baja","cie10":"Z00","fundamento":"Caso sintético","evidenciaAFavor":["Ejemplo"],"evidenciaEnContra":["Faltan datos"]}],"pautasAlarma":["Pauta ficticia"],"preguntasFaltantes":["Información faltante ficticia"],"sugerenciasMedicas":[],"limitaciones":["Fixture de interfaz sin evaluación de personas"],"disclaimer":"Orientativo. Requiere validación médica."},"metadata":{"promptVersion":"clinical-analysis.v2","modelUsed":"fixture-local-ux04b"}}');
select pg_temp.check(not public.ux04b_available(),'cerrada por defecto');
select pg_temp.check(not public.ux04b_content_valid(null),'null inválido');
select pg_temp.check(not public.ux04b_content_valid('{"schemaVersion":"partial-review.v1","sections":[{"sectionKey":null,"action":null,"editedText":{"kind":"text","value":""},"note":""}],"validationNotes":""}'),'clave null inválida');
select pg_temp.check(not public.ux04b_content_valid('{"schemaVersion":"partial-review.v1","sections":[],"validationNotes":"","extra":true}'),'extras inválidos');
select pg_temp.check(public.ux04b_review('040b0000-0000-4000-8000-000000000003')->>'status'='401','sin sesión');
set local request.jwt.claim.sub='040b0000-0000-4000-8000-000000000001';
set local role authenticated;
select pg_temp.check(public.ux04b_review('040b0000-0000-4000-8000-000000000003')->>'status'='503','RPC cerrada');
select pg_temp.check(not has_table_privilege(current_user,'public.partial_reviews','INSERT'),'sin escritura directa');
select pg_temp.check(not has_function_privilege('service_role','public.ux04b_review(uuid,jsonb)','EXECUTE'),'sin service role');
reset role;
-- Habilitación exclusivamente transaccional para pruebas; nunca se COMMITea.
update public.ux04b_activation set enabled=true;
set local role authenticated;
do $$
declare a jsonb; b jsonb; req jsonb; c jsonb := '{"schemaVersion":"partial-review.v1","sections":[],"validationNotes":"FICTICIO-UX04B"}'; id uuid := '040b0000-0000-4000-8000-000000000003';
begin
 a := public.ux04b_review(id);
 req := jsonb_build_object('kind','create','operationId',gen_random_uuid(),'previousGeneration',null,'originalRef',a->>'originalRef','content',c);
 a := public.ux04b_review(id,req);
 perform pg_temp.check(a->>'status'='200' and a->>'version'='1','crear');
 perform pg_temp.check((select count(*) from public.partial_reviews)=1,'RLS propia');
 b := public.ux04b_review(id,req);
 perform pg_temp.check(a->>'expiresAt'=b->>'expiresAt' and a->>'version'=b->>'version','retry no renueva');
 req := jsonb_build_object('kind','save','operationId',gen_random_uuid(),'generation',a->>'generation','version',1,'originalRef',a->>'originalRef','content',c);
 b := public.ux04b_review(id,req);
 perform pg_temp.check(b->>'status'='200' and a->>'expiresAt'=b->>'expiresAt' and b->>'version'='1','no-op no renueva');
 req := jsonb_set(req,'{content,validationNotes}','"FICTICIO CAMBIO"');
 perform pg_temp.check(public.ux04b_review(id,req)->>'status'='409','operación no reutilizable');
 req := jsonb_set(req,'{operationId}',to_jsonb(gen_random_uuid()));
 b := public.ux04b_review(id,req);
 perform pg_temp.check(b->>'status'='200' and b->>'version'='2','cambio incrementa');
 req := jsonb_set(req,'{operationId}',to_jsonb(gen_random_uuid()));
 perform pg_temp.check(public.ux04b_review(id,req)->>'status'='409','segunda pestaña obsoleta');
 req := jsonb_build_object('kind','discard','operationId',gen_random_uuid(),'generation',b->>'generation','version',2,'originalRef',b->>'originalRef');
 b := public.ux04b_review(id,req);
 perform pg_temp.check(b->>'state'='discarded' and b->'content'='null'::jsonb,'descarte elimina');
 perform pg_temp.check((select count(*) from public.partial_reviews)=0,'sin parcial descartado');
 req := jsonb_build_object('kind','save','operationId',gen_random_uuid(),'generation',a->>'generation','version',2,'originalRef',a->>'originalRef','content',c);
 perform pg_temp.check(public.ux04b_review(id,req)->>'status'='409','autosave tardío no recrea');
 req := jsonb_build_object('kind','create','operationId',gen_random_uuid(),'previousGeneration',a->>'generation','originalRef',a->>'originalRef','content',c);
 perform pg_temp.check(public.ux04b_review(id,req)->>'status'='400','reinicio exige vacío');
 req := jsonb_set(req,'{content}','{"schemaVersion":"partial-review.v1","sections":[],"validationNotes":""}');
 b := public.ux04b_review(id,req);
 perform pg_temp.check(b->>'state'='active' and b->>'generation'<>a->>'generation','nuevo ciclo');
end $$;
set local request.jwt.claim.sub='040b0000-0000-4000-8000-000000000002';
select pg_temp.check(public.ux04b_review('040b0000-0000-4000-8000-000000000003')=public.ux04b_review('040b0000-0000-4000-8000-000000000099'),'ajeno inexistente indistinguibles');
select pg_temp.check((select count(*) from public.partial_reviews)=0,'RLS otro médico');
reset role;
update public.doctors set deactivated_at=clock_timestamp() where id='040b0000-0000-4000-8000-000000000001';
set local role authenticated;
set local request.jwt.claim.sub='040b0000-0000-4000-8000-000000000001';
select pg_temp.check(public.ux04b_review('040b0000-0000-4000-8000-000000000003')->>'status'='403','desactivado RPC');
select pg_temp.check((select count(*) from public.partial_reviews)=0,'desactivado RLS');
reset role;
update public.doctors set deactivated_at=null where id='040b0000-0000-4000-8000-000000000001';
update public.partial_reviews set created_at=clock_timestamp()-interval '29 days',last_content_change_at=clock_timestamp()-interval '1 day',expires_at=clock_timestamp()+interval '1 day';
set local role authenticated;
do $$
declare a jsonb; b jsonb; req jsonb; id uuid := '040b0000-0000-4000-8000-000000000003';
begin
 a:=public.ux04b_review(id);
 req:=jsonb_build_object('kind','save','operationId',gen_random_uuid(),'generation',a->>'generation','version',1,'originalRef',a->>'originalRef','content','{"schemaVersion":"partial-review.v1","sections":[],"validationNotes":"Cambio ficticio"}'::jsonb);
 b:=public.ux04b_review(id,req);
 perform pg_temp.check(b->>'status'='200' and (b->>'expiresAt')::timestamptz < clock_timestamp()+interval '25 hours','tope 30 días');
end $$;
reset role;
update public.partial_reviews set expires_at=clock_timestamp();
set local role authenticated;
select pg_temp.check((select count(*) from public.partial_reviews)=0,'RLS bloquea exactamente al vencer');
select pg_temp.check(public.ux04b_review('040b0000-0000-4000-8000-000000000003')->>'state'='expired','purga oportunista');
reset role;
select pg_temp.check((select count(*) from public.partial_reviews)=0,'contenido vencido eliminado');
set local role authenticated;
do $$
declare a jsonb; b jsonb; req jsonb; output jsonb; sections jsonb; ai jsonb; id uuid := '040b0000-0000-4000-8000-000000000003';
begin
 a:=public.ux04b_review(id);
 b:=public.ux04b_review(id,jsonb_build_object('kind','create','operationId',gen_random_uuid(),'previousGeneration',a->>'generation','originalRef',a->>'originalRef','content','{"schemaVersion":"partial-review.v1","sections":[],"validationNotes":""}'::jsonb));
 ai:=b->'analysis';
 select jsonb_agg(jsonb_build_object('sectionKey',key,'action','accepted','editedText',jsonb_build_object('kind','original'),'note','')) into sections
 from jsonb_each(ai->'analysis') unioned;
 sections:=sections||jsonb_build_array(jsonb_build_object('sectionKey','datosClinicosEstructurados','action','accepted','editedText',jsonb_build_object('kind','original'),'note',''));
 req:=jsonb_build_object('kind','save','operationId',gen_random_uuid(),'generation',b->>'generation','version',1,'originalRef',b->>'originalRef','content',jsonb_build_object('schemaVersion','partial-review.v1','sections',sections,'validationNotes',''));
 b:=public.ux04b_review(id,req);
 perform pg_temp.check(b->>'status'='200','nueve decisiones guardadas');
 select jsonb_agg(jsonb_build_object('sectionKey',value->>'sectionKey','label','Ficticio','action','accepted','original',case when value->>'sectionKey'='datosClinicosEstructurados' then ai->'structuredData' else ai->'analysis'->(value->>'sectionKey') end,'final',case when value->>'sectionKey'='datosClinicosEstructurados' then ai->'structuredData' else ai->'analysis'->(value->>'sectionKey') end)) into sections from jsonb_array_elements(sections);
 output:=jsonb_build_object('sourceAiMetadata',ai->'metadata','sections',sections,'validatedByDoctorAt',clock_timestamp(),'validationVersion','clinical-validation.v1');
 a:=jsonb_build_object('generation',b->>'generation','version',1,'originalRef',b->>'originalRef');
 perform pg_temp.check(public.ux04b_validate(id,a,output)->>'status'='409','previa obsoleta');
 a:=jsonb_set(a,'{version}','2');
 perform set_config('ux04b.test_fail','yes',true);
 begin
   perform public.ux04b_validate(id,a,output);
   raise exception using message='No se inyectó el fallo de auditoría',errcode='XX000';
 exception when sqlstate 'P0001' then null;
 end;
 perform pg_temp.check((select status='ai_generated' from public.consultations where consultations.id='040b0000-0000-4000-8000-000000000003'),'fallo revierte resultado final');
 perform pg_temp.check((select count(*) from public.partial_reviews)=1,'fallo conserva contenido parcial');
 perform pg_temp.check(public.ux04b_review(id)->>'state'='active','fallo revierte cierre de ciclo');
 perform set_config('ux04b.test_fail','no',true);
 perform pg_temp.check(public.ux04b_validate(id,a,output)->>'status'='200','cierre atómico');
 perform pg_temp.check((select count(*) from public.partial_reviews)=0,'validación elimina parcial');
 perform pg_temp.check((select ai_output=ai and status='validated' from public.consultations where consultations.id='040b0000-0000-4000-8000-000000000003'),'original inmutable');
 perform pg_temp.check(public.ux04b_review(id,req)->>'status'='409','autosave después de validar');
end $$;
reset role;
select pg_temp.check(not exists(select 1 from public.audit_logs where consultation_id='040b0000-0000-4000-8000-000000000003' and after::text like '%FICTICIO%'),'audit sin contenido');
select 'UX04B: contrato, propietario, inactivo, concurrencia optimista, retención, descarte y validación OK' as resultado;
-- Purga sin lecturas clínicas: recrear fixture separada dentro del rollback.
insert into public.consultations(id,doctor_id,status,ai_output)
  select '040b0000-0000-4000-8000-000000000004',doctor_id,'ai_generated',ai_output
  from public.consultations where id='040b0000-0000-4000-8000-000000000003';
set local role authenticated;
do $$ declare a jsonb; begin
 a:=public.ux04b_review('040b0000-0000-4000-8000-000000000004');
 perform pg_temp.check(public.ux04b_review('040b0000-0000-4000-8000-000000000004',jsonb_build_object('kind','create','operationId',gen_random_uuid(),'previousGeneration',null,'originalRef',a->>'originalRef','content','{"schemaVersion":"partial-review.v1","sections":[],"validationNotes":""}'::jsonb))->>'status'='200','crear fixture purga');
end $$;
reset role;
-- Desactivar no debe abrir el camino legacy y dejar contenido parcial sin cerrar.
update public.ux04b_activation set enabled=false;
set local role authenticated;
do $$ declare denied boolean:=false; begin
 begin
  update public.consultations set status='validated' where id='040b0000-0000-4000-8000-000000000004';
 exception when sqlstate 'P0001' then denied:=true;
 end;
 perform pg_temp.check(denied,'desactivar no permite eludir cierre');
end $$;
reset role;
update public.ux04b_activation set enabled=true;
update public.partial_reviews set expires_at=clock_timestamp()-interval '1 hour' where consultation_id='040b0000-0000-4000-8000-000000000004';
select pg_temp.check(public.ux04b_purge()=1,'purga operador sin visitas');
select pg_temp.check(public.ux04b_purge()=0,'purga repetida idempotente');
select pg_temp.check((select state='expired' from public.partial_review_cycles where consultation_id='040b0000-0000-4000-8000-000000000004'),'marcador tras purga');

select pg_temp.check(public.ux04b_trim(E'\n\t Edición ficticia '||chr(160)||chr(65279))='Edición ficticia','trim clínico conserva semántica Zod');
