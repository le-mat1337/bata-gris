// Local real Auth/API/Postgres. Controlled provider and microphone error injection.
// Interfaz del rework (L7): la carga desde foto, voz o texto se abre desde Medicación.
import fs from "node:fs"
import assert from "node:assert/strict"
import {randomUUID} from "node:crypto"
import {createClient} from "@supabase/supabase-js"
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || "/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs")
const s=JSON.parse(fs.readFileSync("/tmp/batagris-supabase-status.json","utf8")),f=JSON.parse(fs.readFileSync("/tmp/cu05-fixtures.json","utf8"))
assert.equal(s.API_URL,"http://127.0.0.1:55321")
const base=process.env.CARE_BASE||"http://127.0.0.1:3125",out=process.env.CARE_EVIDENCE_OUT||"docs/cuidador/evidence/cu-05/edges",api=`${base}/api/care/circles/${f.circleA}/assistance`
assert(["http://127.0.0.1:3125","http://127.0.0.1:3126"].includes(base))
fs.mkdirSync(out,{recursive:true})
const results=[],pass=name=>{results.push(name);console.log("PASS",name);fs.writeFileSync(`${out}/results.json`,JSON.stringify(results,null,2)+"\n")}
const scenario=value=>fs.writeFileSync("/tmp/cu05-provider-scenario.json",JSON.stringify(value))
const count=()=>JSON.parse(fs.readFileSync("/tmp/cu05-provider-count.json","utf8")).responses
const svc=createClient(s.API_URL,s.SERVICE_ROLE_KEY,{auth:{persistSession:false}})
const browser=await chromium.launch({executablePath:"/usr/bin/chromium",headless:true,args:["--no-sandbox","--use-fake-ui-for-media-stream","--use-fake-device-for-media-stream",`--use-file-for-fake-audio-capture=${process.cwd()}/docs/cuidador/evidence/cu-05/fixtures/injected-tone.wav`]})
const ctx=await browser.newContext({viewport:{width:390,height:900},serviceWorkers:"block",permissions:["microphone"]})
await ctx.route("**/*",r=>["127.0.0.1","localhost"].includes(new URL(r.request().url()).hostname)?r.continue():r.abort())
await ctx.addInitScript(()=>{
  const real=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
  window.edge={mic:"ok",tracks:[],objects:0,revoked:0}
  navigator.mediaDevices.getUserMedia=async opts=>{if(window.edge.mic!=="ok")throw new DOMException("Injected",window.edge.mic);const s=await real(opts);window.edge.tracks.push(...s.getTracks());return s}
  const create=URL.createObjectURL.bind(URL),revoke=URL.revokeObjectURL.bind(URL)
  URL.createObjectURL=b=>{window.edge.objects++;return create(b)}
  URL.revokeObjectURL=u=>{window.edge.revoked++;return revoke(u)}
})
const page=await ctx.newPage();page.setDefaultTimeout(15000)
async function login(){await page.goto(`${base}/login?care=1&modo=ingresar`,{waitUntil:"networkidle"});await page.getByLabel("Tu email",{exact:true}).fill(f.accounts.carer.email);await page.getByLabel("Contraseña",{exact:true}).fill(f.accounts.carer.password);await page.getByRole("button",{name:"Ingresar",exact:true}).click();await page.waitForURL(u=>!u.pathname.startsWith("/login"),{timeout:60000});await page.goto(`${base}/cuidado/${f.circleA}/medicacion`)}
const input=()=>({operationId:randomUUID(),context:{form:"instruction",draftId:randomUUID(),revision:0,field:"intake"},kind:"image",locale:"es-AR",text:null,parentId:null,consent:true})
const clear=fs.readFileSync("docs/cuidador/evidence/cu-05/fixtures/clear.png")
const post=(request,buffer=clear,mimeType="image/png")=>ctx.request.post(api,{headers:{Origin:base},multipart:{request:JSON.stringify(request),file:{name:"ficticio",mimeType,buffer}},timeout:55000})
async function data(r,status=200){assert.equal(r.status(),status,await r.text());assert.match(r.headers()["cache-control"],/no-store/);return r.json()}
const wait=ms=>new Promise(r=>setTimeout(r,ms))
async function providerStarted(n){for(let i=0;i<100;i++){if(count()>n)return;await wait(30)}throw Error("Provider did not start")}
try{
  scenario({});await login()
  const disabledBase=process.env.CARE_DISABLED_BASE||"http://127.0.0.1:3126"
  assert(["http://127.0.0.1:3125","http://127.0.0.1:3126"].includes(disabledBase))
  const disabledApi=api.replace(base,disabledBase)
  assert.equal((await data(await ctx.request.get(disabledApi))).enabled,false)
  await data(await ctx.request.post(disabledApi,{headers:{Origin:disabledBase},data:input()}),503)
  await page.goto(`${disabledBase}/cuidado/${f.circleA}/medicacion`)
  await page.getByRole("button",{name:"Desde foto, voz o texto",exact:true}).click()
  const unavailable=page.getByRole("region",{name:"Incorporar por foto, voz o texto",exact:true})
  assert(await unavailable.getByRole("button",{name:/Empezar a dictar/}).isDisabled())
  await unavailable.locator("[data-reader]").first().locator("summary").click()
  await unavailable.getByText(/No hay una voz española local disponible/).first().waitFor()
  await page.screenshot({path:`${out}/unavailable-390.png`})
  await page.goto(`${base}/cuidado/${f.circleA}/medicacion`)
  pass("Separate real server with blank provider config returns unavailable, keeps manual route; native missing Spanish voice is explicit")
  const first=input(),before=count(),ready=await data(await post(first))
  assert.equal(ready.state,"ready")
  assert.equal((await data(await post(first))).state,"ready");assert.equal(count(),before+1)
  assert.equal((await data(await post({...first,context:{...first.context,revision:1}}),409)).code,"operation_conflict")
  await data(await ctx.request.post(api,{data:first,headers:{Origin:"https://untrusted.invalid"}}),400)
  for(const [bytes,mime] of [[Buffer.from("corrupt"),"image/png"],[clear,"image/heic"],[clear,"application/pdf"],[Buffer.alloc(3*1024*1024+1),"image/png"]])await data(await post(input(),bytes,mime),415)
  assert.equal(count(),before+1)
  pass("Actual HTTP byte limits, corrupt/HEIC/PDF rejection before provider, no-store, origin, same-ID provider-once and conflict")
  scenario({delay:1200});let n=count();const cancelled=input(),pending=post(cancelled);await providerStarted(n)
  await data(await ctx.request.delete(api,{headers:{Origin:base},data:{operationId:cancelled.operationId}}))
  assert.equal((await data(await pending)).state,"cancelled")
  assert.equal((await data(await ctx.request.get(`${api}?operation=${cancelled.operationId}`))).result,null)
  for(const scenarioValue of [{invalid:true},{error:500}]){
    scenario(scenarioValue);const request=input(),before=count();assert.equal((await data(await post(request))).state,"error");assert.equal((await data(await post(request))).state,"error");assert.equal(count(),before+1)
  }
  scenario({delay:48000});const timed=input(),started=Date.now();n=count();assert.equal((await data(await post(timed))).state,"error");assert(Date.now()-started>=40000);assert.equal((await data(await post(timed))).state,"error");assert.equal(count(),n+1)
  pass("Actual cancellation and 45-second timeout, injected invalid/error provider; repeats never consume another call")
  scenario({})
  await page.getByRole("button",{name:"Desde foto, voz o texto",exact:true}).click()
  let intake=page.getByRole("region",{name:"Incorporar por foto, voz o texto",exact:true})
  await intake.getByLabel("Elegir una foto (JPEG/PNG)",{exact:true}).setInputFiles("docs/cuidador/evidence/cu-05/fixtures/clear.png")
  scenario({delay:1000});const startedResponse=page.waitForResponse(r=>r.url()===api&&r.request().method()==="POST",{timeout:3000}).catch(()=>null);
  await intake.getByRole("button",{name:"Extraer indicaciones de la foto",exact:true}).click()
  await intake.getByRole("button",{name:"Descartar foto",exact:true}).click()
  await startedResponse.catch(()=>null)
  assert.equal(await intake.getByRole("button",{name:"Revisar elemento 1",exact:true}).count(),0)
  assert((await page.evaluate(()=>window.edge)).revoked>0)
  scenario({})
  for(const permission of ["NotAllowedError","NotFoundError"]){
    await page.evaluate(p=>{window.edge.mic=p},permission)
    await intake.getByRole("button",{name:/Empezar a dictar/}).click()
    await intake.getByText(/No pudimos abrir el micrófono/).first().waitFor()
  }
  await page.evaluate(()=>{window.edge.mic="ok"})
  await intake.getByRole("button",{name:/Empezar a dictar/}).click()
  await intake.getByRole("button",{name:/Detener dictado/}).waitFor()
  await page.evaluate(()=>window.edge.tracks.at(-1).dispatchEvent(new Event("ended")))
  await intake.getByRole("button",{name:"Enviar audio a transcribir",exact:true}).waitFor()
  await intake.getByRole("button",{name:"Descartar dictado",exact:true}).click()
  await intake.getByRole("button",{name:/Empezar a dictar/}).click()
  await intake.getByRole("button",{name:/Detener dictado/}).waitFor()
  // Tras el diálogo de permiso se ignoran 1,5 s de cambios de visibilidad (HAL-17/21): la pestaña se oculta después.
  await page.waitForTimeout(1700)
  await page.evaluate(()=>{for(const [k,v] of [["hidden",true],["visibilityState","hidden"]])Object.defineProperty(document,k,{configurable:true,get:()=>v});document.dispatchEvent(new Event("visibilitychange"))})
  assert(await page.evaluate(()=>window.edge.tracks.every(t=>t.readyState==="ended")))
  await page.evaluate(()=>{for(const [k,v] of [["hidden",false],["visibilityState","visible"]])Object.defineProperty(document,k,{configurable:true,get:()=>v});document.dispatchEvent(new Event("visibilitychange"))})
  await page.waitForTimeout(400)
  assert.equal(await intake.getByRole("button",{name:/Detener dictado/}).count(),0)
  pass("Photo replacement revokes object URL and ignores late result; denied/missing mic, interrupted capture, hidden tab stops and never resumes")
  await page.reload();await page.getByRole("button",{name:"Desde foto, voz o texto",exact:true}).click()
  intake=page.getByRole("region",{name:"Incorporar por foto, voz o texto",exact:true})
  await intake.getByRole("button",{name:/Empezar a dictar/}).click()
  await intake.getByRole("button",{name:/Detener dictado/}).waitFor()
  await intake.getByRole("button",{name:"Enviar audio a transcribir",exact:true}).waitFor({timeout:65000})
  assert(await page.evaluate(()=>window.edge.tracks.every(t=>t.readyState==="ended")))
  await intake.getByRole("button",{name:"Descartar dictado",exact:true}).click()
  pass("60-second wall-clock capture limit releases actual browser tracks (injected audio, not physical microphone)")
  // Revalidation success must preserve active manual edit/focus.
  const text=intake.getByLabel("Texto recibido para interpretar",{exact:true})
  const handle=await text.elementHandle()
  await text.fill("Texto ficticio CU05 que conserva foco")
  await page.waitForTimeout(16000)
  assert(await handle.evaluate(el=>el.isConnected && document.activeElement===el))
  assert.equal(await handle.inputValue(),"Texto ficticio CU05 que conserva foco")
  scenario({delay:1400});const late=input();n=count();const response=post(late);await providerStarted(n)
  const revoked=await svc.rpc("care_admin_command",{p_actor:f.accounts.admin.id,p_command:{kind:"revoke_membership",operationId:randomUUID(),membershipId:f.carerMembershipId,reason:"Prueba CU05 tardía"}})
  assert.ifError(revoked.error);assert.equal(revoked.data.status,200)
  await data(await response,404);await data(await ctx.request.get(`${api}?operation=${late.operationId}`),404)
  pass("Successful polling preserves focused edit; real same-JWT revocation while processor runs denies result and never writes content")
  assert(!/cero coma cinco|Medicación Ficticia|Relato ficticio/.test(fs.readFileSync(process.env.CARE_ASSIST_SERVER_LOG||"docs/cuidador/evidence/cu-05/logs/server.log","utf8")))
  pass("Server logs contain no fictional health bodies/transcripts or provider payloads")
}catch(error){await page.screenshot({path:`${out}/failure.png`,fullPage:true});fs.writeFileSync(`${out}/failure.txt`,await page.locator("body").innerText());throw error}
finally{scenario({});await ctx.close();await browser.close()}
