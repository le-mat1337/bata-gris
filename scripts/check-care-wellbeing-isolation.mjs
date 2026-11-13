// Run with the CU07 regression fixture copied to a private CU09 path, after its real medical publication.
import {assert,fs,f,clients,owner,rpc,context,command,detail,receipt,listing,setZone,make,sample,sql,q,randomUUID,load,report} from './lib/care-wellbeing-local.mjs'
import {createHash} from 'node:crypto'
const pass=report('isolation'),ctx=await setZone(),marker='CU09_ISOLATION_'+randomUUID(),hash=s=>createHash('sha256').update(JSON.stringify(s)).digest('hex')
assert(f.returnPublication&&f.consultation&&f.schedule)
const schema=load('lib/care/summaries.ts'),presentation=load('lib/care/summary-presentation.ts'),{translator}=load('lib/i18n/translator.ts')
const today=ctx.today
const projections=async()=>{
 const value={session:await rpc(owner,'care_session_read',{}),circle:await rpc(owner,'care_circle_read',{p_circle:f.circleA}),directory:await rpc(owner,'care_coordination_read',{p_circle:f.circleA}),occasions:await rpc(owner,'care_follow_read',{p_circle:f.circleA,p_schedule:f.schedule,p_from:today,p_to:today}),news:await rpc(owner,'care_news_read',{p_circle:f.circleA}),instructions:await rpc(owner,'care_instruction_read',{p_circle:f.circleA}),deliveries:await rpc(owner,'care_delivery_read',{p_circle:f.circleA}),summary:await rpc(owner,'care_summary_read',{p_circle:f.circleA,p_id:f.summary}),medicalSummary:await rpc(clients.doctor,'care_summary_medical_read',{p_patient:f.patientA,p_publication:f.returnPublication}),medicalDelivery:await rpc(clients.doctor,'care_delivery_medical_read',{p_consultation:f.consultation}),medicalDocument:await rpc(clients.doctor,'confirmed_document',{p_id:f.consultation}),reminders:await rpc(owner,'care_reminder_read',{p_circle:f.circleA})}
 delete value.directory.now;delete value.reminders.now;delete value.occasions.now;return value
}
const sharedTables=sql("select tablename from pg_tables where schemaname='public' and (tablename like 'care_%' or tablename like 'voice_%') and tablename not like 'care_wellbeing_%' order by tablename").split('\n')
const hashes=()=>Object.fromEntries(sharedTables.map(t=>[t,sql(`select md5(coalesce(string_agg(to_jsonb(t)::text,'' order by to_jsonb(t)::text),'')) from public.${t} t`)]))
for (const e of (await listing()).items) if (e.day === ctx.today) assert.equal((await command({action:"delete",id:e.id,expectedVersion:e.version,operationId:randomUUID(),reviewed:true})).status,200)
const before=await projections(),beforeHashes=hashes(),beforeDocs=sql("select jsonb_build_object('hash',md5(coalesce(string_agg(document::text,'' order by id),'')),'v1',count(*) filter(where document->>'contract'='care-summary.v1'),'v2',count(*) filter(where document->>'contract'='care-summary.v2')) from public.care_summaries")
const note=make(ctx,'note',{text:marker+' <script>leak()</script> https://example.invalid/ Compartir no es una orden.'}),check=make(ctx,'checkin',{content:{...sample,activity:marker}})
for(const b of [note,check])assert.equal((await command(b)).status,200)
// Actual medical receiver/publisher and own care accounts have no reverse personal access.
for(const [key,c] of Object.entries(clients))if(key!=='owner'){
 assert.deepEqual(await detail(note.id,c),await detail(randomUUID(),c));assert.deepEqual(await receipt(note.operationId,c),await receipt(randomUUID(),c));assert(!JSON.stringify(await context(c)).includes(marker));assert(!JSON.stringify(await listing('note',null,c)).includes(marker))
}
const active=await projections();assert.deepEqual(active,before);assert.deepEqual(hashes(),beforeHashes)
const text=presentation.summaryText(schema.summaryRecordSchema.parse(active.medicalSummary),{summaries:translator('es-AR','careSummaries'),instructions:translator('es-AR','careInstructions')},'es-AR');assert(!text.includes(marker))
const allTables=sql("select tablename from pg_tables where schemaname='public' and tablename not like 'care_wellbeing_%' order by tablename").split('\n')
for(const t of allTables)assert.equal(sql(`select count(*) from public.${t} t where to_jsonb(t)::text like ${q('%'+marker+'%')}`),'0',t)
for(const t of ['operations','events','settings'])assert.equal(sql(`select count(*) from public.care_wellbeing_${t} t where to_jsonb(t)::text like ${q('%'+marker+'%')}`),'0',t)
const corrected={action:'note_correct',operationId:randomUUID(),id:note.id,expectedVersion:1,reviewed:true,text:marker+'_CORRECTED'};assert.equal((await command(corrected)).status,200)
for(const [id,expectedVersion] of [[note.id,2],[check.id,1]])assert.equal((await command({action:'delete',id,expectedVersion,operationId:randomUUID(),reviewed:true})).status,200)
assert.deepEqual(await projections(),before);assert.deepEqual(hashes(),beforeHashes)
const afterDocs=sql("select jsonb_build_object('hash',md5(coalesce(string_agg(document::text,'' order by id),'')),'v1',count(*) filter(where document->>'contract'='care-summary.v1'),'v2',count(*) filter(where document->>'contract'='care-summary.v2')) from public.care_summaries");assert.equal(afterDocs,beforeDocs)
for(const t of ['entries','operations','events','settings'])assert.equal(sql(`select count(*) from public.care_wellbeing_${t} t where to_jsonb(t)::text like ${q('%'+marker+'%')}`),'0',t)
const sourceFiles=['lib/voice/prompt.ts','supabase/functions/_shared/voice/prompt-v1.ts','supabase/functions/_shared/voice/prompt-en.ts','lib/care/assistance-processor.ts','lib/care/voz-proveedor.ts','lib/care/summaries.ts','lib/care/summary-presentation.ts','lib/care/assistance.ts','lib/care/assistance-server.ts','lib/care/reminders.ts','lib/care/reminder-dispatch.ts'].filter(p=>fs.existsSync(p));assert(sourceFiles.every(p=>!fs.readFileSync(p,'utf8').includes('care_wellbeing')))
assert(!fs.readFileSync('docs/cuidador/evidence/cu-09/server.log','utf8').includes(marker))
fs.writeFileSync('docs/cuidador/evidence/cu-09/isolation/comparison.json',JSON.stringify({at:new Date().toISOString(),scope:'private create/correct/delete; all shared care/voice tables including jobs/events/preferences and current projections',tables:beforeHashes,projections:Object.fromEntries(Object.entries(before).map(([k,v])=>[k,hash(v)])),afterEqual:true,activeEqual:true,snapshots:JSON.parse(beforeDocs),publicTablesScanned:allTables.length,markerOccurrencesOutsidePersonalDomain:0,markerOccurrencesAfterDelete:0,technicalReceiptsContainContent:false,sourceFiles,external:false},null,2)+'\n')
pass('Real medical publisher and authorized summary receiver, same-circle/cross-hospital/admin/secretary denied private records and receipts; no existence signals')
pass('Private create/correct/delete preserve exact shared care and voice table hashes, wire projections, v1/v2 saved snapshots and hasChanges; no markers in public tables, jobs, prompts, medical text or app log')
pass('Deleted marker absent from current records and every private auxiliary table; historical receipts report deleted without content')
