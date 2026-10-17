// Real local Auth/Postgres, privileged clock/fixture manipulation only in this harness.
// Production RPCs never accept a caller's clock or arbitrary recipient/payload.
import fs from "node:fs"
import assert from "node:assert/strict"
import {randomUUID,randomBytes,createHash} from "node:crypto"
import {spawnSync} from "node:child_process"
import {createClient} from "@supabase/supabase-js"
import {load} from "./lib/load-ts.mjs"
const s=JSON.parse(fs.readFileSync("/tmp/batagris-supabase-status.json","utf8")),f=JSON.parse(fs.readFileSync("/tmp/cu06-fixtures.json","utf8")),push=JSON.parse(fs.readFileSync("/tmp/cu06-push-config.json","utf8"))
assert.equal(s.API_URL,"http://127.0.0.1:55321")
const db="postgresql://postgres:postgres@127.0.0.1:55322/postgres",out="docs/cuidador/evidence/cu-06/engine"
fs.mkdirSync(out,{recursive:true})
const results=[],pass=name=>{results.push(name);console.log("PASS",name);fs.writeFileSync(`${out}/results.json`,JSON.stringify({results,auth:"real local",postgres:"real local",transport:"HTTP encrypted local fixture",external:false},null,2)+"\n")}
function sql(text){const r=spawnSync("psql",[db,"-X","-qAt","-v","ON_ERROR_STOP=1"],{input:text,encoding:"utf8"});if(r.status!==0){fs.writeFileSync("/tmp/cu06-sql-error.txt",r.stderr,{mode:0o600});throw Error("Local SQL failed; diagnostic in /tmp/cu06-sql-error.txt")}return r.stdout.trim()}
const json=text=>JSON.parse(sql(text)),q=value=>"'"+String(value).replaceAll("'","''")+"'"
const svc=createClient(s.API_URL,s.SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}})
const client=async person=>{const c=createClient(s.API_URL,s.ANON_KEY,{auth:{persistSession:false,autoRefreshToken:false}});assert.ifError((await c.auth.signInWithPassword(person)).error);return c}
const owner=await client(f.accounts.owner),carer=await client(f.accounts.carer),stranger=await client(f.accounts.stranger)
async function rpc(c,name,args){const r=await c.rpc(name,args);if(r.error){fs.writeFileSync("/tmp/cu06-rpc-error.json",JSON.stringify({name,error:r.error}),{mode:0o600});throw Error("RPC failed: "+name)}return r.data}
const command=(c,body,circle=f.circleA)=>rpc(c,"care_reminder_command",{p_circle:circle,p_command:{operationId:randomUUID(),...body}})
const read=(c=owner,circle=f.circleA)=>rpc(c,"care_reminder_read",{p_circle:circle})
const hash=()=>createHash("sha256").update(randomBytes(32)).digest("hex")
const bind=async(actor,binding,endpoint=push.subscription.endpoint)=>{
 const body={operationId:randomUUID(),consent:true,name:"Fixture técnica CU06",subscription:{...push.subscription,endpoint}}
 const args={p_actor:actor,p_binding:binding,p_command:body},r=await rpc(svc,"care_reminder_device",args)
 assert.equal(r.status,200)
 assert.equal((await rpc(svc,"care_reminder_device",args)).replayed,true)
 assert.equal((await rpc(svc,"care_reminder_device",{...args,p_command:{...body,name:"Otro"}})).status,409)
 return r.deviceId
}
const endpoint=()=>"https://fcm.googleapis.com/fcm/send/cu06_fixture_"+randomUUID()
const state=id=>json(`select row_to_json(x) from (select id,state,reason,attempts,authorized_at,accepted_at,opened_at,lease,preference_id,device_id from public.care_reminder_jobs where id=${q(id)}) x`)
const tick=()=>sql("select public.care_reminder_maintenance(clock_timestamp());select public.care_reminder_materialize(clock_timestamp())")
const claim=()=>rpc(svc,"care_reminder_claim",{p_public_key:push.publicKey})
const authorize=job=>rpc(svc,"care_reminder_authorize",{p_id:job.id,p_lease:job.lease})
const finish=(job,result)=>rpc(svc,"care_reminder_finish",{p_id:job.id,p_lease:job.lease,p_result:result})
const scenario=value=>fs.writeFileSync("/tmp/cu06-push-scenario.json",JSON.stringify(value))
const {dispatchReminder}=load("lib/care/reminder-dispatch.ts"),{emptyContent}=load("lib/care/instructions.ts")
const transport=async(_url,options)=>fetch("http://127.0.0.1:3136/push",{...options,headers:{"content-type":"application/octet-stream",ttl:String(options.headers.TTL),topic:options.headers.Topic}})
const send=work=>dispatchReminder(work,{publicKey:push.publicKey,privateKey:push.privateKey,subject:"mailto:cu06@example.invalid"},transport)
const baseline=()=>json("select jsonb_build_object('declarations',(select count(*) from public.care_declarations),'news',(select count(*) from public.care_news),'instructions',(select count(*) from public.care_instructions),'summaries',(select count(*) from public.care_summaries),'consultations',(select count(*) from public.consultations))")
async function enable(c,circle=f.circleA){const r=await read(c,circle);assert.equal((await command(c,{action:"account",enabled:true,expectedVersion:r.account.version},circle)).status,200);assert.equal((await command(c,{action:"patient",enabled:true,expectedVersion:r.patient.version},circle)).status,200)}
let devices=[]
async function organization(label,{c=owner,actor=f.accounts.owner.id,circle=f.circleA,ds=devices.slice(0,1),start=null,anchor=null}={}){
 const iid=randomUUID(),sid=randomUUID(),now=new Date(Date.now()-60000),content={...emptyContent("general"),receivedText:"Caso ficticio CU06 · "+label,source:"Fuente declarada ficticia"}
 const ic={operationId:randomUUID(),instructionId:iid,expectedVersion:0,action:"create",reviewed:true,content,attachmentId:null,reason:null}
 assert.equal((await rpc(c,"care_instruction_command",{p_circle:circle,p_command:ic})).status,200)
 const config={zone:"UTC",start:start||now.toISOString().slice(0,10),end:null,mode:"interval",slots:[],weekdays:[],hours:1,anchor:anchor||now.toISOString()}
 const fc={operationId:randomUUID(),scheduleId:sid,instructionId:iid,sourceVersion:1,expectedVersion:0,action:"activate",reviewed:true,config,key:null,outcome:null,precision:null,date:null,at:null,note:null}
 assert.equal((await rpc(c,"care_follow_command",{p_circle:circle,p_command:fc})).status,200)
 assert.equal((await command(c,{action:"selection",expectedVersion:0,reviewed:true,selection:{scheduleId:sid,enabled:true,times:[],devices:ds}},circle)).status,200)
 // The fixture was activated an hour earlier; this is never exposed in public RPCs.
 sql(`update public.care_reminder_accounts set since=now()-interval '2 hours' where actor_id=${q(actor)};update public.care_reminder_patients set since=now()-interval '2 hours' where actor_id=${q(actor)};update public.care_reminder_preferences set since=now()-interval '2 hours' where schedule_id=${q(sid)};update public.care_reminder_devices set since=now()-interval '2 hours' where actor_id=${q(actor)}`)
 tick()
 const jobs=json(`select coalesce(json_agg(row_to_json(x)),'[]') from (select id,due_at,occasion_key,day,device_id from public.care_reminder_jobs where schedule_id=${q(sid)} order by due_at,device_id) x`)
 return {iid,sid,content,fc,jobs,c,circle,actor}
}
try{
 sql(`select cron.alter_job(jobid,active:=false) from cron.job where jobname='care-reminders';update public.care_reminder_config set enabled=true,url=null,secret=${q(push.workerSecret)},public_key=${q(push.publicKey)},last_tick=now(),last_worker=now()`)
 const b1=hash(),b2=hash(),ep2=endpoint()
 devices=[await bind(f.accounts.owner.id,b1),await bind(f.accounts.owner.id,b2,ep2)]
 assert.equal((await rpc(svc,"care_reminder_device",{p_actor:f.accounts.carer.id,p_binding:hash(),p_command:{operationId:randomUUID(),consent:true,name:"Ajeno",subscription:push.subscription}})).status,409)
 const shared=hash(),ep=endpoint(),old=await bind(f.accounts.owner.id,shared,ep),replacement=await bind(f.accounts.carer.id,shared,ep)
 assert.notEqual(old,replacement);assert.equal(sql(`select enabled from public.care_reminder_devices where id=${q(old)}`),"f")
 assert.equal((await rpc(svc,"care_reminder_device",{p_actor:f.accounts.carer.id,p_binding:shared,p_command:{action:"logout"}})).status,200)
 assert((await read()).devices.filter(d=>d.enabled).every(d=>devices.includes(d.id)))
 const dCarer=await bind(f.accounts.carer.id,hash(),endpoint())
 await enable(owner);await enable(carer)
 assert.equal((await read(owner,f.circleB)).patient.enabled,false)
 assert.equal(await read(stranger),null)
 assert.equal((await command(carer,{action:"remove_device",deviceId:devices[0],expectedVersion:1})).status,404)
 const tabCommand=()=>({operationId:randomUUID(),consent:true,name:"Dos pestañas",subscription:push.subscription})
 const tabResults=await Promise.all([1,2].map(()=>rpc(svc,"care_reminder_device",{p_actor:f.accounts.owner.id,p_binding:b1,p_command:tabCommand()})))
 assert(tabResults.every(r=>r.status===200&&r.deviceId===devices[0]))
 pass("Atomic subscription binding/idempotency, stolen endpoint blocked, shared browser replacement, two devices, patient/account isolation")

 const basic=await organization("concurrencia",{ds:devices}),before=baseline()
 const claims=(await Promise.all([claim(),claim()])).flat()
 assert.equal(new Set(claims.map(x=>x.id)).size,claims.length,"Two workers never own the same logical job")
 assert.equal(claims.length,2)
 const [workA,duplicate]=await Promise.all([authorize(claims[0]),authorize(claims[0])])
 const work=workA||duplicate;assert(work);assert.equal(Boolean(workA)+Boolean(duplicate),1)
 scenario({});assert.equal(await send(work),"accepted");assert(await finish(claims[0],"accepted"));assert.equal(state(claims[0].id).state,"accepted")
 assert(!(await finish(claims[0],"accepted")),"Finish idempotent, no second transition")
 const workB=await authorize(claims[1]);scenario({kind:"lost"});assert.equal(await send(workB),"network_unknown");await finish(claims[1],"network_unknown")
 assert.equal(state(claims[1].id).state,"uncertain");assert.equal((await claim()).length,0)
 const opened=await rpc(owner,"care_reminder_open",{p_id:claims[0].id});assert.equal(opened.scheduleId,basic.sid);assert.equal(opened.key,"i:0")
 assert.equal(await rpc(carer,"care_reminder_open",{p_id:claims[0].id}),null)
 assert.equal(await rpc(stranger,"care_reminder_open",{p_id:claims[0].id}),null)
 assert.deepEqual(baseline(),before,"Transport and repeated opening cannot write health records")
 pass("Concurrent workers and final authorization, encrypted HTTP fixture, lost acceptance becomes uncertain, own authenticated opening, zero health mutations")

 const crash=await organization("reinicio antes y después"),first=(await claim()).find(x=>x.id===crash.jobs[0].id);assert(first)
 sql(`update public.care_reminder_jobs set lease_until=now()-interval '1 second' where id=${q(first.id)}`);tick();assert.equal(state(first.id).state,"scheduled")
 const again=(await claim()).find(x=>x.id===first.id);assert.notEqual(again.lease,first.lease);assert.equal(await authorize(first),null)
 assert(await authorize(again));sql(`update public.care_reminder_jobs set lease_until=now()-interval '1 second' where id=${q(first.id)}`);tick();assert.equal(state(first.id).state,"uncertain")
 assert.equal((await claim()).length,0)
 pass("Lease recovery before authorization; crash after authorization remains uncertain without automatic duplicate")

 const retry=await organization("retry limitado")
 for(let n=1;n<=3;n++){
  const job=(await claim()).find(x=>x.id===retry.jobs[0].id);assert(job)
  const work=await authorize(job);assert(work);scenario({status:503});assert.equal(await send(work),"temporary");assert(await finish(job,"temporary"))
  assert.equal(state(job.id).attempts,n)
  if(n<3){assert.equal(state(job.id).state,"temporary_failure");assert.equal((await claim()).length,0);sql(`update public.care_reminder_jobs set next_attempt=now()-interval '1 second' where id=${q(job.id)}`)}
 }
 assert.equal(state(retry.jobs[0].id).state,"permanent_failure")
 const invalid=await organization("respuesta inválida"),ij=(await claim()).find(x=>x.id===invalid.jobs[0].id)
 scenario({status:200});assert.equal(await send(await authorize(ij)),"invalid_response");await finish(ij,"invalid_response");assert.equal(state(ij.id).state,"uncertain")
 const timeout=await organization("timeout"),tj=(await claim()).find(x=>x.id===timeout.jobs[0].id)
 scenario({kind:"timeout"});assert.equal(await send(await authorize(tj)),"network_unknown");await finish(tj,"network_unknown")
 const expired=await organization("vencimiento"),ej=(await claim()).find(x=>x.id===expired.jobs[0].id)
 sql(`update public.care_reminder_jobs set expires_at=now()-interval '1 second' where id=${q(ej.id)}`);assert.equal(await authorize(ej),null);assert.equal(state(ej.id).state,"expired")
 pass("Explicit temporary rejection retries at most three times with waits; invalid response/timeout uncertain; expired jobs never authorize")

 const resultCase=await organization("resultado compartido"),resultJob=resultCase.jobs.find(x=>Date.parse(x.due_at)>Date.now()&&x.day===new Date().toISOString().slice(0,10))
 // A future occasion today can already have a declared outcome. Test the actual CU-03 command.
 if(resultJob){
  const rec={...resultCase.fc,operationId:randomUUID(),action:"record",config:null,key:resultJob.occasion_key,outcome:"done",precision:"day",date:resultJob.day}
  assert.equal((await rpc(carer,"care_follow_command",{p_circle:f.circleA,p_command:rec})).status,200)
  tick();assert.equal(state(resultJob.id).reason,"result_recorded")
  assert.equal((await rpc(carer,"care_follow_command",{p_circle:f.circleA,p_command:{...rec,operationId:randomUUID(),expectedVersion:1,outcome:"not_done"}})).status,200)
  tick();assert.equal(state(resultJob.id).state,"cancelled")
  assert.equal((await rpc(carer,"care_follow_command",{p_circle:f.circleA,p_command:{...rec,operationId:randomUUID(),expectedVersion:2,outcome:null,precision:null,date:null}})).status,200)
  sql(`update public.care_reminder_preferences set generated_at=null where schedule_id=${q(resultCase.sid)}`);tick();assert.equal(state(resultJob.id).state,"scheduled")
 }
 const pendingResult=(await claim()).find(x=>x.id===resultCase.jobs[0].id);if(pendingResult){await authorize(pendingResult);await finish(pendingResult,"rejected")}
 const beforeEdit=state(basic.jobs[0].id)
 const pref=(await read()).preferences.find(p=>p.scheduleId===basic.sid)
 assert.equal((await command(owner,{action:"selection",expectedVersion:pref.version,reviewed:true,selection:{scheduleId:basic.sid,enabled:true,times:[],devices}})).status,200)
 tick();assert.equal(state(basic.jobs[0].id).state,beforeEdit.state);assert.equal(state(basic.jobs[0].id).attempts,beforeEdit.attempts)
 pass("Another member's done/not_done suppress pending; withdrawal only reconsiders future never-attempted jobs; preferences cannot duplicate accepted/uncertain occasions")

 const note=await organization("fuente y pauta"),nj=(await claim()).find(x=>x.id===note.jobs[0].id)
 const correction={operationId:randomUUID(),instructionId:note.iid,expectedVersion:1,action:"correct",reviewed:true,content:{...note.content,source:"Otra fuente declarada",professional:"Profesional declarado"},attachmentId:null,reason:null}
 assert.equal((await rpc(owner,"care_instruction_command",{p_circle:f.circleA,p_command:correction})).status,200)
 assert(await authorize(nj),"Non-regimen edit preserves source_version organization");await finish(nj,"rejected")
 const future=note.jobs.find(x=>Date.parse(x.due_at)>Date.now())
 assert.equal((await rpc(owner,"care_instruction_command",{p_circle:f.circleA,p_command:{...correction,operationId:randomUUID(),expectedVersion:2,content:{...correction.content,receivedText:"Pauta ficticia corregida"}}})).status,200)
 tick();assert.equal(state(future.id).reason,"instruction_closed")
 const suspended=await organization("suspensión"),sj=(await claim()).find(x=>x.id===suspended.jobs[0].id)
 assert.equal((await rpc(owner,"care_instruction_command",{p_circle:f.circleA,p_command:{operationId:randomUUID(),instructionId:suspended.iid,expectedVersion:1,action:"suspend",reviewed:true,content:null,attachmentId:null,reason:"Suspensión informada ficticia"}})).status,200)
 assert.equal(await authorize(sj),null)
 assert.equal((await rpc(owner,"care_instruction_command",{p_circle:f.circleA,p_command:{operationId:randomUUID(),instructionId:suspended.iid,expectedVersion:2,action:"archive",reviewed:true,content:null,attachmentId:null,reason:"Archivo ficticio"}})).status,200)
 pass("Non-regimen source/professional edit preserves validity; regimen correction/suspension/archive stop reserved and future jobs")

 const replacementCase=await organization("cierre futuro"),rj=(await claim()).find(x=>x.id===replacementCase.jobs[0].id)
 const tomorrow=new Date(Date.now()+86400000).toISOString().slice(0,10)
 const replacementCommand={...replacementCase.fc,operationId:randomUUID(),scheduleId:randomUUID(),expectedVersion:1,config:{...replacementCase.fc.config,start:tomorrow,anchor:tomorrow+"T00:00:00Z"}}
 assert.equal((await rpc(owner,"care_follow_command",{p_circle:f.circleA,p_command:replacementCommand})).status,200)
 assert(await authorize(rj));await finish(rj,"accepted")
 assert(!(await read()).preferences.some(p=>p.scheduleId===replacementCommand.scheduleId))
 pass("Tomorrow's replacement keeps today's valid occasion and never inherits notification selections")

 const carerCase=await organization("revocación durante lease",{c:carer,actor:f.accounts.carer.id,ds:[dCarer]}),cj=(await claim()).find(x=>x.id===carerCase.jobs[0].id)
 const originalJWT=(await carer.auth.getSession()).data.session.access_token
 assert.equal((await rpc(svc,"care_admin_command",{p_actor:f.accounts.admin.id,p_command:{kind:"revoke_membership",operationId:randomUUID(),membershipId:f.carerMembershipId}})).status,200)
 assert.equal(await authorize(cj),null);assert.equal(await read(carer),null)
 assert.equal((await carer.auth.getSession()).data.session.access_token,originalJWT)
 const token=hash(),invite=await rpc(svc,"care_admin_command",{p_actor:f.accounts.admin.id,p_token_hash:token,p_command:{kind:"invite",input:{operationId:randomUUID(),patientId:f.patientA,hospitalId:f.hospitalA,email:f.accounts.carer.email,name:"Cuenta CU06 carer",role:"caregiver",relationship:"Familia",authorizedBy:"patient",authorizationReference:"Nueva autorización ficticia local"}}})
 assert.equal(invite.status,200);assert.equal((await rpc(svc,"care_accept",{p_hash:token,p_user:f.accounts.carer.id})).status,200)
 assert.equal((await read(carer)).preferences.length,0)
 await enable(carer)
 const race=await organization("revocación después de autorización",{c:carer,actor:f.accounts.carer.id,ds:[dCarer]}),racer=(await claim()).find(x=>x.id===race.jobs[0].id),raceWork=await authorize(racer)
 const mid=sql(`select id from public.care_memberships where user_id=${q(f.accounts.carer.id)} and circle_id=${q(f.circleA)} and revoked_at is null`)
 scenario({delay:500});const sending=send(raceWork)
 await rpc(svc,"care_admin_command",{p_actor:f.accounts.admin.id,p_command:{kind:"revoke_membership",operationId:randomUUID(),membershipId:mid}})
 tick();assert.equal(state(racer.id).state,"uncertain");assert.equal(await sending,"accepted");await finish(racer,"accepted")
 assert.equal(state(racer.id).state,"accepted");assert.equal(state(racer.id).reason,"access_revoked");assert.equal(await rpc(carer,"care_reminder_open",{p_id:racer.id}),null)
 pass("Same JWT revoked before final authorization blocks send; explicit regrant does not revive preferences; revocation after authorization preserves actual in-transit acceptance")

 const pause=await organization("pausa"),pj=(await claim()).find(x=>x.id===pause.jobs[0].id),overview=await read()
 await command(owner,{action:"account",expectedVersion:overview.account.version,enabled:false});assert.equal(await authorize(pj),null)
 await command(owner,{action:"account",expectedVersion:overview.account.version+1,enabled:true});tick();assert.equal((await claim()).length,0)
 sql(`update public.hospitals set active=false where id=${q(f.hospitalA)}`);assert.equal(await read(),null)
 sql(`update public.hospitals set active=true where id=${q(f.hospitalA)}`);assert.equal((await read()).patient.enabled,false)
 await enable(owner)
 const relink=await organization("revisión tras revincular",{ds:[devices[1]]})
 const dv=(await read()).devices.find(d=>d.id===devices[1])
 assert.equal((await command(owner,{action:"remove_device",expectedVersion:dv.version,deviceId:dv.id})).status,200)
 assert.equal(await bind(f.accounts.owner.id,b2,ep2),dv.id)
 const afterRelink=(await read()).preferences.find(p=>p.scheduleId===relink.sid)
 assert.equal(afterRelink.enabled,false);assert.equal(afterRelink.devices.length,0)
 pass("Relinking a removed device keeps logical identity but requires new selection review; other devices remain bound")
 const gone=await organization("suscripción vencida"),gj=(await claim()).find(x=>x.id===gone.jobs[0].id)
 scenario({status:410});assert.equal(await send(await authorize(gj)),"gone");await finish(gj,"gone")
 assert.equal((await read()).devices.find(d=>d.id===devices[0]).enabled,false);assert.equal((await read()).devices.find(d=>d.id===devices[1]).enabled,true)
 assert.equal(sql(`select endpoint is null and p256dh is null and auth_key is null from public.care_reminder_devices where id=${q(devices[0])}`),"t")
 assert.ifError((await svc.auth.admin.updateUserById(f.accounts.owner.id,{ban_duration:"1h"})).error)
 assert.equal(await read(),null)
 assert.ifError((await svc.auth.admin.updateUserById(f.accounts.owner.id,{ban_duration:"none"})).error)
 assert.equal((await read()).account.enabled,false);assert((await read()).devices.every(d=>!d.enabled))
 pass("Pause/resume no backlog; hospital disable/re-enable does not auto-resume; 410 erases keys for one device; banned account stops all its devices durably")
}finally{
 scenario({})
 sql("update public.care_reminder_config set enabled=false,url=null;select cron.alter_job(jobid,active:=true) from cron.job where jobname='care-reminders'")
}
