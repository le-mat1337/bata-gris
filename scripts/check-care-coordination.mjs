import {assert,randomUUID,load,f,clients,owner,carer,rpc,read,command,organization,body,report,sql,q,save,shiftDay} from './lib/care-coordination-local.mjs'
const pass=report('engine'),{coordinationReadSchema,coordinationCommandSchema}=load('lib/care/coordination.ts')
const initial=coordinationReadSchema.parse(await read());assert.equal(initial.members.filter(m=>m.enabled).length,2);assert.equal(initial.members.find(m=>m.self).id,f.ownerMembershipId)
for(const m of initial.members)assert.deepEqual(Object.keys(m).sort(),['enabled','id','name','role','self'])
for(const k of ['doctor','otherDoctor','doctorB','secretary','admin','stranger'])assert.equal(await read(null,clients[k]),null)
for(const t of ['care_coordination_events','care_coordination_operations','care_coordination_access_losses']){assert((await owner.from(t).select('*')).error);assert((await owner.from(t).insert({})).error)}
assert((await owner.rpc('care_coordination_member',{p_circle:f.circleA,p_member:f.ownerMembershipId})).error)
pass('Minimal real-membership projection; no admin/medical/secretary access; RLS and private helpers')
const o=await organization();f.demo=o;save()
let b=body(o,'propose',0,f.carerMembershipId);assert.equal((await command(b)).status,200)
assert.equal((await command(b)).replayed,true);assert.equal((await command({...b,target:f.ownerMembershipId})).code,'operation_conflict')
let d=coordinationReadSchema.parse(await read(o.sid));assert.equal(d.schedules[0].state.holder,null);assert.equal(d.schedules[0].state.proposal.target,f.carerMembershipId)
assert.equal((await command(body(o,'accept',1))).code,'actor_conflict')
assert.equal((await command(body(o,'accept',1),carer)).status,200)
d=await read(o.sid);assert.equal(d.schedules[0].state.holder.member,f.carerMembershipId)
const accepted=d.schedules[0].state.holder.acceptedAt
const occasions=()=>rpc(owner,'care_follow_read',{p_circle:f.circleA,p_schedule:o.sid,p_from:o.day,p_to:o.day})
const occ=(await occasions()).occasions[0]
const record={...o.fc,action:'record',operationId:randomUUID(),config:null,key:occ.key,outcome:'done',precision:'day',date:o.day}
assert.equal((await rpc(owner,'care_follow_command',{p_circle:f.circleA,p_command:record})).status,200)
let results=await occasions();assert.equal(results.occasions.length,1);assert.equal(results.occasions[0].history.length,1);assert.equal(results.occasions[0].history[0].actor,f.accounts.owner.id)
assert.equal((await read(o.sid)).schedules[0].state.holder.member,f.carerMembershipId)
const before=sql(`select row_to_json(d)::text from public.care_declarations d where schedule_id=${q(o.sid)}`)
assert.equal((await command(body(o,'handover',2,f.ownerMembershipId),carer)).status,200)
assert.equal((await read(o.sid)).schedules[0].state.holder.member,f.carerMembershipId)
const accept=body(o,'accept',3);assert.equal((await command(accept)).status,200);assert.equal((await command(accept)).replayed,true)
d=await read(o.sid);assert.equal(d.schedules[0].state.holder.member,f.ownerMembershipId);assert(d.schedules[0].state.holder.acceptedAt>=accepted);assert.equal(d.history.length,4)
assert.equal(sql(`select row_to_json(d)::text from public.care_declarations d where schedule_id=${q(o.sid)}`),before)
const receipt=await rpc(owner,'care_coordination_receipt',{p_circle:f.circleA,p_operation:accept.operationId});assert.equal(receipt.version,4)
pass('A proposes/B accepts/A declares/B requests handover/A accepts; single occasion/result, true author and immutable history; lost-response receipt')
// Snapshot before/after coordination stays exact; no new coordination data leaks to medical summaries.
const previewId=randomUUID(),summaryId=randomUUID(),summary=c=>rpc(owner,'care_summary_command',{p_circle:f.circleA,p_command:{operationId:randomUUID(),...c}})
assert.equal((await summary({action:'preview',id:previewId,period:{preset:'seven',from:null,to:null,zone:'America/Argentina/Tucuman',olderQuestions:false}})).status,200)
assert.equal((await summary({action:'save',id:summaryId,previewId,selected:[],previousId:null,reviewed:true})).status,200)
const saved=await rpc(owner,'care_summary_read',{p_circle:f.circleA,p_id:summaryId});assert.equal(saved.document.contract,'care-summary.v2')
assert.equal((await command(body(o,'resign',4))).status,200);assert.equal((await read(o.sid)).schedules[0].state.holder,null)
const reread=await rpc(owner,'care_summary_read',{p_circle:f.circleA,p_id:summaryId});assert.deepEqual(reread.document,saved.document);assert.equal(reread.hasChanges,saved.hasChanges)
f.summaryId=summaryId;save()
pass('Renunciation explicitly leaves no holder; summary snapshot and relevant-source change detection unaffected')
let v=5
for(const action of ['reject','cancel']){assert.equal((await command(body(o,'propose',v,f.carerMembershipId))).status,200);v++;assert.equal((await command(body(o,action,v),action==='reject'?carer:owner)).status,200);v++}
assert.equal((await command(body(o,'assume',v))).status,200);v++
assert.equal((await command(body(o,'resign',v),carer)).code,'actor_conflict')
assert.equal((await command(body(o,'handover',v,f.carerMembershipId))).status,200);v++
assert.equal((await command(body(o,'reject',v),carer)).status,200);v++
assert.equal((await read(o.sid)).schedules[0].state.holder.member,f.ownerMembershipId)
pass('Self-assumption by patient, rejection/cancellation and handover rejection preserve the previous holder')
for(const extra of [{actor:f.accounts.carer.id},{acceptedAt:new Date().toISOString()},{key:occ.key}]){const bad={...body(o,'resign',v),...extra};assert(!coordinationCommandSchema.safeParse(bad).success);assert.equal((await command(bad)).status,400)}
assert.equal((await command({...body(o,'resign',v),sourceVersion:99})).code,'source_conflict')
assert.equal((await command({...body(o,'resign',v),instructionId:randomUUID()})).code,'source_conflict')
assert.equal((await rpc(carer,'care_coordination_command',{p_circle:f.circleB,p_command:body(o,'resign',v)})).status,404)
assert.equal((await command({...body(o,'resign',v),expectedVersion:v-1})).code,'version_conflict')
assert.equal((await command(body(o,'resign',v))).status,200);v++
assert.equal((await command(body(o,'propose',v,randomUUID()))).code,'recipient_unavailable')
assert.equal((await command({...body(o,'assume',v),through:shiftDay(o.day,31)})).code,'invalid_scope')
pass('Strict actor/source/scope/version checks; cross-circle, nonexistent recipient and overlong scope rejected')
const counts=()=>sql(`select jsonb_build_object('preferences',(select count(*) from public.care_reminder_preferences where circle_id=${q(f.circleA)}),'jobs',(select count(*) from public.care_reminder_jobs where circle_id=${q(f.circleA)}),'news',(select count(*) from public.care_news where circle_id=${q(f.circleA)}))`)
const initialCounts=counts()
const conditional=await organization('conditional');assert.equal((await command(body(conditional,'assume'))).status,200)
assert.equal((await rpc(owner,'care_follow_read',{p_circle:f.circleA,p_schedule:conditional.sid,p_from:conditional.day,p_to:conditional.day})).occasions.length,0)
const interval=await organization('interval','America/New_York');assert.equal((await command(body(interval,'assume'))).status,200)
assert.equal(counts(),initialCounts)
pass('Conditional coordination creates no obligations; interval shares CU03 motor; no notification/preferences/news side effects')
// Note-only correction does not close or compare against latest instruction version.
const note={...o.content,professional:'Profesional declarado corregido'}
assert.equal((await rpc(owner,'care_instruction_command',{p_circle:f.circleA,p_command:{operationId:randomUUID(),instructionId:o.iid,expectedVersion:1,action:'correct',reviewed:true,content:note,attachmentId:null,reason:null}})).status,200)
assert.equal((await command(body(o,'assume',v))).status,200);v++
assert.equal((await read(o.sid)).schedules[0].state.available,true)
// Historical result corrections/withdrawals remain shared under their original rules.
for(const outcome of ['not_done',null]){const version=(await occasions()).occasions[0].version;assert.equal((await rpc(carer,'care_follow_command',{p_circle:f.circleA,p_command:{...record,operationId:randomUUID(),expectedVersion:version,outcome,precision:outcome?'day':null,date:outcome?o.day:null}})).status,200)}
results=await occasions();assert.equal(results.occasions.length,1);assert.equal(results.occasions[0].history.length,3);assert.equal(results.occasions[0].history[0].outcome,null)
pass('Non-pauta source metadata revision preserves organization responsibility; shared result corrections and withdrawal keep authors/history')
// Private helper clock tests: future expiry changes effective state without changing immutable history.
const expiry=JSON.parse(sql(`select public.care_coordination_state(s,clock_timestamp()+interval '40 days') from public.care_schedules s where id=${q(o.sid)}`));assert.equal(expiry.holder,null)
const pp=await organization();assert.equal((await command(body(pp,'propose',0,f.carerMembershipId))).status,200)
const expired=JSON.parse(sql(`select public.care_coordination_state(s,clock_timestamp()+interval '49 hours') from public.care_schedules s where id=${q(pp.sid)}`));assert.equal(expired.proposal,null)
pass('Server-derived scope and proposal expiry do not rewrite history (private clock helper; no public time override)')
f.demoVersion=v;save()
