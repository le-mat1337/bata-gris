// Only the new CU-09 migrations, no reset or cloud destination.
import fs from "node:fs"
import {spawnSync} from "node:child_process"
import {createHash} from "node:crypto"
import assert from "node:assert/strict"
const db="postgresql://postgres:postgres@127.0.0.1:55322/postgres",files=["202610170013_care_wellbeing.sql","202610170014_care_wellbeing_contracts.sql","202610170015_care_wellbeing_note_order.sql","202610170016_care_wellbeing_text_units.sql"]
const run=sql=>{const r=spawnSync("psql",[db,"-X","-At","-v","ON_ERROR_STOP=1"],{input:sql,encoding:"utf8"});assert.equal(r.status,0,r.stderr);return r.stdout.trim()}
assert.equal(run("select count(*) from supabase_migrations.schema_migrations where version='202610170012'"),'1','CU08 installation required')
assert.equal(run("select inet_server_port()"),'5432','Unexpected database service')
const result=[]
for(const file of files){
 const version=file.split("_")[0],sql=fs.readFileSync(`supabase/migrations/${file}`,"utf8"),hash=createHash("sha256").update(sql).digest("hex")
 const existing=run(`select encode(extensions.digest(array_to_string(statements,E'\n'),'sha256'),'hex') from supabase_migrations.schema_migrations where version='${version}'`)
 if(existing)assert.equal(existing,hash,"Already applied CU09 differs: use a new additive migration")
 else run(`begin;\n${sql.replace(/^begin;$/m,"").replace(/^commit;$/m,"")}\ninsert into supabase_migrations.schema_migrations(version,name,statements) values('${version}','${file.slice(13,-4)}',array[$cu09$${sql}$cu09$]);\ncommit;`)
 result.push({file,version,sha256:hash})
}
fs.mkdirSync("docs/cuidador/evidence/cu-09",{recursive:true})
fs.writeFileSync("docs/cuidador/evidence/cu-09/migrations.json",JSON.stringify({at:new Date().toISOString(),environment:"local 55322",cloud:false,reset:false,files:result},null,2)+"\n")
console.log("CU09 additive local migrations installed and hashes verified")
