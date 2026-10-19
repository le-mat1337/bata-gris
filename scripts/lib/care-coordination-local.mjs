import fs from 'node:fs'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {spawnSync,spawn} from 'node:child_process'
import {createClient} from '@supabase/supabase-js'
import {load} from './load-ts.mjs'
export {assert,randomUUID,load,fs}
export const config=JSON.parse(fs.readFileSync('/tmp/batagris-supabase-status.json','utf8'))
assert.equal(config.API_URL,'http://127.0.0.1:55321')
export const fixture=process.env.CU08_FIXTURE||'/tmp/cu08-fixtures.json'
assert(fixture.startsWith('/tmp/cu08-'))
export const f=JSON.parse(fs.readFileSync(fixture,'utf8')),db='postgresql://postgres:postgres@127.0.0.1:55322/postgres'
export const q=v=>"'"+String(v).replaceAll("'","''")+"'",j=v=>q(JSON.stringify(v))+'::jsonb'
export function sql(s){const r=spawnSync('psql',[db,'-XqAt','-v','ON_ERROR_STOP=1'],{input:s,encoding:'utf8'});if(r.status!==0){fs.writeFileSync('/tmp/cu08-sql-error.txt',r.stderr,{mode:0o600});throw Error('SQL failed; private diagnostic /tmp/cu08-sql-error.txt')}return r.stdout.trim()}
export const clients={}
for(const [key,a] of Object.entries(f.accounts)){const c=createClient(config.API_URL,config.ANON_KEY,{auth:{persistSession:false,autoRefreshToken:false}});assert.ifError((await c.auth.signInWithPassword(a)).error);clients[key]=c}
export async function rpc(c,name,args){const r=await c.rpc(name,args);if(r.error){fs.writeFileSync('/tmp/cu08-rpc-error.json',JSON.stringify({name,error:r.error}),{mode:0o600});throw Error('RPC failed: '+name)}return r.data}
export const {owner,carer,doctor}=clients
export const read=(sid=null,c=owner,before=null)=>rpc(c,'care_coordination_read',{p_circle:f.circleA,p_schedule:sid,p_before:before})
export const command=(body,c=owner)=>rpc(c,'care_coordination_command',{p_circle:f.circleA,p_command:body})
export const {dayInZone,shiftDay}=load('lib/care/follow-up.ts')
export const today=dayInZone('America/Argentina/Tucuman')
export async function organization(mode='daily',zone='America/Argentina/Tucuman'){
 const iid=randomUUID(),sid=randomUUID(),{emptyContent}=load('lib/care/instructions.ts'),day=dayInZone(zone)
 const content={...emptyContent('general'),receivedText:'Acción ficticia para coordinar. Conservar la pauta recibida.'}
 assert.equal((await rpc(owner,'care_instruction_command',{p_circle:f.circleA,p_command:{operationId:randomUUID(),instructionId:iid,expectedVersion:0,action:'create',reviewed:true,content,attachmentId:null,reason:null}})).status,200)
 const fc={action:'activate',operationId:randomUUID(),scheduleId:sid,instructionId:iid,sourceVersion:1,expectedVersion:0,reviewed:true,config:{zone,start:day,end:null,mode,slots:['conditional','interval'].includes(mode)?[]:[{label:'Momento sin hora',time:null}],weekdays:[],hours:mode==='interval'?1:null,anchor:mode==='interval'?new Date(Date.now()-60000).toISOString():null},key:null,outcome:null,precision:null,date:null,at:null,note:null}
 assert.equal((await rpc(owner,'care_follow_command',{p_circle:f.circleA,p_command:fc})).status,200)
 return {iid,sid,fc,day,content}
}
export function body(o,action,version=0,target=null){return {operationId:randomUUID(),scheduleId:o.sid,instructionId:o.iid,sourceVersion:1,expectedVersion:version,reviewed:true,action,target,through:['assume','propose'].includes(action)?o.day:null}}
export function save(){fs.writeFileSync(fixture,JSON.stringify(f,null,2),{mode:0o600})}
export function report(sub){const out=`${process.env.CARE_EVIDENCE_OUT || "docs/cuidador/evidence/cu-08"}/${sub}`;fs.mkdirSync(out,{recursive:true});const results=[];return name=>{results.push(name);fs.writeFileSync(`${out}/results.json`,JSON.stringify({results,auth:'real local',postgres:'real local',external:false},null,2)+'\n');console.log('PASS',name)}}
export const claims=id=>`select set_config('request.jwt.claims',${q(JSON.stringify({sub:id,role:'authenticated'}))},true)`
export async function connection(){const child=spawn('psql',[db,'-XqAt','-v','ON_ERROR_STOP=1'],{stdio:['pipe','pipe','pipe']});let buffer='',pending=null,errors='';child.stdout.on('data',b=>{buffer+=b;if(pending&&buffer.includes(pending.marker)){const p=pending;pending=null;const text=buffer.slice(0,buffer.indexOf(p.marker)).trim();buffer=buffer.slice(buffer.indexOf(p.marker)+p.marker.length).trimStart();clearTimeout(p.timeout);p.resolve(text)}});child.stderr.on('data',b=>errors+=b);child.on('exit',()=>pending?.reject(Error(errors||'psql exited')));return {async run(query){assert(!pending);return new Promise((resolve,reject)=>{const marker='DONE_'+randomUUID();pending={marker,resolve,reject,timeout:setTimeout(()=>reject(Error('lock timeout')),15000)};child.stdin.write(query+`;\nselect ${q(marker)};\n`)})},async close(){child.stdin.write('rollback;\n\\q\n');child.stdin.end()}}}
export async function waitBlocked(pid){for(let n=0;n<100;n++){if(Number(sql(`select count(*) from pg_stat_activity where ${pid}=any(pg_blocking_pids(pid))`)))return;await new Promise(r=>setTimeout(r,40))}throw Error('Expected real blocked transaction')}
export async function locked(fn){const c=await connection();try{await c.run('begin');const pid=Number(await c.run('select pg_backend_pid()'));await c.run(`select 1 from public.care_circles where id=${q(f.circleA)} for update`);await fn(c,pid)}finally{await c.close()}}
