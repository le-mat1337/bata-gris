// Explicit cloud demo verification. No email delivery or password changes.
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {randomUUID,createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {createClient} from '@supabase/supabase-js'
import {createServerClient} from '@supabase/ssr'
import {encounters,demoEmail} from './manifest.mjs'
import {load} from '../lib/load-ts.mjs'
assert(process.argv.includes('--confirm-cloud-demo'))
const ref=process.env.SUPABASE_PROJECT_REF
assert(ref && /^[a-z]{20}$/.test(ref), 'Set the explicitly authorized SUPABASE_PROJECT_REF')
const url=`https://${ref}.supabase.co`
const keys=JSON.parse(fs.readFileSync('/tmp/cloud-voice-api-keys.json','utf8'))
const anon=keys.find(k=>k.name==='anon').api_key,service=keys.find(k=>k.name==='service_role').api_key
assert(anon&&service)
const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}})
const {documentSchema}=load('lib/voice/contracts.ts'),{wav}=load('lib/voice/audio.ts')
const checks=[],log=s=>{checks.push(s);console.log('PASS',s)}
async function session(email){
 const link=await admin.auth.admin.generateLink({type:'magiclink',email});assert.ifError(link.error)
 let cookies=[]
 const client=createServerClient(url,anon,{cookies:{getAll:()=>cookies,setAll:vs=>{for(const v of vs){cookies=cookies.filter(c=>c.name!==v.name);cookies.push(v)}}}})
 const verified=await client.auth.verifyOtp({token_hash:link.data.properties.hashed_token,type:'magiclink'});assert.ifError(verified.error)
 return {client,cookies,user:verified.data.user}
}
const own=await session(demoEmail),client=own.client
assert.equal(own.user.id,'7f2cf799-1dc9-456f-8081-f84c076d5488')
const roster=await client.from('patients').select('id');assert.ifError(roster.error);assert.equal(roster.data.length,12)
async function rpc(name,args){const r=await client.rpc(name,args);assert.ifError(r.error);assert.equal(r.data.status,200,`${name}: ${r.data.code||r.data.status}`);return r.data}
const read=async id=>(await rpc('voice_read',{p_id:id})).record
const command=async(id,p)=>rpc('voice_command',{p_id:id,p_request:{...p,operationId:randomUUID(),version:(await read(id)).version}})
fs.writeFileSync('/tmp/cloud-voice-browser-session.json',JSON.stringify(own.cookies),{mode:0o600})
log('Acceso demo sin cambiar contraseña ni enviar email; 12 pacientes propios')
const otherUser=await admin.auth.admin.getUserById('e10d1c0d-5424-4861-a220-413b969d6773');assert.ifError(otherUser.error)
const other=await session(otherUser.data.user.email)
const hidden=await other.client.rpc('voice_read',{p_id:encounters[0].id});assert.ifError(hidden.error);assert.equal(hidden.data.status,404)
const hiddenPatients=await other.client.from('patients').select('id').eq('doctor_id',own.user.id);assert.ifError(hiddenPatients.error);assert.equal(hiddenPatients.data.length,0)
const unprivileged=await client.rpc('voice_claim');assert(unprivileged.error)
log('Aislamiento entre médicos y cola inaccesible al médico')
assert.equal((await fetch(`${url}/functions/v1/voice-worker`,{method:'POST'})).status,403)
log('Worker rechaza solicitudes sin secreto')
const files=[]
for(const [index,e] of encounters.filter(e=>e.realAi).entries()){
 let state=await read(e.id)
 if(state.final && state.generation>0){log(`Consulta ${e.number}: generación ya confirmada; no se repite`);continue}
 if(state.final)await command(e.id,{kind:'amend'})
 state=await read(e.id)
 await command(e.id,{kind:'context',selected:state.available_sources.map(s=>({id:s.id,revision:s.revision}))})
 let count=0
 if(index===0 && !state.capture_id){
  process.loadEnvFile('/tmp/cloud-voice-secrets.env')
  const speech=await fetch('https://api.openai.com/v1/audio/speech',{method:'POST',headers:{Authorization:`Bearer ${process.env.OPENAI_API_KEY}`,'Content-Type':'application/json'},body:JSON.stringify({model:'tts-1',voice:'alloy',response_format:'wav',input:`Caso completamente ficticio. Paciente de cuarenta años en control por cansancio y anemia. ${e.document.summary} Niega fiebre y dificultad respiratoria en reposo. Alergias y medicación habitual no informadas. El médico solicita completar estudios y traer los resultados. No indica fármacos en esta entrevista.`}),signal:AbortSignal.timeout(60000)})
  assert.equal(speech.status,200,'Synthetic speech')
  const pcm=execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-i','pipe:0','-ar','16000','-ac','1','-f','s16le','pipe:1'],{input:Buffer.from(await speech.arrayBuffer()),maxBuffer:10000000})
  const samples=new Int16Array(pcm.buffer.slice(pcm.byteOffset,pcm.byteOffset+pcm.byteLength)),captureId=randomUUID()
  await command(e.id,{kind:'capture',consent:true,captureId})
  for(let offset=0;offset<samples.length;offset+=240000){
   const part=samples.subarray(offset,offset+240000),bytes=wav(part),request={captureId,index:count++,samples:part.length,sha256:createHash('sha256').update(Buffer.from(bytes)).digest('hex')}
   const reserved=await rpc('voice_segment',{p_id:e.id,p_request:request});files.push(reserved.path)
   const uploaded=await client.storage.from('consultation-audio').upload(reserved.path,bytes,{contentType:'audio/wav'});assert.ifError(uploaded.error)
   await rpc('voice_segment',{p_id:e.id,p_request:request,p_commit:true})
  }
  log(`Consulta ${e.number}: audio sintético subido en ${count} fragmentos`)
 }else if(index===0){count=state.segments.length}
 await command(e.id,{kind:'generate',segmentCount:count})
 for(let tries=0;tries<120;tries++){
  state=await read(e.id)
  if(state.ai_state==='completed')break
  if(state.ai_state==='failed')throw Error(`Provider failed: ${state.error_code}`)
  if(tries%15===0)console.log('Procesamiento',e.number,state.ai_state)
  await new Promise(r=>setTimeout(r,2000))
 }
 assert.equal(state.ai_state,'completed')
 const doc=documentSchema.parse(state.document)
 assert(doc.summary.trim());assert(doc.diagnoses.every(d=>d.status==='provisional'));assert(state.sources.length>0)
 doc.limitations=[...new Set([...doc.limitations,'Caso completamente ficticio para demostración; no representa atención de una persona real.'])]
 await command(e.id,{kind:'save',document:doc})
 await command(e.id,{kind:'finalize',reviewed:true})
 const final=await read(e.id);assert(final.final);assert.equal(final.final.sources.length,state.sources.length)
 log(`Consulta ${e.number}: proveedor real, antecedentes fechados, revisión y finalización correctos`)
}
for(const path of files){
 assert((await client.storage.from('consultation-audio').download(path)).error,'Audio must expire immediately')
 assert((await other.client.storage.from('consultation-audio').download(path)).error,'Other doctor cannot read audio')
}
for(let tries=0;tries<45;tries++){
 const results=await Promise.all(files.map(p=>admin.storage.from('consultation-audio').download(p)))
 if(results.every(r=>r.error)){log('Audio inaccesible al cerrar y objetos eliminados físicamente');break}
 if(tries===44)throw Error('Audio physical purge timeout')
 await new Promise(r=>setTimeout(r,2000))
}
const vercelAuth=JSON.parse(fs.readFileSync('/home/mat/.local/share/com.vercel.cli/auth.json','utf8'))
const project=await fetch('https://api.vercel.com/v9/projects/prj_qXwza1gFnZCAgVWDAJYMimpyKEuw?teamId=team_eg6eh4AyLYW2fNHl9mlCLilQ',{headers:{Authorization:`Bearer ${vercelAuth.token}`}});assert.equal(project.status,200)
const data=await project.json(),bypass=Object.keys(data.protectionBypass||{}).find(k=>data.protectionBypass[k].scope==='automation-bypass');assert(bypass)
fs.writeFileSync('/tmp/cloud-voice-vercel-bypass',bypass,{mode:0o600})
fs.writeFileSync('docs/ux/evidence/cloud-voice/provider.json',JSON.stringify({checkedAt:new Date().toISOString(),checks,clinicalValidation:false},null,2)+'\n')
console.log('Cloud provider checks complete')
