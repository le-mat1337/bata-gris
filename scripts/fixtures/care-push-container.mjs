// Same built Next worker, isolated local network; no .env files or paid credentials mounted.
import fs from "node:fs"
import {spawn} from "node:child_process"
import assert from "node:assert/strict"
const s=JSON.parse(fs.readFileSync("/tmp/batagris-supabase-status.json","utf8")),p=JSON.parse(fs.readFileSync("/tmp/cu06-push-config.json","utf8"))
assert.equal(s.API_URL,"http://127.0.0.1:55321")
const env={...process.env,NEXT_PUBLIC_SUPABASE_URL:s.API_URL,NEXT_PUBLIC_SUPABASE_ANON_KEY:s.ANON_KEY,SUPABASE_SERVICE_ROLE_KEY:s.SERVICE_ROLE_KEY,OPENAI_API_KEY:"",CARE_OPENAI_API_KEY:"",CARE_ASSIST_ENABLED:"0",CARE_PUSH_ENABLED:"1",CARE_PUSH_PUBLIC_KEY:p.publicKey,CARE_PUSH_PRIVATE_KEY:p.privateKey,CARE_PUSH_SUBJECT:"mailto:cu06@example.invalid",CARE_PUSH_WORKER_SECRET:p.workerSecret,CARE_PUSH_TEST_MODE:"1",CARE_PUSH_FIXTURE_CONTAINER:"1"}
const sink=spawn(process.execPath,["scripts/fixtures/care-push-sink.mjs"],{env,stdio:"inherit"})
const worker=spawn(process.execPath,["node_modules/next/dist/bin/next","start","--hostname","0.0.0.0","--port","3125"],{env:{...env,NODE_OPTIONS:"--import=/app/scripts/fixtures/care-push-transport.mjs"},stdio:"inherit"})
for(const c of [sink,worker])c.on("exit",code=>{if(code)process.exitCode=code})
process.on("SIGTERM",()=>{sink.kill("SIGTERM");worker.kill("SIGTERM")})
