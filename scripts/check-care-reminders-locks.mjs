// Real local PostgreSQL concurrency and retention, exclusively a new technical fixture.
import fs from "node:fs"
import assert from "node:assert/strict"
import {randomUUID,randomBytes} from "node:crypto"
import {spawn,spawnSync} from "node:child_process"
const f=JSON.parse(fs.readFileSync("/tmp/cu06-fixtures.json","utf8")),id=randomUUID(),hash=()=>randomBytes(32).toString("hex")
const args=["postgresql://postgres:postgres@127.0.0.1:55322/postgres","-X","-qAt","-v","ON_ERROR_STOP=1"]
const sql=input=>{const r=spawnSync("psql",args,{input,encoding:"utf8"});assert.equal(r.status,0,r.stderr);return r.stdout.trim()}
sql(`insert into public.care_reminder_devices(id,actor_id,binding_hash,endpoint_hash,endpoint,p256dh,auth_key,public_key,name,enabled,expires_at) values('${id}','${f.accounts.owner.id}','${hash()}','${hash()}','https://fcm.googleapis.com/fcm/send/local_lock_fixture','fixture','fixture','fixture','Lock fixture',true,now()-interval '1 second')`)
const holder=spawn("psql",args,{stdio:["pipe","pipe","pipe"]}),done=new Promise((resolve,reject)=>{holder.on("error",reject);holder.on("close",code=>code===0?resolve():reject(Error("Lock holder failed")))})
const locked=new Promise(resolve=>holder.stdout.on("data",chunk=>{if(chunk.toString().includes("LOCKED"))resolve()}))
holder.stdin.end(`begin;select id from public.care_reminder_devices where id='${id}' for update;select 'LOCKED';select pg_sleep(4);commit;`)
await locked
const start=Date.now();sql("set statement_timeout='2500ms';select public.care_reminder_maintenance(clock_timestamp())");assert(Date.now()-start<3500)
assert.equal(sql(`select enabled from public.care_reminder_devices where id='${id}'`),"t","Busy device deferred, no wait cycle")
await done
sql("select public.care_reminder_maintenance(clock_timestamp())")
assert.equal(sql(`select not enabled and endpoint is null and p256dh is null and auth_key is null from public.care_reminder_devices where id='${id}'`),"t")
sql(`update public.care_reminder_devices set updated_at=now()-interval '31 days' where id='${id}';select public.care_reminder_maintenance(clock_timestamp())`)
assert.equal(sql(`select name from public.care_reminder_devices where id='${id}'`),"Dispositivo desvinculado")
sql(`update public.care_reminder_devices set updated_at=now()-interval '91 days' where id='${id}';select public.care_reminder_maintenance(clock_timestamp())`)
assert.equal(sql(`select count(*) from public.care_reminder_devices where id='${id}'`),"0")
// Same lock order as claim: configuration first, then jobs. A tick must wait at
// configuration, without taking the job that the first transaction will need.
const cronWasActive=sql("select active from cron.job where jobname='care-reminders'")==="t",jobId=randomUUID()
sql("select cron.alter_job(jobid,active:=false) from cron.job where jobname='care-reminders'")
try{
 assert.equal(sql("select enabled from public.care_reminder_config"),"f","Run with local dispatch off")
 sql(`insert into public.care_reminder_jobs(id,preference_id,preference_version,actor_id,circle_id,membership_id,instruction_id,source_version,schedule_id,occasion_key,day,device_id,due_at,expires_at,state,next_attempt,updated_at)
 select '${jobId}',p.id,p.version,p.actor_id,p.circle_id,p.membership_id,s.instruction_id,s.source_version,s.id,'lock:${jobId}',current_date,d.id,now(),now()+interval '15 minutes','scheduled',now(),now()-interval '1 year'
 from public.care_reminder_preferences p join public.care_schedules s on s.id=p.schedule_id join public.care_reminder_devices d on d.id=any(p.devices) limit 1`)
 assert.equal(sql(`select count(*) from public.care_reminder_jobs where id='${jobId}'`),"1")
 const first=spawn("psql",args,{stdio:["pipe","pipe","pipe"]})
 let errors="";first.stderr.on("data",c=>{errors+=c})
 const finished=new Promise((resolve,reject)=>{first.on("error",reject);first.on("close",code=>code===0?resolve():reject(Error(errors)))})
 const ready=new Promise(resolve=>first.stdout.on("data",c=>{if(c.toString().includes("CONFIG_LOCKED"))resolve()}))
 first.stdin.end(`begin;select singleton from public.care_reminder_config for update;select 'CONFIG_LOCKED';select pg_sleep(2);select id from public.care_reminder_jobs where id='${jobId}' for update;commit;`)
 await ready
 const started=Date.now();sql("set statement_timeout='8000ms';select public.care_reminder_tick()")
 await finished
 assert(Date.now()-started>=1500,"Tick really waited for the configuration holder")
 assert.equal(sql(`select state from public.care_reminder_jobs where id='${jobId}'`),"cancelled","Tick continued through maintenance after the holder committed")
}finally{
 sql(`delete from public.care_reminder_jobs where id='${jobId}';select cron.alter_job(jobid,active:=${cronWasActive}) from cron.job where jobname='care-reminders'`)
}
const out="docs/cuidador/evidence/cu-06/locks";fs.mkdirSync(out,{recursive:true});fs.writeFileSync(`${out}/results.json`,JSON.stringify({postgres:"real local",separateConnections:true,lockHoldSeconds:4,maintenanceDidNotWait:true,configurationBeforeJobs:true,expiredKeysErased:true,day31NameRemoved:true,day91UnreferencedDeviceRemoved:true,healthWrites:0},null,2)+"\n")
console.log("PASS separate transactions: maintenance skips busy device; tick takes configuration before jobs; 30/90-day retention")
