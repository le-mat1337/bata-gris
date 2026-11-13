// Local real Auth/PostgreSQL. No AI, mail, push subscription or external dispatch.
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {spawnSync} from 'node:child_process'
import {createClient} from '@supabase/supabase-js'
import {load} from './lib/load-ts.mjs'
const config=JSON.parse(fs.readFileSync('/tmp/batagris-supabase-status.json','utf8')),f=JSON.parse(fs.readFileSync(process.env.CU07_FIXTURE || '/tmp/cu07-fixtures.json','utf8'))
assert.equal(config.API_URL,'http://127.0.0.1:55321')
const out=process.env.CARE_EVIDENCE_OUT||'docs/cuidador/evidence/cu-07/engine';fs.mkdirSync(out,{recursive:true})
const results=[],pass=name=>{results.push(name);console.log('PASS',name);fs.writeFileSync(`${out}/results.json`,JSON.stringify({results,auth:'real local',postgres:'real local',external:false},null,2)+'\n')}
const q=v=>"'"+String(v).replaceAll("'","''")+"'",sql=s=>{const r=spawnSync('psql',['postgresql://postgres:postgres@127.0.0.1:55322/postgres','-X','-qAt','-v','ON_ERROR_STOP=1'],{input:s,encoding:'utf8'});if(r.status!==0){fs.writeFileSync('/tmp/cu07-sql-error.txt',r.stderr,{mode:0o600});throw Error('SQL failed; private diagnostic /tmp/cu07-sql-error.txt')}return r.stdout.trim()}
const clients={}
for(const [key,p] of Object.entries(f.accounts)){const c=createClient(config.API_URL,config.ANON_KEY,{auth:{persistSession:false,autoRefreshToken:false}});assert.ifError((await c.auth.signInWithPassword(p)).error);clients[key]=c}
const svc=createClient(config.API_URL,config.SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}})
async function rpc(c,name,args){const r=await c.rpc(name,args);if(r.error){fs.writeFileSync('/tmp/cu07-rpc-error.json',JSON.stringify({name,error:r.error}),{mode:0o600});throw Error('RPC failed: '+name)}return r.data}
const {doctor,owner,carer}=clients,{emptyDocument}=load('lib/voice/contracts.ts'),{emptyContent,instructionDetailSchema}=load('lib/care/instructions.ts'),{emptyNews}=load('lib/care/news.ts')
const {medicalDeliveriesSchema,careDeliveriesSchema,medicalDeliveryCommandSchema}=load('lib/care/deliveries.ts'),{summaryRecordSchema}=load('lib/care/summaries.ts'),{summaryText:summaryTextIn}=load('lib/care/summary-presentation.ts'),{translator}=load('lib/i18n/translator.ts'),summaryText=r=>summaryTextIn(r,{summaries:translator('es-AR','careSummaries'),instructions:translator('es-AR','careInstructions')},'es-AR')
const cid=randomUUID();f.consultation=cid
const medRead=()=>rpc(doctor,'care_delivery_medical_read',{p_consultation:cid}),read=()=>rpc(owner,'care_delivery_read',{p_circle:f.circleA})
const med=(body,c=doctor)=>rpc(c,'care_delivery_medical_command',{p_consultation:cid,p_command:body}),care=(body,c=owner,circle=f.circleA)=>rpc(c,'care_delivery_command',{p_circle:circle,p_command:body})
let voice
async function command(body){const r=await rpc(doctor,'voice_command',{p_id:cid,p_request:{operationId:randomUUID(),version:voice.version,...body}});assert.equal(r.status,200);voice=r.record;return r}
assert.equal((await rpc(doctor,'voice_start',{p_operation:cid,p_patient:f.patientA})).status,200)
voice=(await rpc(doctor,'voice_read',{p_id:cid})).record
const publish=(revision=1,sessionVersion=voice.version,selection=[{field:'doctorTreatment',replacesItemId:null},{field:'alarms',replacesItemId:null}])=>({action:'publish',operationId:randomUUID(),revision,sessionVersion,reviewed:true,selection})
assert.equal((await med(publish())).code,'source_changed')
const original='Tratamiento ficticio: media tableta (0,5), dos veces al día. No aumentar la cantidad. Inicio y duración no informados. '+ 'Contexto íntegro. '.repeat(700)
const text=original.slice(0,11980)+' FIN ÍNTEGRO.' // fixture constructed, never product truncation
const document={...emptyDocument(),summary:'CONTENIDO PRIVADO NO SELECCIONADO',findings:'HALLAZGO EXCLUIDO',doctorTreatment:text,recommendations:'RECOMENDACIÓN NO SELECCIONADA',alarms:'Si aparece la condición ficticia, consultar; no es una tarea diaria.',followUp:'Control según indicación. Sin reserva de agenda.',medicationOptions:[{name:'OPCIÓN IA EXCLUIDA',rationale:'Sugerencia sin prescripción',references:[]}]}
await command({kind:'save',document});await command({kind:'finalize',reviewed:true})
const prepared=medicalDeliveriesSchema.parse(await medRead());assert.equal(prepared.closed,true);assert.equal(prepared.fields.length,4)
assert(!JSON.stringify(prepared).includes('OPCIÓN IA EXCLUIDA'));assert(!JSON.stringify(prepared).includes('HALLAZGO EXCLUIDO'))
const body=publish(),both=await Promise.all([med(body),med({...body,operationId:randomUUID()})]);assert(both.every(x=>x.status===200));assert.equal(both[0].publicationId,both[1].publicationId)
f.publication=both[0].publicationId
assert.equal((await med(body)).replayed,true)
assert.equal((await med({...body,selection:[{field:'alarms',replacesItemId:null}]})).code,'operation_conflict')
assert.equal((await med({...body,operationId:randomUUID(),selection:[{field:'followUp',replacesItemId:null}]})).code,'already_published')
const delivery=careDeliveriesSchema.parse(await read()).deliveries[0]
assert.equal(delivery.items.length,2);assert.equal(delivery.items.find(i=>i.field==='doctorTreatment').text,text)
assert(!JSON.stringify(delivery).includes('RECOMENDACIÓN NO SELECCIONADA'));assert(!JSON.stringify(delivery).includes('PRIVADO'))
const stored=sql(`select string_agg(i.text,' ') from public.care_delivery_items i where publication_id=${q(f.publication)}`);assert(!stored.includes('EXCLUID'));assert(!stored.includes('NO SELECCIONADA'))
pass('Manual voice.v1 confirmation, exact 12k projection, excluded AI/private content, two publishers and durable retry')
for(const key of ['otherDoctor','doctorB','secretary','admin','stranger','owner']){assert.equal(await rpc(clients[key],'care_delivery_medical_read',{p_consultation:cid}),null);assert.equal((await med(publish(),clients[key])).status,404)}
assert(await rpc(clients.otherDoctor,'confirmed_document',{p_id:cid}),'Hospital reader remains allowed to read clinical history')
for(const key of ['doctor','otherDoctor','doctorB','secretary','admin','stranger'])assert.equal(await rpc(clients[key],'care_delivery_read',{p_circle:f.circleA}),null)
for(const table of ['care_deliveries','care_delivery_items','care_delivery_invalidations','care_delivery_incorporations','care_delivery_operations'])assert((await owner.from(table).select('*')).error)
assert.deepEqual((await owner.from('voice_revisions').select('*').eq('consultation_id',cid)).data,[])
assert.equal(await rpc(owner,'confirmed_document',{p_id:cid}),null)
assert((await owner.rpc('care_delivery_source',{p_instruction:randomUUID()})).error)
for(const extra of [{actorId:f.accounts.doctor.id},{document},{origin:'professional_delivery'}]){assert(!medicalDeliveryCommandSchema.safeParse({...body,...extra}).success);assert.equal((await med({...body,...extra})).status,400)}
assert.equal((await care({action:'incorporate',operationId:randomUUID(),items:[delivery.items[0].id],reviewed:true},owner,f.circleB)).status,404)
pass('Author-only publication, hospital reader denied publish, role/circle separation, strict commands and direct table/RPC isolation')
const manualId=randomUUID(),manual={...emptyContent('general'),receivedText:text.slice(0,500),professional:delivery.professional.name}
assert.equal((await rpc(owner,'care_instruction_command',{p_circle:f.circleA,p_command:{operationId:randomUUID(),instructionId:manualId,expectedVersion:0,action:'create',reviewed:true,content:manual,attachmentId:null,reason:null}})).status,200)
const item=delivery.items.find(i=>i.field==='doctorTreatment'),alarm=delivery.items.find(i=>i.field==='alarms'),incBody={action:'incorporate',operationId:randomUUID(),items:[item.id,alarm.id],reviewed:true}
const incs=await Promise.all([care(incBody),care({...incBody,operationId:randomUUID()},carer)]);assert(incs.every(x=>x.status===200));assert.deepEqual(incs[0].instructionIds,incs[1].instructionIds)
f.instruction=incs[0].instructionIds[0];f.alarmInstruction=incs[0].instructionIds[1]
assert.equal((await care(incBody)).replayed,true)
const detail=instructionDetailSchema.parse(await rpc(owner,'care_instruction_read',{p_circle:f.circleA,p_id:f.instruction}))
assert.equal(detail.origin,'professional_delivery');assert.equal(detail.current.content.receivedText,text);assert.equal(detail.current.professionalSource.revision,1)
assert.equal((await rpc(owner,'care_instruction_read',{p_circle:f.circleA,p_id:manualId})).origin,'manual_family')
const attack={operationId:randomUUID(),instructionId:f.instruction,expectedVersion:1,action:'correct',reviewed:true,content:manual,attachmentId:null,reason:null}
assert.equal((await rpc(owner,'care_instruction_command',{p_circle:f.circleA,p_command:attack})).code,'protected_source')
const assistId=randomUUID()
sql(`insert into public.care_assist_operations(id,actor_id,circle_id,membership_id,context,kind,request_hash,lease,state,result) select ${q(assistId)},${q(f.accounts.owner.id)},${q(f.circleA)},id,${q(JSON.stringify({form:'instruction',draftId:f.instruction}))}::jsonb,'transcribe',repeat('a',64),${q(randomUUID())},'ready','{"text":"aporte ficticio","channel":"voice","model":"local-double","prompt":"test"}' from public.care_memberships where circle_id=${q(f.circleA)} and user_id=${q(f.accounts.owner.id)} and revoked_at is null`)
assert.equal((await rpc(owner,'care_assist_command',{p_circle:f.circleA,p_input:{target:'instruction',command:attack,evidence:[{operationId:assistId,item:null}]}})).code,'protected_source')
pass('Shared incorporation uniqueness and retry, immutable verified origin, existing family load retained, CU02/CU05 edit bypass blocked')
const today=new Date().toISOString().slice(0,10),sid=randomUUID(),fc={action:'activate',operationId:randomUUID(),scheduleId:sid,instructionId:f.instruction,sourceVersion:1,expectedVersion:0,reviewed:true,config:{zone:'UTC',start:today,end:null,mode:'daily',slots:[{label:'Momento revisado por familia',time:null}],weekdays:[],hours:null,anchor:null},key:null,outcome:null,precision:null,date:null,at:null,note:null}
assert.equal((await rpc(owner,'care_follow_command',{p_circle:f.circleA,p_command:fc})).status,200);f.schedule=sid
assert.equal((await rpc(owner,'care_follow_command',{p_circle:f.circleA,p_command:{...fc,operationId:randomUUID(),scheduleId:randomUUID(),instructionId:f.alarmInstruction}})).code,'conditional_source')
const occ=(await rpc(owner,'care_follow_read',{p_circle:f.circleA,p_schedule:sid,p_from:today,p_to:today})).occasions[0]
const resultBody={...fc,operationId:randomUUID(),action:'record',config:null,key:occ.key,outcome:'done',precision:'day',date:today}
assert.equal((await rpc(carer,'care_follow_command',{p_circle:f.circleA,p_command:resultBody})).status,200)
const noteBody={action:'annotate',operationId:randomUUID(),instructionId:f.instruction,expectedVersion:1,text:'Nota familiar separada, no nueva prescripción.',reviewed:true}
assert.equal((await care(noteBody)).status,200);assert.equal(sql(`select count(*) from public.care_schedule_closures where schedule_id=${q(sid)}`),'0')
assert.equal((await care({...noteBody,operationId:randomUUID()},carer)).code,'version_conflict')
const nid=randomUUID();assert.equal((await rpc(carer,'care_news_command',{p_circle:f.circleA,p_command:{operationId:randomUUID(),newsId:nid,expectedVersion:0,action:'create',content:{...emptyNews(),text:'Observación ficticia del período',precision:'day',date:today},reason:null}})).status,200)
const previewId=randomUUID(),summaryId=randomUUID(),authorizationId=randomUUID(),returnId=randomUUID()
const summary=c=>rpc(owner,'care_summary_command',{p_circle:f.circleA,p_command:{operationId:randomUUID(),...c}})
assert.equal((await summary({action:'preview',id:previewId,period:{preset:'seven',from:null,to:null,zone:'UTC',olderQuestions:false}})).status,200)
assert.equal((await summary({action:'save',id:summaryId,previewId,selected:[nid],previousId:null,reviewed:true})).status,200)
const saved=summaryRecordSchema.parse(await rpc(owner,'care_summary_read',{p_circle:f.circleA,p_id:summaryId}));assert.equal(saved.document.contract,'care-summary.v2');assert.equal(saved.document.counts.done,1);assert(summaryText(saved).includes('Procedencia profesional verificada'));assert(summaryText(saved).includes('Nota familiar separada'))
assert.equal(await rpc(doctor,'care_summary_medical_read',{p_patient:f.patientA}),null,'Delivery grants no reverse access')
assert.equal((await rpc(svc,'care_summary_admin_command',{p_actor:f.accounts.admin.id,p_patient:f.patientA,p_command:{operationId:randomUUID(),id:authorizationId,doctorId:f.accounts.doctor.id,action:'authorize',expectedVersion:0}})).status,200)
assert.equal((await summary({action:'publish',id:returnId,summaryId,authorizationId,replacesId:null,reviewed:true})).status,200)
const medical=summaryRecordSchema.parse(await rpc(doctor,'care_summary_medical_read',{p_patient:f.patientA,p_publication:returnId}));assert.deepEqual(medical.document,saved.document)
f.summary=summaryId;f.returnPublication=returnId
pass('CU03 organization/declaration, conditional alarms, note without closure, CU04 news/snapshot v2 and explicitly authorized medical return')
// Real old records predate CU07; never reinterpret their source from current metadata.
const legacy=sql("select jsonb_build_object('id',id,'version',version,'previousId',previous_id,'document',document,'savedAt',created_at,'hasChanges',false) from public.care_summaries where document->>'contract'='care-summary.v1' limit 1")
assert(legacy,'Pre-existing v1 fixture required');summaryRecordSchema.parse(JSON.parse(legacy));pass('Pre-existing persisted care-summary.v1 still parses; no new-schema-only fixture claim')
await command({kind:'amend'});assert.equal((await medRead()).closed,false);assert.equal((await med({...publish(2),sessionVersion:voice.version})).code,'source_changed');assert.equal((await read()).deliveries[0].items[0].status.state,'available')
await command({kind:'save',document:{...document,doctorTreatment:'Nueva pauta ficticia completa. No aumentar.'}});await command({kind:'finalize',reviewed:true})
assert.equal((await med({...publish(1),selection:[{field:'followUp',replacesItemId:null}]})).code,'already_published')
assert.equal((await read()).deliveries[0].items.find(x=>x.id===item.id).status.state,'available')
// A future CU03 closure must not hide an earlier invalidation.
sql(`insert into public.care_schedule_closures values(${q(sid)},now()+interval '7 days','Organización reemplazada',2)`)
const successor=publish(2,voice.version,[{field:'doctorTreatment',replacesItemId:item.id},{field:'followUp',replacesItemId:null}]);assert.equal((await med({...successor,sessionVersion:voice.version-1})).code,'source_changed')
assert.equal((await med(successor)).status,200)
const changed=await read();assert.equal(changed.deliveries.find(x=>x.id===f.publication).items.find(x=>x.id===alarm.id).status.state,'available','Omitted alarms remain active')
assert.equal((await rpc(owner,'care_follow_command',{p_circle:f.circleA,p_command:{...fc,operationId:randomUUID(),scheduleId:randomUUID(),sourceVersion:2,expectedVersion:1}})).code,'source_invalidated')
const nextDay=new Date(Date.now()+86400000).toISOString().slice(0,10)
assert((await rpc(owner,'care_follow_read',{p_circle:f.circleA,p_schedule:sid,p_from:nextDay,p_to:nextDay})).occasions.every(o=>o.cancelled))
assert.equal((await rpc(owner,'care_follow_read',{p_circle:f.circleA,p_schedule:sid,p_from:today,p_to:today})).occasions[0].history[0].outcome,'done')
assert.deepEqual((await rpc(owner,'care_summary_read',{p_circle:f.circleA,p_id:summaryId})).document,saved.document)
const newDelivery=changed.deliveries[0],withdraw={action:'withdraw',operationId:randomUUID(),publicationId:newDelivery.id,reason:'Retirada ficticia de contenido compartido; consultar al profesional.',reviewed:true}
assert.equal((await med(withdraw)).status,200);assert.equal((await med(withdraw)).replayed,true)
assert((await read()).deliveries.find(x=>x.id===newDelivery.id).items.every(x=>x.text===null))
assert.equal((await care({action:'incorporate',operationId:randomUUID(),items:[newDelivery.items[0].id],reviewed:true})).code,'source_invalidated')
assert.equal((await care(incBody)).replayed,true,'Lost response can recover even after source invalidation')
pass('Draft corrections, stale source rejection, partial successor, earlier effective stop over future closure, withdrawal and preserved outcomes/snapshots')
// Historic authorship is not revoked when physician loses access.
assert.ifError((await svc.from('doctors').update({deactivated_at:new Date().toISOString()}).eq('id',f.accounts.doctor.id)).error)
assert.equal(await medRead(),null);assert((await read()).deliveries.some(d=>d.professional.id===f.accounts.doctor.id))
assert.ifError((await svc.from('doctors').update({deactivated_at:null}).eq('id',f.accounts.doctor.id)).error)
assert.ifError((await svc.from('hospitals').update({active:false}).eq('id',f.hospitalA)).error);assert.equal(await read(),null);assert.equal(await medRead(),null)
assert.ifError((await svc.from('hospitals').update({active:true}).eq('id',f.hospitalA)).error)
const jwt=(await carer.auth.getSession()).data.session.access_token
assert.equal((await rpc(svc,'care_admin_command',{p_actor:f.accounts.admin.id,p_command:{kind:'revoke_membership',operationId:randomUUID(),membershipId:f.carerMembershipId}})).status,200)
assert.equal((await carer.auth.getSession()).data.session.access_token,jwt);assert.equal(await rpc(carer,'care_delivery_read',{p_circle:f.circleA}),null)
assert.equal((await care({...incBody,operationId:randomUUID()},carer)).status,404)
fs.writeFileSync(process.env.CU07_FIXTURE || '/tmp/cu07-fixtures.json',JSON.stringify(f,null,2),{mode:0o600})
pass('Physician/hospital disablement, historical authorship retained, membership revoked with identical JWT')

// Additional lifecycle edges use the same JWTs and durable existing records.
const afterId=randomUUID(),afterPreview=randomUUID()
assert.equal((await summary({action:'preview',id:afterPreview,period:{preset:'seven',from:null,to:null,zone:'UTC',olderQuestions:false}})).status,200)
assert.equal((await summary({action:'save',id:afterId,previewId:afterPreview,selected:[],previousId:summaryId,reviewed:true})).status,200)
const after=await rpc(owner,'care_summary_read',{p_circle:f.circleA,p_id:afterId});assert.equal(after.hasChanges,false)
assert.equal((await rpc(doctor,'care_summary_medical_read',{p_patient:f.patientA,p_publication:returnId})).hasChanges,true)
assert(after.document.deliveries.some(d=>d.status.state==='replaced'))
assert.equal((await rpc(owner,'care_instruction_command',{p_circle:f.circleA,p_command:{...attack,operationId:randomUUID(),expectedVersion:2,action:'suspend',content:null,reason:'Decisión familiar informada, no orden médica'}})).status,200)
let suspended=instructionDetailSchema.parse(await rpc(owner,'care_instruction_read',{p_circle:f.circleA,p_id:f.instruction}));assert.equal(suspended.current.professionalSource.itemId,item.id);assert.equal(suspended.current.content.receivedText,text);assert.equal(suspended.current.familyNote.text,noteBody.text)
assert.equal((await rpc(owner,'care_instruction_command',{p_circle:f.circleA,p_command:{...attack,operationId:randomUUID(),expectedVersion:3,action:'archive',content:null,reason:'Archivo familiar'}})).status,200)
assert.equal((await care({action:'annotate',operationId:randomUUID(),instructionId:f.instruction,expectedVersion:4,text:null,reviewed:true})).status,200)
assert.equal((await rpc(owner,'care_instruction_read',{p_circle:f.circleA,p_id:f.instruction})).current.familyNote,null)
pass('New v2 snapshot reports unchanged after invalidation; old published snapshot signals change; family suspension/archive preserve long source and note; note removal explicit')
async function grant(person){const hash=randomUUID().replaceAll('-','').repeat(2);const invited=await rpc(svc,'care_admin_command',{p_actor:f.accounts.admin.id,p_token_hash:hash,p_command:{kind:'invite',input:{operationId:randomUUID(),patientId:f.patientA,hospitalId:f.hospitalA,email:person.email.toLowerCase(),name:'Nueva membresía ficticia CU07',role:'caregiver',relationship:'Familia',authorizedBy:'patient',authorizationReference:'Prueba local de autorización'}}});assert.equal(invited.status,200);assert.equal((await rpc(svc,'care_accept',{p_hash:hash,p_user:person.id})).status,200)}
await grant(f.accounts.carer);await grant(f.accounts.otherDoctor)
assert((await rpc(carer,'care_delivery_read',{p_circle:f.circleA})).deliveries.some(d=>d.items.some(i=>i.status.state==='withdrawn'&&i.text===null)))
assert.equal((await rpc(carer,'care_reminder_read',{p_circle:f.circleA})).preferences.length,0)
assert(await rpc(clients.otherDoctor,'care_delivery_read',{p_circle:f.circleA}));assert.equal((await med(publish(),clients.otherDoctor)).status,404)
pass('New membership reads authorized history but cannot revive withdrawal/preferences; dual physician/caregiver remains unable to publish another author')
for(const key of ['doctor','owner']){const c=clients[key],jwt=(await c.auth.getSession()).data.session.access_token;assert.ifError((await svc.auth.admin.updateUserById(f.accounts[key].id,{ban_duration:'1h'})).error);assert.equal(key==='doctor'?await medRead():await read(),null);assert.equal((await c.auth.getSession()).data.session.access_token,jwt);assert.ifError((await svc.auth.admin.updateUserById(f.accounts[key].id,{ban_duration:'none'})).error)}
for(const table of ['care_deliveries','care_delivery_items','care_delivery_invalidations','care_delivery_incorporations'])assert((await owner.from(table).insert({id:randomUUID()})).error)
assert((await doctor.from('consultations').update({patient_id:f.patientB}).eq('id',cid)).error)
const pid=randomUUID();assert.ifError((await svc.from('patients').insert({id:pid,doctor_id:f.accounts.doctor.id,hospital_id:f.hospitalA,full_name:'Sin destino CU07',dni:'CU07-'+randomUUID(),birth_date:'1980-02-03'})).error)
const noDest=randomUUID();assert.equal((await rpc(doctor,'voice_start',{p_operation:noDest,p_patient:pid})).status,200);let v=(await rpc(doctor,'voice_read',{p_id:noDest})).record
for(const body of [{kind:'save',document:{...emptyDocument(),summary:'Consulta ficticia sin círculo',doctorTreatment:'Texto publicable ficticio'}},{kind:'finalize',reviewed:true}]){const r=await rpc(doctor,'voice_command',{p_id:noDest,p_request:{operationId:randomUUID(),version:v.version,...body}});assert.equal(r.status,200);v=r.record}
const nd=await rpc(doctor,'care_delivery_medical_read',{p_consultation:noDest});assert.equal(nd.closed,true);assert.equal(nd.destination,false);assert.equal(nd.circleId,null);assert.equal((await rpc(doctor,'care_delivery_medical_command',{p_consultation:noDest,p_command:publish(1,v.version)})).code,'no_destination')
pass('Disabled Auth account blocks same JWT, direct writes and patient tampering denied; manual finalization works without circle, publication explains missing destination')

const selection={scheduleId:f.schedule,enabled:true,times:['08:00'],devices:[]}
assert.equal((await rpc(owner,'care_reminder_preview',{p_circle:f.circleA,p_selection:selection})).code,'source_invalidated')
assert.equal((await rpc(owner,'care_reminder_command',{p_circle:f.circleA,p_command:{action:'selection',operationId:randomUUID(),expectedVersion:0,reviewed:true,selection}})).code,'source_invalidated')
pass('Invalidated source cannot create new personal reminder selection or preview, including direct RPC')
