// Reproducible, removable local fixture. Uses a cached Node image; never pulls or mounts .env.
import fs from "node:fs"
import path from "node:path"
import assert from "node:assert/strict"
import {spawn} from "node:child_process"
const s=JSON.parse(fs.readFileSync("/tmp/batagris-supabase-status.json","utf8"));assert.equal(s.API_URL,"http://127.0.0.1:55321")
assert(fs.existsSync(".next/BUILD_ID"),"Build the local application first")
const args=["run","--rm","--pull=never","--name","cu06-push-fixture","--network","supabase_network_batagris","-p","127.0.0.1:3138:3136","--workdir","/app","--entrypoint","node"]
for(const file of [".next","public","node_modules","package.json","scripts"])args.push("-v",`${path.resolve(file)}:/app/${file}:ro`)
for(const file of ["batagris-supabase-status.json","cu06-push-config.json","cu06-push-scenario.json"])args.push("-v",`/tmp/${file}:/tmp/${file}:ro`)
args.push("public.ecr.aws/supabase/storage-api:v1.58.17","scripts/fixtures/care-push-container.mjs")
const child=spawn("docker",args,{stdio:"inherit"})
process.on("SIGINT",()=>child.kill("SIGTERM"));process.on("SIGTERM",()=>child.kill("SIGTERM"))
child.on("exit",code=>{process.exitCode=code||0})
