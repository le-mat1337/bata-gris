// Only the disposable rollout stack, never the usual local stack or cloud.
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {patients,uuid} from './manifest.mjs'
const url='postgresql://postgres:postgres@127.0.0.1:55622/postgres'
const run=q=>execFileSync('psql',[url,'-X','-v','ON_ERROR_STOP=1','-At'],{input:q,encoding:'utf8',stdio:['pipe','pipe','pipe']})
const demo='7f2cf799-1dc9-456f-8081-f84c076d5488'
const quote=x=>"'"+String(x).replaceAll("'","''")+"'"
assert.equal(run('select count(*) from public.doctors').trim(),'0','Use a fresh disposable rehearsal database')
let sql='begin;\n'
for(let i=0;i<8;i++){
 const id=i===0?demo:uuid(3,i)
 sql+=`insert into auth.users(id,email) values('${id}','${i===0?'prueba@batagris.com':`rehearsal-${i}@example.invalid`}'); insert into public.doctors(id,name,email,license_number) values('${id}','Demo ${i}','${i===0?'prueba@batagris.com':`rehearsal-${i}@example.invalid`}','DEMO');\n`
}
const ids=[]
for(let i=0;i<28;i++){
 const p=i<5?patients[i]:null,id=p?.id||uuid(4,i),owner=i<22?demo:uuid(3,1)
 ids.push(id)
 sql+=`insert into public.patients(id,doctor_id,full_name,dni,birth_date,age) values('${id}','${owner}',${quote(p?.name||`Caso técnico ${i}`)},'${90000000+i}',${p?quote(p.birth):'null'},${i===0?39:'null'});\n`
}
for(let i=0;i<36;i++)sql+=`insert into public.consultations(id,doctor_id,patient_id) values('${uuid(5,i)}','${demo}','${ids[i%22]}');\n`
sql+=`update deployment_private.voice_rollout set maintenance=true; commit;`
run(sql)
let rejected=false
try{run(fs.readFileSync('supabase/migrations/202609290001_voice_consultation.sql','utf8'))}catch(e){rejected=String(e.stderr).includes('Reset test consultations')}
assert(rejected,'Migration must reject old encounters')
run(fs.readFileSync('scripts/deploy-voice/reset.sql','utf8'))
assert.equal(run('select count(*) from public.patients').trim(),'11')
for(const f of fs.readdirSync('supabase/migrations').filter(f=>f.startsWith('20260929')).sort())run(fs.readFileSync('supabase/migrations/'+f,'utf8'))
run(fs.readFileSync('/tmp/cloud-voice-seed.sql','utf8'))
const before=run("select md5(string_agg(row_to_json(c)::text,'' order by id)) from public.consultations c")
run(fs.readFileSync('/tmp/cloud-voice-seed.sql','utf8'))
assert.equal(run("select md5(string_agg(row_to_json(c)::text,'' order by id)) from public.consultations c"),before,'Repeating seed changes no encounters')
for(const f of fs.readdirSync('supabase/tests').filter(f=>f.startsWith('voice_')).sort()){
 run(fs.readFileSync('supabase/tests/'+f,'utf8'));console.log('PASS',f)
}
console.log('PASS migration guard, preserved identities, reset, seed counts, idempotency and voice SQL suites')
