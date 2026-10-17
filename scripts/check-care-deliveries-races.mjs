// Real local PostgreSQL locks + Auth RPCs. No worker or network push sends.
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {spawn,spawnSync} from 'node:child_process'
import {randomUUID,createHash,randomBytes,createECDH} from 'node:crypto'
import {createClient} from '@supabase/supabase-js'
import webpush from 'web-push'
import {load} from './lib/load-ts.mjs'
const s=JSON.parse(fs.readFileSync('/tmp/batagris-supabase-status.json','utf8')),f=JSON.parse(fs.readFileSync(process.env.CU07_FIXTURE || '/tmp/cu07-fixtures.json','utf8'))
assert.equal(s.API_URL,'http://127.0.0.1:55321')
const db='postgresql://postgres:postgres@127.0.0.1:55322/postgres',q=x=>"'"+String(x).replaceAll("'","''")+"'",j=x=>q(JSON.stringify(x))+'::jsonb'
const out=process.env.CARE_EVIDENCE_OUT||'docs/cuidador/evidence/cu-07/races';fs.mkdirSync(out,{recursive:true});const results=[]
const pass=name=>{results.push(name);console.log('PASS',name);fs.writeFileSync(`${out}/results.json`,JSON.stringify({results,locks:'real PostgreSQL',auth:'real local',push:'DB authorization only; synthetic subscription, no sends',external:false},null,2)+'\n')}
function sql(text){const r=spawnSync('psql',[db,'-XqAt','-v','ON_ERROR_STOP=1'],{input:text,encoding:'utf8'});assert.equal(r.status,0,r.stderr);return r.stdout.trim()}
async function connection(){const child=spawn('psql',[db,'-XqAt','-v','ON_ERROR_STOP=1'],{stdio:['pipe','pipe','pipe']});let buffer='',pending=null,errors='';child.stdout.on('data',b=>{buffer+=b; if(pending&&buffer.includes(pending.marker)){const p=pending;pending=null;const text=buffer.slice(0,buffer.indexOf(p.marker)).trim();buffer=buffer.slice(buffer.indexOf(p.marker)+p.marker.length).trimStart();clearTimeout(p.timeout);p.resolve(text)}});child.stderr.on('data',b=>errors+=b);child.on('exit',()=>pending?.reject(Error(errors||'psql exited')))
 return {async run(query){assert(!pending);return new Promise((resolve,reject)=>{const marker='DONE_'+randomUUID();pending={marker,resolve,reject,timeout:setTimeout(()=>reject(Error('lock timeout')),15000)};child.stdin.write(query+`;\nselect ${q(marker)};\n`)})},async close(){if(!child.killed){child.stdin.write('rollback;\n\\q\n');child.stdin.end()}}}
}
const owner=createClient(s.API_URL,s.ANON_KEY,{auth:{persistSession:false,autoRefreshToken:false}}),doctor=createClient(s.API_URL,s.ANON_KEY,{auth:{persistSession:false,autoRefreshToken:false}})
assert.ifError((await owner.auth.signInWithPassword(f.accounts.owner)).error);assert.ifError((await doctor.auth.signInWithPassword(f.accounts.doctor)).error)
async function rpc(client,name,args){const r=await client.rpc(name,args);assert.ifError(r.error);return r.data}
const {emptyDocument}=load('lib/voice/contracts.ts')
const care=body=>rpc(owner,'care_delivery_command',{p_circle:f.circleA,p_command:body}),med=(cid,body)=>rpc(doctor,'care_delivery_medical_command',{p_consultation:cid,p_command:body})
const inc=item=>({action:'incorporate',operationId:randomUUID(),items:[item],reviewed:true}),withdraw=pub=>({action:'withdraw',operationId:randomUUID(),publicationId:pub,reason:'Prueba local de carrera',reviewed:true})
async function consultation(publish=true){const cid=randomUUID();assert.equal((await rpc(doctor,'voice_start',{p_operation:cid,p_patient:f.patientA})).status,200);let v=(await rpc(doctor,'voice_read',{p_id:cid})).record;for(const body of [{kind:'save',document:{...emptyDocument(),summary:'Consulta ficticia de carreras',doctorTreatment:'Texto ficticio de carrera. Conservar condiciones.'}},{kind:'finalize',reviewed:true}]){const r=await rpc(doctor,'voice_command',{p_id:cid,p_request:{...body,operationId:randomUUID(),version:v.version}});assert.equal(r.status,200);v=r.record}const pub={action:'publish',operationId:randomUUID(),revision:1,sessionVersion:v.version,reviewed:true,selection:[{field:'doctorTreatment',replacesItemId:null}]};if(!publish)return {cid,v,pub};const receipt=await med(cid,pub);assert.equal(receipt.status,200);const item=JSON.parse(sql(`select to_jsonb(i) from public.care_delivery_items i where publication_id=${q(receipt.publicationId)}`));return {cid,v,pub,pid:receipt.publicationId,item:item.id}}
const claims=id=>`select set_config('request.jwt.claims',${q(JSON.stringify({sub:id,role:'authenticated'}))},true)`
async function waitBlocked(pid){for(let n=0;n<80;n++){if(Number(sql(`select count(*) from pg_stat_activity where ${pid}=any(pg_blocking_pids(pid))`)))return;await new Promise(r=>setTimeout(r,40))}throw Error('Expected real blocked transaction')}
async function locked(kind,cid,body){const c=await connection();try{await c.run('begin');const pid=Number(await c.run('select pg_backend_pid()'));await c.run(kind==='session'?`select 1 from public.voice_sessions where consultation_id=${q(cid)} for update`:`select 1 from public.care_circles where id=${q(f.circleA)} for update`);await body(c,pid)}finally{await c.close()}}
let a=await consultation(false)
await locked('session',a.cid,async(c,pid)=>{const pending=med(a.cid,a.pub);await waitBlocked(pid);await c.run(claims(f.accounts.doctor.id));let v=a.v;for(const cmd of [{kind:'amend'},{kind:'finalize',reviewed:true}]){const r=JSON.parse(await c.run(`select public.voice_command(${q(a.cid)},${j({...cmd,operationId:randomUUID(),version:v.version})})`));assert.equal(r.status,200);v=r.record}await c.run('commit');assert.equal((await pending).code,'source_changed')});pass('Publication waits on voice session; newer confirmation wins and stale selection conflicts')
a=await consultation()
await locked('circle',a.cid,async(c,pid)=>{const pending=care(inc(a.item));await waitBlocked(pid);await c.run(claims(f.accounts.doctor.id));assert.equal(JSON.parse(await c.run(`select public.care_delivery_medical_command(${q(a.cid)},${j(withdraw(a.pid))})`)).status,200);await c.run('commit');assert.equal((await pending).code,'source_invalidated')});pass('Incorporation blocked behind committed withdrawal creates no indication')
a=await consultation();const incorporated=await care(inc(a.item));const iid=incorporated.instructionIds[0],today=new Date().toISOString().slice(0,10)
const follow={action:'activate',operationId:randomUUID(),scheduleId:randomUUID(),instructionId:iid,sourceVersion:1,expectedVersion:0,reviewed:true,config:{zone:'UTC',start:today,end:null,mode:'daily',slots:[{label:'Momento familiar',time:null}],weekdays:[],hours:null,anchor:null},key:null,outcome:null,precision:null,date:null,at:null,note:null}
await locked('circle',a.cid,async(c,pid)=>{const pending=rpc(owner,'care_follow_command',{p_circle:f.circleA,p_command:follow});await waitBlocked(pid);await c.run(claims(f.accounts.doctor.id));await c.run(`select public.care_delivery_medical_command(${q(a.cid)},${j(withdraw(a.pid))})`);await c.run('commit');assert.equal((await pending).code,'source_invalidated')});pass('Organization waits on circle; invalidated source cannot activate CU03 schedule')
// Isolated transaction: config enabled only inside this session, invisible to cron/workers.
// A fixture subscription is never contacted. The actual authorization RPC is exercised.
a=await consultation();const i2=(await care(inc(a.item))).instructionIds[0],sid=randomUUID();const config={zone:'UTC',start:today,end:null,mode:'interval',slots:[],weekdays:[],hours:1,anchor:new Date(Date.now()-60000).toISOString()};assert.equal((await rpc(owner,'care_follow_command',{p_circle:f.circleA,p_command:{...follow,operationId:randomUUID(),scheduleId:sid,instructionId:i2,config}})).status,200)
const c=await connection();try{await c.run('begin');const pid=Number(await c.run('select pg_backend_pid()'));await c.run(`select 1 from public.care_circles where id=${q(f.circleA)} for update`);const keys=webpush.generateVAPIDKeys(),receiver=createECDH('prime256v1');receiver.generateKeys();const mid=sql(`select id from public.care_memberships where circle_id=${q(f.circleA)} and user_id=${q(f.accounts.owner.id)} and revoked_at is null`),did=randomUUID(),pref=randomUUID(),jid=randomUUID(),lease=randomUUID(),hash=createHash('sha256').update(randomBytes(32)).digest('hex');
const setup=`update public.care_reminder_config set enabled=true,public_key=${q(keys.publicKey)};
insert into public.care_reminder_accounts(actor_id,enabled,since) values(${q(f.accounts.owner.id)},true,now()-interval '1 day') on conflict(actor_id) do update set enabled=true,since=excluded.since;
insert into public.care_reminder_patients(actor_id,circle_id,membership_id,enabled,since) values(${q(f.accounts.owner.id)},${q(f.circleA)},${q(mid)},true,now()-interval '1 day') on conflict(actor_id,circle_id) do update set enabled=true,since=excluded.since;
insert into public.care_reminder_devices(id,actor_id,binding_hash,endpoint_hash,endpoint,p256dh,auth_key,public_key,name,enabled,since) values(${q(did)},${q(f.accounts.owner.id)},${q(hash)},${q(hash)},'https://fcm.googleapis.com/fcm/send/cu07-never-send',${q(receiver.getPublicKey().toString('base64url'))},${q(randomBytes(16).toString('base64url'))},${q(keys.publicKey)},'CU07 synthetic',true,now()-interval '1 day');
insert into public.care_reminder_preferences(id,actor_id,circle_id,membership_id,schedule_id,version,enabled,times,devices,since) values(${q(pref)},${q(f.accounts.owner.id)},${q(f.circleA)},${q(mid)},${q(sid)},1,true,'[]',array[${q(did)}::uuid],now()-interval '1 day');
insert into public.care_reminder_jobs(id,preference_id,preference_version,actor_id,circle_id,membership_id,instruction_id,source_version,schedule_id,occasion_key,day,device_id,due_at,expires_at,state,next_attempt,lease,lease_until) values(${q(jid)},${q(pref)},1,${q(f.accounts.owner.id)},${q(f.circleA)},${q(mid)},${q(i2)},1,${q(sid)},'i:0',${q(today)},${q(did)},${q(config.anchor)},now()+interval '10 minutes','processing',now(),${q(lease)},now()+interval '1 minute');`;await c.run(setup)
// Before invalidation an already reserved notification is eligible.
assert.equal(await c.run(`select public.care_reminder_reason(j,clock_timestamp()) is null from public.care_reminder_jobs j where id=${q(jid)}`),'t')
const blocked=med(a.cid,withdraw(a.pid));await waitBlocked(pid)
assert(JSON.parse(await c.run(`select public.care_reminder_authorize(${q(jid)},${q(lease)})`)))
// Release all test configuration via rollback; source withdrawal commits after authorization
// would be in-flight. No sender exists in this test.
await c.run('rollback');assert.equal((await blocked).status,200)
// Check reserved jobs against invalidated source, with config visible only in transaction.
await c.run('begin');await c.run(setup)
assert.equal(await c.run(`select public.care_reminder_authorize(${q(jid)},${q(lease)}) is null`),'t')
assert.equal(await c.run(`select reason from public.care_reminder_jobs where id=${q(jid)}`),'source_invalidated')
await c.run('rollback')
}finally{await c.close()}
assert.equal(sql('select enabled from public.care_reminder_config'),'f');pass('Final CU06 authorization serializes with withdrawal; source_invalidated stops reserved eligibility; no transport or visible dispatch enablement')
a=await consultation()
await locked('circle',a.cid,async(c,pid)=>{const pending=care(inc(a.item));await waitBlocked(pid);const mid=sql(`select id from public.care_memberships where circle_id=${q(f.circleA)} and user_id=${q(f.accounts.owner.id)} and revoked_at is null`);const r=JSON.parse(await c.run(`select public.care_admin_command(${q(f.accounts.admin.id)},${j({kind:'revoke_membership',operationId:randomUUID(),membershipId:mid})})`));assert.equal(r.status,200);await c.run('commit');assert.equal((await pending).status,404)});pass('Revocation wins while incorporation waits; unchanged JWT cannot commit after circle lock')
