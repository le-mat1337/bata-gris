import {createClient} from '@supabase/supabase-js'
import {randomBytes,createHash} from 'node:crypto'
import {assert,randomUUID,config,f,clients,owner,carer,doctor,rpc,read,command,organization,body,report,sql,q,j,locked,waitBlocked,shiftDay} from './lib/care-coordination-local.mjs'
const pass=report('edges'),svc=createClient(config.API_URL,config.SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}})
async function invite(account,accept=true){const hash=createHash('sha256').update(randomBytes(32)).digest('hex');const r=await rpc(svc,'care_admin_command',{p_actor:f.accounts.admin.id,p_token_hash:hash,p_command:{kind:'invite',input:{operationId:randomUUID(),patientId:f.patientA,hospitalId:f.hospitalA,email:account.email,name:'Homónimo CU08',role:'caregiver',relationship:'Familia',authorizedBy:'patient',authorizationReference:'Autorización ficticia local CU08'}}});assert.equal(r.status,200);if(!accept)return r;const a=await rpc(svc,'care_accept',{p_hash:hash,p_user:account.id});assert.equal(a.status,200);return a.membershipId}
const pending=await invite(f.accounts.stranger,false);assert(!(await read()).members.some(m=>m.id===pending.invitationId));assert.equal(await read(null,clients.stranger),null)
const dual=await invite(f.accounts.doctor);assert((await read(null,doctor)).members.some(m=>m.id===dual));assert.equal(await rpc(clients.secretary,'care_coordination_read',{p_circle:f.circleA,p_schedule:null,p_before:null}),null)
let o=await organization();assert.equal((await command(body(o,'propose',0,dual))).status,200);assert.equal((await command(body(o,'accept',1),doctor)).status,200)
assert.equal((await read(o.sid)).schedules[0].state.holder.member,dual)
pass('Pending invitation is not assignable; physician coordinates only through own explicit care membership; secretary remains denied')
o=await organization();assert.equal((await command(body(o,'propose',0,f.carerMembershipId))).status,200);assert.equal((await command(body(o,'accept',1),carer)).status,200)
const tokenBefore=(await carer.auth.getSession()).data.session.access_token
assert.equal((await rpc(svc,'care_admin_command',{p_actor:f.accounts.admin.id,p_command:{kind:'revoke_membership',operationId:randomUUID(),membershipId:f.carerMembershipId}})).status,200)
assert.equal(await read(o.sid,carer),null);assert.equal((await carer.auth.getSession()).data.session.access_token,tokenBefore)
assert.equal((await read(o.sid)).schedules[0].state.holder,null)
const newMid=await invite(f.accounts.carer);assert.notEqual(newMid,f.carerMembershipId);assert.equal((await read(o.sid,carer)).schedules[0].state.holder,null);assert.equal((await command(body(o,'resign',2),carer)).code,'actor_conflict')
assert.equal((await command(body(o,'propose',2,f.carerMembershipId))).code,'recipient_unavailable')
assert.equal((await command(body(o,'assume',2),carer)).status,200);assert.equal((await read(o.sid)).schedules[0].state.holder.member,newMid)
pass('Same JWT revoked; new membership does not inherit old holder or proposals, explicit new assumption uses new persistent ID')
// Replacement organization needs its own explicit coordination; original source version remains exact.
o=await organization();assert.equal((await command({...body(o,'assume'),through:shiftDay(o.day,3)})).status,200)
const nextSid=randomUUID(),future=shiftDay(o.day,1)
assert.equal((await rpc(owner,'care_follow_command',{p_circle:f.circleA,p_command:{...o.fc,operationId:randomUUID(),scheduleId:nextSid,expectedVersion:1,config:{...o.fc.config,start:future}}})).status,200)
let d=await read(o.sid);assert.equal(d.schedules[0].state.holder.until,new Date(future+'T03:00:00Z').toISOString().replace('.000Z','+00:00'))
assert.equal((await read(nextSid)).schedules[0].state.holder,null)
assert.equal((await rpc(owner,'care_instruction_command',{p_circle:f.circleA,p_command:{operationId:randomUUID(),instructionId:o.iid,expectedVersion:1,action:'suspend',reviewed:true,content:null,attachmentId:null,reason:'Suspensión ficticia informada'}})).status,200)
assert.equal((await read(o.sid)).schedules[0].state.available,false)
pass('Future replacement clips original coordination, new organization has no inherited holder; suspension invalidates even with prior future closure')
// DST: end is next local date, 25-hour fall-back day; no invented midnight UTC.
o=await organization('daily','America/New_York')
const dst='2026-11-01';assert.equal((await command({...body(o,'assume'),through:dst})).status,200)
d=await read(o.sid);assert.equal(Date.parse(d.schedules[0].state.holder.until),Date.parse('2026-11-02T00:00:00-05:00'))
const dstOcc=await rpc(owner,'care_follow_read',{p_circle:f.circleA,p_schedule:o.sid,p_from:dst,p_to:dst});assert.equal(dstOcc.occasions.length,1);assert.equal(dstOcc.occasions[0].at,null);assert.equal(dstOcc.occasions[0].coordination.length,1)
const previous=await rpc(owner,'care_follow_read',{p_circle:f.circleA,p_schedule:o.sid,p_from:shiftDay(o.day,-1),p_to:o.day});assert(previous.occasions.every(x=>x.coordination.every(p=>Date.parse(p.since)>=Date.parse(d.schedules[0].state.holder.acceptedAt))))
pass('Local day remains date-only; DST end resolves in original IANA zone; accepted periods never precede acceptance')
// Inject only expired coordination event, not product clock/authorization. RPC sees real server now.
o=await organization();const past=new Date(Date.now()-3600000).toISOString(),expired=new Date(Date.now()-1000).toISOString()
sql(`insert into public.care_coordination_events(schedule_id,version,circle_id,actor_id,membership_id,name,action,at,proposal) values(${q(o.sid)},1,${q(f.circleA)},${q(f.accounts.owner.id)},${q(f.ownerMembershipId)},'Fixture de vencimiento','propose',${q(past)},${j({id:randomUUID(),target:newMid,name:'Fixture',proposer:f.ownerMembershipId,proposedAt:past,expires:expired,until:new Date(Date.now()+3600000).toISOString(),handover:false})})`)
assert.equal((await command(body(o,'accept',1),carer)).code,'proposal_unavailable');assert.equal((await read(o.sid)).schedules[0].state.proposal,null)
pass('Expired proposal rejected by real RPC clock; event timing is an explicitly injected fixture')
// Two acceptances of the same proposal cannot duplicate a commitment, even with distinct operation IDs.
o=await organization();assert.equal((await command(body(o,'propose',0,newMid))).status,200)
await locked(async(c,pid)=>{const x=command(body(o,'accept',1),carer),y=command(body(o,'accept',1),carer);await waitBlocked(pid);await c.run('commit');const r=await Promise.all([x,y]);assert.equal(r.filter(x=>x.status===200).length,1);assert.equal(r.filter(x=>x.status===409).length,1)})
assert.equal((await read(o.sid)).history.length,2)
pass('Two tabs accepting the same proposal under real blocking persist exactly one acceptance')
// Actor revoke specifically races with acceptance, not just Auth disable.
o=await organization();assert.equal((await command(body(o,'propose',0,newMid))).status,200)
await locked(async(c,pid)=>{const x=command(body(o,'accept',1),carer);await waitBlocked(pid);assert.equal(JSON.parse(await c.run(`select public.care_admin_command(${q(f.accounts.admin.id)},${j({kind:'revoke_membership',operationId:randomUUID(),membershipId:newMid})})`)).status,200);await c.run('commit');assert.equal((await x).status,404)})
pass('Exact actor membership revoked while acceptance waits; reauthorization after lock denies unchanged session')
assert.equal(sql('select enabled from public.care_reminder_config'),'f')
