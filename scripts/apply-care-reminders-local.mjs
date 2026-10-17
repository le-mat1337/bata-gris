// Only the new CU-06 migrations, no reset or cloud destination.
import fs from "node:fs"
import {spawnSync} from "node:child_process"
import {createHash} from "node:crypto"
import assert from "node:assert/strict"
const db="postgresql://postgres:postgres@127.0.0.1:55322/postgres",files=["202610160001_care_reminders.sql","202610160002_care_reminder_contracts.sql","202610160003_care_reminder_hardening.sql","202610160004_care_reminder_relink.sql","202610160005_care_reminder_maintenance_locks.sql","202610160006_care_reminder_tick_lock.sql"]
const run=sql=>{const r=spawnSync("psql",[db,"-X","-At","-v","ON_ERROR_STOP=1"],{input:sql,encoding:"utf8"});assert.equal(r.status,0,r.stderr);return r.stdout.trim()}
const result=[]
for(const file of files){
 const version=file.split("_")[0],sql=fs.readFileSync(`supabase/migrations/${file}`,"utf8"),hash=createHash("sha256").update(sql).digest("hex")
 const existing=run(`select encode(extensions.digest(array_to_string(statements,E'\n'),'sha256'),'hex') from supabase_migrations.schema_migrations where version='${version}'`)
 if(existing)assert.equal(existing,hash,"Already applied CU06 differs: use a new additive migration")
 else run(`begin;\n${sql.replace(/^begin;$/m,"").replace(/^commit;$/m,"")}\ninsert into supabase_migrations.schema_migrations(version,name,statements) values('${version}','${file.slice(13,-4)}',array[$cu06$${sql}$cu06$]);\ncommit;`)
 result.push({file,version,sha256:hash})
}
fs.mkdirSync("docs/cuidador/evidence/cu-06",{recursive:true})
fs.writeFileSync("docs/cuidador/evidence/cu-06/migrations.json",JSON.stringify({at:new Date().toISOString(),environment:"local 55322",cloud:false,reset:false,files:result},null,2)+"\n")
console.log("CU06 additive local migrations installed and hashes verified")
