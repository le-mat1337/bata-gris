// Operator harness only: never reads a remote URL/credential; no public test bypass.
import fs from "node:fs"
import assert from "node:assert/strict"
import {spawnSync} from "node:child_process"
const s=JSON.parse(fs.readFileSync("/tmp/batagris-supabase-status.json","utf8")),p=JSON.parse(fs.readFileSync("/tmp/cu06-push-config.json","utf8"))
assert.equal(s.API_URL,"http://127.0.0.1:55321")
const mode=process.argv[2];assert(["on","off","status"].includes(mode))
const q=x=>"'"+x.replaceAll("'","''")+"'"
const command=mode==="on"?`update public.care_reminder_config set enabled=true,url='http://cu06-push-fixture:3125/api/care/reminder-worker',secret=${q(p.workerSecret)},public_key=${q(p.publicKey)};select cron.alter_job(jobid,active:=true) from cron.job where jobname='care-reminders';select public.care_reminder_tick()`:
 mode==="off"?"update public.care_reminder_config set enabled=false,url=null;select public.care_reminder_maintenance(clock_timestamp())":"select jsonb_build_object('enabled',enabled,'schedulerAt',last_tick,'workerAt',last_worker) from public.care_reminder_config;select status,return_message from cron.job_run_details where jobid=(select jobid from cron.job where jobname='care-reminders') order by start_time desc limit 3"
const r=spawnSync("psql",["postgresql://postgres:postgres@127.0.0.1:55322/postgres","-X","-qAt","-v","ON_ERROR_STOP=1"],{input:command,encoding:"utf8"})
assert.equal(r.status,0,r.stderr)
console.log(mode==="status"?r.stdout:`Local CU06 dispatch ${mode}; encrypted fixture only. No browser provider.`)
