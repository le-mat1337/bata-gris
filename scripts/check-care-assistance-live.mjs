// NOT a test-suite dependency. Paid calls require a separate explicit authorization.
// Default execution prints a manifest and makes NO network calls.
import fs from "node:fs"
import assert from "node:assert/strict"
import {randomUUID,createHash} from "node:crypto"
import {createRequire} from "node:module"
import {load} from "./lib/load-ts.mjs"
const {ASSIST_IMAGE_MODEL,ASSIST_AUDIO_MODEL}=load("lib/care/assistance.ts")
const photoRecheck=process.argv.includes("--photo-recheck")
// --language en (ADR-042): same fictional probe through the English care-assist profile (locale en-US), with its own
// receipt folder so it never continues or repeats the Spanish run.
const english=process.argv.includes("--language")&&process.argv[process.argv.indexOf("--language")+1]==="en"
assert(!photoRecheck || !english,"The photo recheck belongs to the Spanish run")
const maximumRequests=photoRecheck?1:4
const audio=process.argv.find(a=>a.startsWith("--fictional-audio="))?.slice(18)
assert(!photoRecheck || !audio,"The additional photo probe has exactly one image and no audio")
const manifest={
  paid:false,provider:"OpenAI",models:photoRecheck?[ASSIST_IMAGE_MODEL]:[ASSIST_IMAGE_MODEL,ASSIST_AUDIO_MODEL],
  images:photoRecheck?["docs/cuidador/evidence/cu-05/fixtures/clear.png"]:["docs/cuidador/evidence/cu-05/fixtures/clear.png","docs/cuidador/evidence/cu-05/fixtures/rotated.jpg"],
  language:english?"en":"es",
  text:photoRecheck?null:english?"Fictional Medication A: half a tablet, twice a day. I don't know when it started. It wasn't done. Test text, no real people.":"Medicación Ficticia A: media tableta, dos veces al día. No sé cuándo empezó. No se realizó. Texto de prueba, sin personas reales.",
  audio:photoRecheck?null:audio || "Pendiente: WAV de hasta 60 s leyendo solo el guion ficticio; no usar injected-tone.wav como prueba de reconocimiento",
  requests:photoRecheck?1:audio?4:3,maxOutputTokensPerStructure:6000,maxAudioSeconds:60,
  estimatedTotalUsdBelow:photoRecheck?0.02:0.10,automaticRetries:0,
  conditions:photoRecheck?"Requiere NUEVA autorización, separada de las cuatro llamadas ya agotadas. Una foto ficticia, sin ficha ni persistencia.":"Autorizar proveedor, estos datos y costo antes de --send-and-use-paid-api. No usa ficha/historial, no aplica ni comparte resultados.",
}
if(!process.argv.includes("--send-and-use-paid-api")){console.log(JSON.stringify(manifest,null,2));process.exit(0)}
assert.equal(process.env.CARE_ASSIST_LIVE_AUTHORIZED,"1","Separate authorization must have been recorded before enabling this invocation")
if(photoRecheck)assert.equal(process.env.CARE_ASSIST_PHOTO_RECHECK_AUTHORIZED,"1","The original four-call authorization is exhausted; obtain new approval before a photo recheck")
let credentialSource="dedicated CARE_OPENAI_API_KEY"
if(process.argv.includes("--use-authorized-project-key")){
  // Explicit one-off test binding after the user's paid-probe authorization.
  // Product configuration and the normal local runner never do this.
  createRequire(import.meta.url)("@next/env").loadEnvConfig(process.cwd(),true,{info(){},error(){}})
  if(!process.env.CARE_OPENAI_API_KEY){
    assert(process.env.OPENAI_API_KEY,"No OpenAI credential is configured")
    process.env.CARE_OPENAI_API_KEY=process.env.OPENAI_API_KEY
    credentialSource="existing project credential, explicitly bound in memory for this authorized probe only"
  }
}
assert(process.env.CARE_OPENAI_API_KEY,"Dedicated server key required; never inherits clinical OPENAI_API_KEY")
assert.notEqual(process.env.CARE_ASSIST_TEST_MODE,"1","Cannot label a mock as live")
const {processAssistance,validateDictation}=load("lib/care/assistance-processor.ts")
const jobs=manifest.images.map((path,i)=>({kind:"image",bytes:fs.readFileSync(path),mime:i?"image/jpeg":"image/png",text:null}))
if(!photoRecheck)jobs.push({kind:"structure",bytes:null,mime:"",text:manifest.text})
if(audio){assert(!audio.endsWith("injected-tone.wav"));const bytes=fs.readFileSync(audio);validateDictation(bytes);jobs.push({kind:"transcribe",bytes,mime:"audio/wav",text:null})}
const out=photoRecheck?"docs/cuidador/evidence/cu-05/live-photo-recheck":english?"docs/cuidador/evidence/cu-05/live-en":"docs/cuidador/evidence/cu-05/live"
fs.mkdirSync(out,{recursive:true})
const continuing=process.argv.includes("--continue-unattempted")
assert(continuing === fs.existsSync(`${out}/authorization-run.json`),"This probe already started, or there is no run to continue. Inspect its receipt; never repeat attempted requests.")
const previous=continuing?JSON.parse(fs.readFileSync(`${out}/results.json`,"utf8")):null
if(previous)assert.deepEqual({...previous.manifest,paid:false},manifest,"Continuation must use exactly the same authorized inputs")
const receipt=continuing?JSON.parse(fs.readFileSync(`${out}/authorization-run.json`,"utf8")):{authorizedBy:photoRecheck?"Separate additional photo-probe authorization":"User: autorizo la prueba externa",startedAt:new Date().toISOString(),maximumRequests,estimatedUsdBelow:manifest.estimatedTotalUsdBelow,credentialSource,requests:[]}
assert.equal(receipt.maximumRequests,maximumRequests)
const alreadyAttempted=receipt.requests.length
assert(alreadyAttempted<jobs.length,"No unattempted jobs remain")
if(continuing){assert.equal(previous.results.length,alreadyAttempted);receipt.continuedAt=new Date().toISOString()}
if(process.argv.includes("--check-corrected-image-instead-of-text")){
  assert(continuing && alreadyAttempted===2 && previous.results.every(r=>r.error),"Only replace the unattempted text slot after the two recorded image rejections")
  jobs[2]={...jobs[0]}
  receipt.planAdjustment="Slot 3 checks the same fictional clear image with the corrected provider schema; the standalone text probe is deferred. Slot 4 remains synthetic speech. Four total requests, zero automatic retries."
}
const checkpoint=()=>fs.writeFileSync(`${out}/authorization-run.json`,JSON.stringify(receipt,null,2)+"\n")
checkpoint()
const realFetch=globalThis.fetch
globalThis.fetch=async(resource,init)=>{
  const url=new URL(resource instanceof Request?resource.url:String(resource))
  assert.equal(url.origin,"https://api.openai.com","Only the authorized OpenAI API may receive this probe")
  assert(["/v1/responses","/v1/audio/transcriptions"].includes(url.pathname))
  assert.equal(init?.method || (resource instanceof Request?resource.method:"GET"),"POST")
  assert(receipt.requests.length<maximumRequests,"Authorized request ceiling reached")
  const row={path:url.pathname,startedAt:new Date().toISOString(),state:"dispatching"}
  receipt.requests.push(row);checkpoint()
  try{
    const response=await realFetch(resource,init)
    row.status=response.status;row.state="response_received";row.requestId=response.headers.get("x-request-id")
    const payload=await response.clone().json().catch(()=>null)
    // These are exclusively the reviewed fictional fixtures. Save the proposal
    // as test evidence (never a product log), including output rejected by CU02.
    if(payload && response.ok){
      const output=url.pathname.endsWith("transcriptions")?payload.text:payload.output?.filter(v=>v.type==="message").flatMap(v=>v.content||[]).filter(v=>v.type==="output_text").map(v=>v.text).join("")
      fs.writeFileSync(`${out}/fixture-output-${receipt.requests.length}.json`,JSON.stringify({fictional:true,responseStatus:payload.status || null,text:output || null},null,2)+"\n")
    }
    if(payload?.usage)row.usage=Object.fromEntries(Object.entries(payload.usage).filter(([,v])=>typeof v==="number"))
    if(payload?.error)row.error=Object.fromEntries(["type","code","param"].filter(k=>typeof payload.error[k]==="string").map(k=>[k,payload.error[k].slice(0,120)]))
    row.finishedAt=new Date().toISOString();checkpoint()
    return response
  }catch(error){row.state="transport_error_or_timeout";checkpoint();throw error}
}
const results=previous?.results || []
for(const job of jobs.slice(alreadyAttempted)){
  const input={operationId:randomUUID(),context:{form:"instruction",draftId:randomUUID(),revision:0,field:"live_probe"},kind:job.kind,locale:english?"en-US":"es-AR",text:job.text,parentId:null,consent:true}
  try{const result=await processAssistance(input,job.bytes,job.mime,process.env.CARE_OPENAI_API_KEY,AbortSignal.timeout(45000));results.push({kind:job.kind,inputSha256:createHash("sha256").update(job.bytes || job.text).digest("hex"),result})}
  catch(error){results.push({kind:job.kind,error:error.code || "failed"});process.exitCode=1;break}
}
globalThis.fetch=realFetch
if(results.some(r=>r.error))process.exitCode=1
fs.writeFileSync(`${out}/results.json`,JSON.stringify({manifest:{...manifest,paid:true},ranAt:new Date().toISOString(),results,requiresHumanReview:true},null,2)+"\n")
console.log("Provider probe finished. Review fictional outputs in CU05/live; this does not validate physical-device capture or audio playback.")
