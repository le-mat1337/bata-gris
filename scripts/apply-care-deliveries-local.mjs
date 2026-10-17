// Only the new CU-07 migrations, no reset or cloud destination.
import fs from "node:fs"
import {spawnSync} from "node:child_process"
import {createHash} from "node:crypto"
import assert from "node:assert/strict"
const db="postgresql://postgres:postgres@127.0.0.1:55322/postgres",files=["202610170001_care_deliveries.sql","202610170002_care_delivery_contracts.sql","202610170003_care_delivery_continuity.sql","202610170004_care_delivery_status.sql","202610170005_care_delivery_summary_changes.sql","202610170006_care_delivery_reauthorization.sql","202610170007_care_delivery_reminder_selection.sql"]
const run=sql=>{const r=spawnSync("psql",[db,"-X","-At","-v","ON_ERROR_STOP=1"],{input:sql,encoding:"utf8"});assert.equal(r.status,0,r.stderr);return r.stdout.trim()}
const result=[]
for(const file of files){
 const version=file.split("_")[0],sql=fs.readFileSync(`supabase/migrations/${file}`,"utf8"),hash=createHash("sha256").update(sql).digest("hex")
 const existing=run(`select encode(extensions.digest(array_to_string(statements,E'\n'),'sha256'),'hex') from supabase_migrations.schema_migrations where version='${version}'`)
 if(existing)assert.equal(existing,hash,"Already applied CU07 differs: use a new additive migration")
 else run(`begin;\n${sql.replace(/^begin;$/m,"").replace(/^commit;$/m,"")}\ninsert into supabase_migrations.schema_migrations(version,name,statements) values('${version}','${file.slice(13,-4)}',array[$cu07$${sql}$cu07$]);\ncommit;`)
 result.push({file,version,sha256:hash})
}
fs.mkdirSync("docs/cuidador/evidence/cu-07",{recursive:true})
fs.writeFileSync("docs/cuidador/evidence/cu-07/migrations.json",JSON.stringify({at:new Date().toISOString(),environment:"local 55322",cloud:false,reset:false,files:result},null,2)+"\n")
console.log("CU07 additive local migrations installed and hashes verified")
