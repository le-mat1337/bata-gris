// No browser/page is opened. Actual pg_cron -> pg_net -> built Next worker -> encrypted HTTP fixture.
import fs from "node:fs"
import assert from "node:assert/strict"
import {randomUUID,randomBytes,createHash} from "node:crypto"
import {spawnSync} from "node:child_process"
import {createClient} from "@supabase/supabase-js"
import {load} from "./lib/load-ts.mjs"
const s=JSON.parse(fs.readFileSync("/tmp/batagris-supabase-status.json","utf8")),f=JSON.parse(fs.readFileSync("/tmp/cu06-fixtures.json","utf8")),p=JSON.parse(fs.readFileSync("/tmp/cu06-push-config.json","utf8"))
assert.equal(s.API_URL,"http://127.0.0.1:55321")
const sql=input=>{const r=spawnSync("psql",["postgresql://postgres:postgres@127.0.0.1:55322/postgres","-X","-qAt","-v","ON_ERROR_STOP=1"],{input,encoding:"utf8"});assert.equal(r.status,0,r.stderr);return r.stdout.trim()}
const rpc=async(c,name,args)=>{const r=await c.rpc(name,args);assert.ifError(r.error);return r.data}
const svc=createClient(s.API_URL,s.SERVICE_ROLE_KEY,{auth:{persistSession:false}}),c=createClient(s.API_URL,s.ANON_KEY,{auth:{persistSession:false}})
assert.ifError((await c.auth.signInWithPassword({email:f.accounts.owner.email,password:f.accounts.owner.password})).error)
assert.equal(sql("select active from cron.job where jobname='care-reminders'"),"t")
const d=await rpc(svc,"care_reminder_device",{p_actor:f.accounts.owner.id,p_binding:createHash("sha256").update(randomBytes(32)).digest("hex"),p_command:{operationId:randomUUID(),consent:true,name:"Prueba cron sin pantalla",subscription:{...p.subscription,endpoint:p.subscription.endpoint+"_cron_"+randomUUID()}}});assert.equal(d.status,200)
const overview=await rpc(c,"care_reminder_read",{p_circle:f.circleA})
for(const action of ["account","patient"]){const r=await rpc(c,"care_reminder_command",{p_circle:f.circleA,p_command:{operationId:randomUUID(),action,expectedVersion:overview[action].version,enabled:true}});assert.equal(r.status,200)}
const iid=randomUUID(),sid=randomUUID(),anchor=new Date(Math.ceil(Date.now()/60000)*60000+60000),{emptyContent}=load("lib/care/instructions.ts")
let r=await rpc(c,"care_instruction_command",{p_circle:f.circleA,p_command:{operationId:randomUUID(),instructionId:iid,expectedVersion:0,action:"create",reviewed:true,content:{...emptyContent("general"),receivedText:"Ocasión ficticia para probar cron con pantalla cerrada"},attachmentId:null,reason:null}});assert.equal(r.status,200)
r=await rpc(c,"care_follow_command",{p_circle:f.circleA,p_command:{operationId:randomUUID(),scheduleId:sid,instructionId:iid,sourceVersion:1,expectedVersion:0,action:"activate",reviewed:true,config:{zone:"UTC",start:anchor.toISOString().slice(0,10),end:null,mode:"interval",slots:[],weekdays:[],hours:24,anchor:anchor.toISOString()},key:null,outcome:null,precision:null,date:null,at:null,note:null}});assert.equal(r.status,200)
r=await rpc(c,"care_reminder_command",{p_circle:f.circleA,p_command:{operationId:randomUUID(),expectedVersion:0,action:"selection",reviewed:true,selection:{scheduleId:sid,enabled:true,times:[],devices:[d.deviceId]}}});assert.equal(r.status,200)
const clinical=()=>sql("select jsonb_build_object('declarations',(select count(*) from public.care_declarations),'news',(select count(*) from public.care_news),'instructions',(select count(*) from public.care_instructions),'summaries',(select count(*) from public.care_summaries),'consultations',(select count(*) from public.consultations))")
const before=clinical(),start=Date.now();let job
console.log("Waiting for actual periodic pg_cron; no manual tick, worker call or browser")
while(Date.now()-start<240000){
 job=JSON.parse(sql(`select coalesce((select row_to_json(x) from(select id,state,attempts,due_at,accepted_at,reason from public.care_reminder_jobs where schedule_id='${sid}' and occasion_key='i:0') x),'null')`))
 if(job?.state==="accepted")break
 await new Promise(r=>setTimeout(r,5000))
}
assert.equal(job?.state,"accepted");assert.equal(job.attempts,1);assert(Date.parse(job.accepted_at)>=anchor.getTime());assert.equal(clinical(),before)
const messages=await(await fetch("http://127.0.0.1:3138/messages")).json(),message=messages.find(m=>m.payload.id===job.id)
assert(message);assert.deepEqual(Object.keys(message.payload).sort(),["device","expires","id","locale","v"]);assert(message.ttl>0&&message.ttl<=900)
const out="docs/cuidador/evidence/cu-06/cron";fs.mkdirSync(out,{recursive:true})
fs.writeFileSync(`${out}/results.json`,JSON.stringify({at:new Date().toISOString(),scheduler:"actual pg_cron every minute",dispatch:"actual pg_net HTTP to same compiled Next handler",provider:"local encrypted HTTP fixture, decrypted and inspected",browserOpened:false,externalDelivery:false,physicalDevice:false,job:{state:job.state,attempts:job.attempts,dueAt:job.due_at,acceptedAt:job.accepted_at},ttl:message.ttl,payloadFields:Object.keys(message.payload),clinicalMutations:0},null,2)+"\n")
console.log("PASS periodic cron with UI closed -> durable acceptance by encrypted local fixture; no health mutations")
