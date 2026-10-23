import fs from 'node:fs'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {spawnSync,spawn} from 'node:child_process'
import {createClient} from '@supabase/supabase-js'
import {load} from './load-ts.mjs'
export {assert,randomUUID,load,fs}
export const config=JSON.parse(fs.readFileSync('/tmp/batagris-supabase-status.json','utf8'))
assert.equal(config.API_URL,'http://127.0.0.1:55321')
export const fixture=process.env.CU09_FIXTURE||'/tmp/cu09-fixtures.json'
assert(fixture.startsWith('/tmp/cu09-'))
export const f=JSON.parse(fs.readFileSync(fixture,'utf8')),db='postgresql://postgres:postgres@127.0.0.1:55322/postgres'
export const q=v=>"'"+String(v).replaceAll("'","''")+"'",j=v=>q(JSON.stringify(v))+'::jsonb'
export function sql(s){const r=spawnSync('psql',[db,'-XqAt','-v','ON_ERROR_STOP=1'],{input:s,encoding:'utf8'});if(r.status!==0){fs.writeFileSync('/tmp/cu09-sql-error.txt',r.stderr,{mode:0o600});throw Error('SQL failed; private diagnostic /tmp/cu09-sql-error.txt')}return r.stdout.trim()}
export const clients={}
for(const [key,a] of Object.entries(f.accounts)){const c=createClient(config.API_URL,config.ANON_KEY,{auth:{persistSession:false,autoRefreshToken:false}});assert.ifError((await c.auth.signInWithPassword(a)).error);clients[key]=c}
export async function rpc(c,name,args){const r=await c.rpc(name,args);if(r.error){fs.writeFileSync('/tmp/cu09-rpc-error.json',JSON.stringify({name,error:r.error}),{mode:0o600});throw Error('RPC failed: '+name)}return r.data}
export const {owner,carer,doctor}=clients
export const {dayInZone,shiftDay}=load('lib/care/follow-up.ts')
export const context=(c=owner)=>rpc(c,'care_wellbeing_context',{})
export const command=(body,c=owner)=>rpc(c,'care_wellbeing_command',{p_command:body})
export const receipt=(operationId,c=owner)=>rpc(c,'care_wellbeing_receipt',{p_operation:operationId})
export const detail=(id,c=owner)=>rpc(c,'care_wellbeing_detail',{p_id:id})
export const listing=(kind='checkin',to=null,c=owner,before=null)=>rpc(c,'care_wellbeing_list',{p_kind:kind,p_to:to,p_before:before})
export const sample={sleep:'fair',feeling:'sad',ownTime:'yes',overwhelmed:'little',activity:'CU09_ACTIVIDAD_FICTICIA'}
export async function setZone(c=owner,zone='America/Argentina/Tucuman') {const ctx=await context(c);assert.equal((await command({action:'zone',operationId:randomUUID(),expectedVersion:ctx.zoneVersion,zone,reviewed:true},c)).status,200);return context(c)}
export function make(ctx,kind='note',extra={}) {return {action:kind+'_create',id:randomUUID(),operationId:randomUUID(),expectedVersion:0,reviewed:true,zoneVersion:ctx.zoneVersion,referenceDay:ctx.today,...(kind==='checkin'?{day:ctx.today,content:{...sample}}:{text:'CU09_NOTA_FICTICIA'}),...extra}}
export function save(){fs.writeFileSync(fixture,JSON.stringify(f,null,2),{mode:0o600})}
export function report(sub){const out=`${process.env.CARE_EVIDENCE_OUT||'docs/cuidador/evidence/cu-09'}/${sub}`;fs.mkdirSync(out,{recursive:true});const results=[];return name=>{results.push(name);fs.writeFileSync(`${out}/results.json`,JSON.stringify({results,auth:'real local',postgres:'real local',external:false},null,2)+'\n');console.log('PASS',name)}}
export const claims=id=>`select set_config('request.jwt.claims',${q(JSON.stringify({sub:id,role:'authenticated'}))},true)`
export async function connection(){const child=spawn('psql',[db,'-XqAt','-v','ON_ERROR_STOP=1'],{stdio:['pipe','pipe','pipe']});let buffer='',pending=null,errors='';child.stdout.on('data',b=>{buffer+=b;if(pending&&buffer.includes(pending.marker)){const p=pending;pending=null;const text=buffer.slice(0,buffer.indexOf(p.marker)).trim();buffer=buffer.slice(buffer.indexOf(p.marker)+p.marker.length).trimStart();clearTimeout(p.timeout);p.resolve(text)}});child.stderr.on('data',b=>errors+=b);child.on('exit',()=>pending?.reject(Error(errors||'psql exited')));return {async run(query){assert(!pending);return new Promise((resolve,reject)=>{const marker='DONE_'+randomUUID();pending={marker,resolve,reject,timeout:setTimeout(()=>reject(Error('lock timeout')),15000)};child.stdin.write(query+`;\nselect ${q(marker)};\n`)})},async close(){child.stdin.write('rollback;\n\\q\n');child.stdin.end()}}}
export async function waitBlocked(pid){for(let n=0;n<100;n++){if(Number(sql(`select count(*) from pg_stat_activity where ${pid}=any(pg_blocking_pids(pid))`)))return;await new Promise(r=>setTimeout(r,40))}throw Error('Expected real blocked transaction')}
export async function lockedAccount(fn,uid=f.accounts.owner.id){const c=await connection();try{await c.run('begin');const pid=Number(await c.run('select pg_backend_pid()'));await c.run(`select pg_advisory_xact_lock(hashtextextended('care-wellbeing:'||${q(uid)},9))`);await fn(c,pid)}finally{await c.close()}}
