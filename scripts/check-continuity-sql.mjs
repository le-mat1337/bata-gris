import fs from 'node:fs'
import {load} from './lib/load-ts.mjs'
import {fixture} from './fixtures/ux04b.mjs'
const {emptyMedicalResult}=load('lib/schemas/medical-result.ts'),{buildSectionOriginals,SECTION_LABELS}=load('lib/schemas/clinical-validation.ts')
const result={...emptyMedicalResult(),triage:{origen:'sin_clasificacion',fundamento:'Fixture sin clasificación'},observaciones:[{id:'24000000-0000-4000-8000-000000000099',referenciaConsulta:null,referenciaObservacion:null,evolucion:'nuevo',texto:'Observación ficticia'}]}
const sections=Object.entries(buildSectionOriginals(fixture)).map(([sectionKey,original])=>({sectionKey,label:SECTION_LABELS[sectionKey],action:'accepted',original,final:original}))
const partial=sections.map(s=>({sectionKey:s.sectionKey,action:'accepted',editedText:{kind:'original'},note:''}))
const q=v=>`'${JSON.stringify(v).replaceAll("'","''")}'::jsonb`
fs.writeFileSync('/tmp/continuity-integration.sql',`\\set ON_ERROR_STOP on
begin;
create function pg_temp.check(ok boolean,label text) returns void language plpgsql as $$ begin if ok is distinct from true then raise exception 'Falló: %',label; end if; end $$;
insert into auth.users(id,email) values('24000000-0000-4000-8000-000000000001','continuity-a@example.test'),('24000000-0000-4000-8000-000000000002','continuity-b@example.test');
insert into public.doctors(id,email,name,license_number) values('24000000-0000-4000-8000-000000000001','continuity-a@example.test','Ficticio A','FICTICIO'),('24000000-0000-4000-8000-000000000002','continuity-b@example.test','Ficticio B','FICTICIO');
insert into public.patients(id,doctor_id,email) values('24000000-0000-4000-8000-000000000003','24000000-0000-4000-8000-000000000001','patient@example.test');
insert into public.consultations(id,doctor_id,patient_id,status,clinical_summary,ai_output) values
('24000000-0000-4000-8000-000000000004','24000000-0000-4000-8000-000000000001','24000000-0000-4000-8000-000000000003','ai_generated','Fuente ficticia',${q(fixture)}),
('24000000-0000-4000-8000-000000000005','24000000-0000-4000-8000-000000000001','24000000-0000-4000-8000-000000000003','summarized','Actual ficticio','{}'),
('24000000-0000-4000-8000-000000000006','24000000-0000-4000-8000-000000000001',null,'summarized','Anónimo ficticio','{}');
update public.ux04b_activation set enabled=true; update public.clinical_result_activation set enabled=true;
create function pg_temp.sign(id uuid,r jsonb) returns jsonb language plpgsql as $$ declare a jsonb; output jsonb; begin
 a:=public.ux04b_review(id);
 a:=public.ux04b_review(id,jsonb_build_object('kind','create','operationId',gen_random_uuid(),'previousGeneration',null,'originalRef',a->>'originalRef','content',jsonb_build_object('schemaVersion','partial-review.v2','sections',${q(partial)},'validationNotes','','medicalResult',r)));
 perform pg_temp.check(a->>'status'='200','parcial integrado');
 output:=jsonb_build_object('validationVersion','clinical-validation.v2','sourceAiMetadata',(select ai_output->'metadata' from public.consultations where consultations.id=sign.id),'sections',${q(sections)},'medicalResult',r,'validatedByDoctorAt',clock_timestamp());
 return public.ux04b_validate(id,jsonb_build_object('generation',a->>'generation','version',a->'version','originalRef',a->>'originalRef'),output);
end $$;
create function pg_temp.command(id uuid,kind text,d jsonb) returns jsonb language sql as $$ select public.clinical_command(id,jsonb_build_object('kind',kind,'data',d)); $$;
set local request.jwt.claim.sub='24000000-0000-4000-8000-000000000001';set local role authenticated;
select pg_temp.check(pg_temp.sign('24000000-0000-4000-8000-000000000004',${q(result)})->>'status'='200','firma observación nueva');
do $$ declare c uuid:='24000000-0000-4000-8000-000000000005'; a jsonb; d jsonb; ctx jsonb; episode uuid:=gen_random_uuid(); closure uuid:=gen_random_uuid(); appt uuid:=gen_random_uuid(); care uuid:=gen_random_uuid(); task uuid:=gen_random_uuid(); begin
 a:=public.clinical_history(c);perform pg_temp.check(jsonb_array_length(a->'items')=1,'historia del mismo paciente');
 d:=jsonb_build_object('operationId',gen_random_uuid(),'expectedContextId',null,'expectedSummaryAt',null,'preparedSummary','Actual sin identificadores','references',jsonb_build_array(jsonb_build_object('consultationId','24000000-0000-4000-8000-000000000004','signedAt',a->'items'->0->>'signedAt','redactions',jsonb_build_array('Observación ficticia'))));
 perform pg_temp.check(public.clinical_context_save(c,jsonb_set(d,'{expectedSummaryAt}','"2020-01-01T00:00:00Z"'))->>'status'='409','resumen obsoleto');
 a:=public.clinical_context_save(c,d);perform pg_temp.check(a->>'status'='200','contexto confirmado');ctx:=a->'context';
 perform pg_temp.check(public.clinical_context_save(c,d)=a,'respuesta perdida contexto idempotente');
 perform pg_temp.check(public.clinical_context_save(c,jsonb_set(d,'{operationId}',to_jsonb(gen_random_uuid())))->>'status'='409','contexto obsoleto');
 perform pg_temp.check(public.clinical_context_save('24000000-0000-4000-8000-000000000006',jsonb_set(d,'{operationId}',to_jsonb(gen_random_uuid())))->>'status'='400','anónimo aislado');
 perform pg_temp.check(ctx->'sources'->0->>'preparedText' like '%[dato omitido]%' and ctx->'sources'->0->>'text' like '%Observación ficticia%','fuente y preparación separadas');
 d:=jsonb_build_object('operationId',episode,'action','create','procedure','Procedimiento ficticio','date',null);
 a:=pg_temp.command(c,'episode',d);perform pg_temp.check(a->>'status'='200','crear episodio');perform pg_temp.check(pg_temp.command(c,'episode',d)=a,'episodio idempotente');
 perform pg_temp.check(pg_temp.command(c,'episode',jsonb_build_object('operationId',gen_random_uuid(),'action','link','episodeId',episode,'linked',true))->>'status'='200','vincular episodio');
 perform pg_temp.check(pg_temp.command(c,'episode',jsonb_build_object('operationId',gen_random_uuid(),'action','status','episodeId',episode,'version',99,'status','cerrado'))->>'status'='409','episodio versión obsoleta');
 -- Provider fixture: same source, no real AI request.
 update public.consultations set status='ai_generated',ai_output=jsonb_set(${q(fixture)},'{metadata,promptVersion}','"clinical-analysis.v3"')||jsonb_build_object('longitudinalContext',jsonb_build_object('snapshotId',ctx->>'id','antecedentesConfirmados',jsonb_build_array(jsonb_build_object('consulta','24000000-0000-4000-8000-000000000004','fecha',ctx->'sources'->0->>'date','texto',ctx->'sources'->0->>'preparedText')),'historicosInciertos','[]'::jsonb)) where id=c;
 a:=pg_temp.sign(c,jsonb_set(${q(result)},'{observaciones}',jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'referenciaConsulta','24000000-0000-4000-8000-000000000004','referenciaObservacion','24000000-0000-4000-8000-000000000099','evolucion','persistente','texto','Persistencia declarada ficticia'))));
 perform pg_temp.check(a->>'status'='200','firma v3 y referencia seleccionada');
 d:=jsonb_build_object('operationId',closure,'expectedVersion',0,'indications','Indicación ficticia','alarms','Alarma ficticia','followUp','Control ficticio','documents',jsonb_build_array('indicaciones'));
 a:=pg_temp.command(c,'closure',d);perform pg_temp.check(a->>'status'='200','cierre');perform pg_temp.check(pg_temp.command(c,'closure',d)=a,'cierre idempotente');
 perform pg_temp.check(pg_temp.command(c,'closure',jsonb_set(d,'{operationId}',to_jsonb(gen_random_uuid())))->>'status'='409','cierre concurrente');
 d:=jsonb_build_object('operationId',gen_random_uuid(),'id',appt,'version',0,'date','2026-10-01','time',null,'zone','America/Argentina/Tucuman','status','propuesta');
 perform pg_temp.check(pg_temp.command(c,'appointment',d)->>'status'='200','cita sin instante');
 perform pg_temp.check((select instant is null from public.clinical_appointments where id=appt),'sin reserva ficticia');
 perform pg_temp.check(pg_temp.command(c,'appointment',jsonb_set(jsonb_set(d,'{operationId}',to_jsonb(gen_random_uuid())),'{status}','"confirmada_por_medico"'))->>'status'='400','confirmación exige hora');
 perform pg_temp.check(pg_temp.command(c,'task',jsonb_build_object('operationId',gen_random_uuid(),'id',task,'version',0,'dueDate','2026-10-01','text','Tarea ficticia','status','pendiente'))->>'status'='200','tarea');
 perform pg_temp.check(pg_temp.command(c,'caregiver',jsonb_build_object('operationId',gen_random_uuid(),'id',care,'action','authorize','name','Cuidador ficticio','relationship','Familiar','email','care@example.test','scope',jsonb_build_array('indicaciones'),'authorization','Autorización ficticia registrada'))->>'status'='200','autorización');
 d:=jsonb_build_object('operationId',gen_random_uuid(),'closureId',closure,'recipient','paciente','caregiverId',null,'destination','patient@example.test','correctionReason','','confirmed',true);
 perform pg_temp.check(pg_temp.command(c,'message',d)->>'status'='503','correo normal desactivado');
 perform pg_temp.check((select count(*) from public.clinical_outbox)=0,'no encolar sorpresa');
 perform pg_temp.check(public.clinical_timeline('24000000-0000-4000-8000-000000000003')->'items' is not null,'timeline');
end $$;
set local request.jwt.claim.sub='24000000-0000-4000-8000-000000000002';
select pg_temp.check(public.clinical_history('24000000-0000-4000-8000-000000000005')->>'status'='404','historia ajena');
select pg_temp.check(public.clinical_operational_read('24000000-0000-4000-8000-000000000005')->>'status'='404','cierre ajeno');
select pg_temp.check((select count(*) from public.clinical_closures)=0,'RLS cierres');
reset role;
update public.clinical_runtime set simulation_enabled=true;
set local request.jwt.claim.sub='24000000-0000-4000-8000-000000000001';set local role authenticated;
do $$ declare c uuid:='24000000-0000-4000-8000-000000000005'; d jsonb; a jsonb; mid uuid; closing uuid; begin
 select id into closing from public.clinical_closures where consultation_id=c;
 d:=jsonb_build_object('operationId',gen_random_uuid(),'closureId',closing,'recipient','paciente','caregiverId',null,'destination','patient@example.test','correctionReason','','confirmed',true);
 a:=pg_temp.command(c,'message',d);perform pg_temp.check(a->>'status'='200','outbox simulado');mid:=(a->'value'->>'id')::uuid;
 perform pg_temp.check(pg_temp.command(c,'message',d)=a,'outbox idempotente');
 d:=jsonb_build_object('operationId',gen_random_uuid(),'id',mid,'action','process','outcome','incierto');
 perform pg_temp.check(pg_temp.command(c,'delivery',d)->>'status'='200','entrega incierta');
 perform pg_temp.check(pg_temp.command(c,'delivery',jsonb_set(d,'{operationId}',to_jsonb(gen_random_uuid())))->>'status'='409','no reenviar incertidumbre');
 d:=jsonb_build_object('operationId',gen_random_uuid(),'id',mid,'action','reconcile','outcome','entregado');
 perform pg_temp.check(pg_temp.command(c,'delivery',d)->>'status'='200','reconciliar entrega');
 perform pg_temp.check((select count(*) from public.clinical_delivery_events where message_id=mid)=3,'eventos de entrega');
end $$;
reset role;
update public.clinical_runtime set verification_secret_hash=encode(extensions.digest(repeat('x',32),'sha256'),'hex');
set local role authenticated;
select pg_temp.check(not public.clinical_term_attest('{"sistema":"CIE-11-MMS","version":"2026-01","codigo":"1A00","descripcion":"Fixture OMS","entidad":"http://id.who.int/icd/release/11/2026-01/mms/123","estado":"verificado"}',repeat('z',32)),'no falsificar atestación');
select pg_temp.check(public.clinical_term_attest('{"sistema":"CIE-11-MMS","version":"2026-01","codigo":"1A00","descripcion":"Fixture OMS","entidad":"http://id.who.int/icd/release/11/2026-01/mms/123","estado":"verificado"}',repeat('x',32)),'atestación servidor fixture');
do $$ declare c uuid:='24000000-0000-4000-8000-000000000005'; closing uuid; care uuid; d jsonb; a jsonb; mid uuid; begin
 select id into closing from public.clinical_closures where consultation_id=c;
 select id into care from public.clinical_caregivers where revoked_at is null;
 d:=jsonb_build_object('operationId',gen_random_uuid(),'closureId',closing,'recipient','cuidador','caregiverId',care,'destination','care@example.test','correctionReason','','confirmed',true);
 a:=pg_temp.command(c,'message',d);perform pg_temp.check(a->>'status'='200','mensaje a cuidador autorizado');mid:=(a->'value'->>'id')::uuid;
 perform pg_temp.check((select payload->>'alarmas' is null and payload->>'seguimiento' is null from public.clinical_outbox where id=mid),'solo documentos seleccionados');
 perform pg_temp.check(pg_temp.command(c,'caregiver',jsonb_build_object('operationId',gen_random_uuid(),'id',care,'action','revoke'))->>'status'='200','revocación');
 a:=pg_temp.command(c,'delivery',jsonb_build_object('operationId',gen_random_uuid(),'id',mid,'action','process','outcome','aceptado_por_proveedor'));
 perform pg_temp.check(a->'value'->>'status'='fallido','revocación bloquea procesamiento');
 d:=jsonb_build_object('operationId',gen_random_uuid(),'closureId',closing,'recipient','paciente','caregiverId',null,'destination','correction@example.test','correctionReason','','confirmed',true);
 perform pg_temp.check(pg_temp.command(c,'message',d)->>'status'='409','corrección exige motivo');
 d:=jsonb_set(d,'{correctionReason}','"Corrección explícita ficticia"');
 perform pg_temp.check(pg_temp.command(c,'message',d)->>'status'='200','corrección registrada');
 perform pg_temp.check((select email='patient@example.test' from public.patients where id='24000000-0000-4000-8000-000000000003'),'ficha no modificada por destino');
end $$;
reset role;
do $$ declare c public.consultations%rowtype; r jsonb; code jsonb; begin
 select * into c from public.consultations where id='24000000-0000-4000-8000-000000000005';
 select a.code into code from public.clinical_term_attestations a where doctor_id=c.doctor_id;
 r:=jsonb_set(${q(result)},'{observaciones}','[]');r:=jsonb_set(r,'{diagnosticos}',jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'descripcion','Fixture','estado','confirmado','codificacion',code)));
 perform pg_temp.check(public.clinical_result_references_valid(c,r),'código atestado disponible');
 perform pg_temp.check(not public.clinical_result_references_valid(c,jsonb_set(r,'{diagnosticos,0,codificacion,descripcion}','"Distinto"')),'no falsificar descripción');
 update public.clinical_term_attestations set verified_at=clock_timestamp()-interval '10 minutes';
 perform pg_temp.check(not public.clinical_result_references_valid(c,r),'atestación vencida');
end $$;
update public.doctors set deactivated_at=clock_timestamp() where id='24000000-0000-4000-8000-000000000001';
set local role authenticated;
select pg_temp.check(public.clinical_history('24000000-0000-4000-8000-000000000005')->>'status'='403','médico inactivo');
select pg_temp.check((select count(*) from public.clinical_contexts)=0,'RLS médico inactivo');
reset role;
rollback;
`)
console.log('SQL integrado generado con fixtures ficticios')
