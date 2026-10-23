// Real local Auth, APIs, PostgreSQL and SW lifecycle. Browser permission/subscription are doubles.
// No PushManager provider call: both methods are replaced before application code.
// Interfaz del rework (L7): avisos en su pantalla /cuidado/<círculo>/avisos, en dos pasos y con revisión en la misma pantalla.
import fs from "node:fs"
import assert from "node:assert/strict"
import {randomUUID} from "node:crypto"
import {spawnSync} from "node:child_process"
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||"/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs")
const s=JSON.parse(fs.readFileSync("/tmp/batagris-supabase-status.json","utf8")),f=JSON.parse(fs.readFileSync("/tmp/cu06-fixtures.json","utf8")),push=JSON.parse(fs.readFileSync("/tmp/cu06-push-config.json","utf8"))
assert.equal(s.API_URL,"http://127.0.0.1:55321")
const base="http://127.0.0.1:3125",out=process.env.CARE_EVIDENCE_OUT||"docs/cuidador/evidence/cu-06/browser",contexts=[],results=[],visual=[]
fs.mkdirSync(out,{recursive:true})
const pass=name=>{results.push(name);console.log("PASS",name);fs.writeFileSync(`${out}/results.json`,JSON.stringify({results,visual,browser:browser.version(),physical:false,subscription:"simulated; no real provider registration",serviceWorker:"real lifecycle and technical IndexedDB",external:false},null,2)+"\n")}
const browser=await chromium.launch({executablePath:"/usr/bin/chromium",headless:true,args:["--no-sandbox"]})
const api=(circle=f.circleA)=>`${base}/api/care/circles/${circle}/reminders`
async function body(r,status=200){assert.equal(r.status(),status,await r.text());assert.match(r.headers()["cache-control"]||"",/no-store/);return r.json()}
const avisos=(circle=f.circleA)=>`/cuidado/${circle}/avisos`
async function login(page,person,path=avisos()){
 await page.context().clearCookies({name:/^sb-/})
 await page.goto(`${base}/login?care=1&modo=ingresar${path.startsWith('/cuidado/avisos/')?'&next='+encodeURIComponent(path):''}`,{waitUntil:"networkidle"})
 await page.getByLabel("Tu email",{exact:true}).fill(person.email);await page.getByLabel("Contraseña",{exact:true}).fill(person.password)
 await page.getByRole("button",{name:"Ingresar",exact:true}).click();await page.waitForURL(u=>!u.pathname.startsWith("/login"),{timeout:60000})
 if(!path.startsWith('/cuidado/avisos/'))await page.goto(base+path)
}
async function context(person=f.accounts.owner,{permission="default",support=true,ios=false}={}){
 const ctx=await browser.newContext({viewport:{width:390,height:900},timezoneId:"Asia/Tokyo",...(ios?{userAgent:"Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile Safari/604.1"}:{})});contexts.push(ctx)
 await ctx.route("**/*",r=>["127.0.0.1","localhost"].includes(new URL(r.request().url()).hostname)?r.continue():r.abort())
 const subscription={...push.subscription,endpoint:push.subscription.endpoint+"_"+randomUUID()}
 await ctx.addInitScript(({permission,support,subscription})=>{
  window.cu06={permissions:0,subscribed:0,unsubscribed:0,said:[],stopped:0,hold:false}
  window.SpeechRecognition=window.webkitSpeechRecognition=class{constructor(){throw Error("Recognition forbidden")}}
  let utterance,timer
  Object.defineProperty(window,"SpeechSynthesisUtterance",{value:class{constructor(text){this.text=text}}})
  Object.defineProperty(window,"speechSynthesis",{value:{getVoices:()=>["es-AR","es-MX","es-ES"].map(lang=>({name:"Fixture "+lang,lang,localService:true})),addEventListener(){},removeEventListener(){},speak(u){utterance=u;window.cu06.said.push({text:u.text,lang:u.lang});timer=setTimeout(()=>{if(!window.cu06.hold)u.onend?.()},10)},cancel(){clearTimeout(timer);utterance=null;window.cu06.stopped++},pause(){clearTimeout(timer)},resume(){utterance?.onend?.()}}})
  if(!support){delete window.PushManager;return}
  Object.defineProperty(Notification,"permission",{get:()=>localStorage.getItem("cu06-permission")||permission})
  Notification.requestPermission=async()=>{window.cu06.permissions++;localStorage.setItem("cu06-permission","granted");return "granted"}
  const sub=()=>({...subscription,options:{applicationServerKey:null},toJSON:()=>subscription,unsubscribe:async()=>{window.cu06.unsubscribed++;localStorage.removeItem("cu06-subscription");return true}})
  PushManager.prototype.getSubscription=async()=>localStorage.getItem("cu06-subscription")?sub():null
  PushManager.prototype.subscribe=async()=>{window.cu06.subscribed++;localStorage.setItem("cu06-subscription","yes");return sub()}
 },{permission,support,subscription})
 const page=await ctx.newPage();await login(page,person)
 const panel=page.getByRole("region",{name:"Recordatorios personales",exact:true})
 await panel.getByRole("heading",{name:"Tus avisos",exact:true}).waitFor()
 return {ctx,page,panel}
}
const jobs=schedule=>Number(spawnSync("psql",["postgresql://postgres:postgres@127.0.0.1:55322/postgres","-X","-qAt","-v","ON_ERROR_STOP=1"],{input:`select count(*) from public.care_reminder_jobs where actor_id='${f.accounts.owner.id}' and schedule_id='${schedule}'`,encoding:"utf8"}).stdout.trim())
async function configure(panel,label){await panel.getByRole("button",{name:`Configurar avisos de ${label}`,exact:true}).click();await panel.getByText("Paso 1 de 2 · Qué recordar",{exact:true}).waitFor()}
async function chooseAgain(panel){const back=panel.getByRole("button",{name:"Volver a la lista",exact:true});if(await back.isVisible())await back.click();await panel.getByRole("heading",{name:"¿Qué querés recordar?",exact:true}).waitFor()}
async function snap(page,name){
 await page.addScriptTag({path:"node_modules/axe-core/axe.min.js"})
 const violations=await page.evaluate(async()=> (await axe.run(document,{runOnly:{type:"tag",values:["wcag2a","wcag2aa","wcag21aa","wcag22aa"]}})).violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)})))
 assert.deepEqual(violations,[],name+" accessibility")
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name+" horizontal overflow")
 await page.screenshot({path:`${out}/${name}.png`});visual.push({name,width:page.viewportSize().width,violations})
}
try{
 const anonymous=await browser.newContext();contexts.push(anonymous)
 const sw=await anonymous.request.get(base+"/care-sw.js");assert.equal(sw.status(),200);assert.match(sw.headers()["content-type"],/javascript/);assert.match(sw.headers()["cache-control"],/no-store/)
 assert.equal((await anonymous.request.get(base+"/care.webmanifest")).status(),200)
 assert.equal((await anonymous.request.post(base+"/api/care/reminder-worker",{data:{}})).status(),401)
 assert.equal((await anonymous.request.post(base+"/api/care/reminder-worker",{headers:{"x-care-worker-secret":push.workerSecret},data:{payload:"arbitrary"}})).status(),400)
 for(const invalid of [1,true,[]])assert.equal((await anonymous.request.post(base+"/api/care/reminder-worker",{headers:{"x-care-worker-secret":push.workerSecret,"content-type":"application/json"},data:JSON.stringify(invalid)})).status(),400)
 pass("Public static SW/manifest; private worker credential and arbitrary-payload rejection")
 const unsupported=await context(f.accounts.owner,{support:false});await unsupported.panel.getByText(/Este navegador no admite los avisos/).waitFor();assert(await unsupported.panel.getByRole("button",{name:"Activar avisos en este dispositivo",exact:true}).isDisabled());await unsupported.ctx.close()
 const ios=await context(f.accounts.owner,{ios:true});await ios.panel.getByText(/agregá BataGris a la pantalla de inicio/).waitFor();await ios.ctx.close()
 const denied=await context(f.accounts.owner,{permission:"denied"});assert(await denied.panel.getByRole("button",{name:"Activar avisos en este dispositivo",exact:true}).isDisabled());assert.equal(await denied.page.evaluate(()=>window.cu06.permissions),0);await denied.ctx.close()
 pass("Unsupported browser, iOS installation requirement and denied permission do not request permission or block manual care")
 const a=await context(),{ctx,page,panel}=a
 assert.equal(await page.evaluate(()=>window.cu06.permissions),0)
 await panel.getByLabel("Nombre de este dispositivo").fill("Teléfono de prueba")
 // First server save fails, then a committed response is lost. Repeat preserves operationId.
 let failed=false,lost=false;const operations=[]
 await ctx.route("**/api/care/devices",async route=>{
  if(route.request().method()!=="POST")return route.continue()
  operations.push(route.request().postDataJSON().operationId)
  if(!failed){failed=true;return route.fulfill({status:503,contentType:"application/json",body:JSON.stringify({error:"Fallo local simulado"})})}
  if(!lost){lost=true;await route.fetch();return route.abort()}
  return route.continue()
 })
 await panel.getByRole("button",{name:"Activar avisos en este dispositivo",exact:true}).click()
 await panel.getByText(/La suscripción existe, pero falta comprobar/).waitFor()
 assert(!(await body(await ctx.request.get(api()))).currentDevice)
 await panel.getByRole("button",{name:"Comprobar o reintentar vinculación",exact:true}).click()
 await panel.getByRole("button",{name:"Comprobar o reintentar vinculación",exact:true}).waitFor({state:"visible"})
 await page.waitForTimeout(300)
 await panel.getByRole("button",{name:"Comprobar o reintentar vinculación",exact:true}).click()
 await panel.getByText(/Dispositivo vinculado y comprobado/).waitFor()
 assert.equal(new Set(operations).size,1);assert.equal(await page.evaluate(()=>window.cu06.permissions),1);assert.equal(await page.evaluate(()=>window.cu06.subscribed),1)
 await ctx.unroute("**/api/care/devices")
 let overview=await body(await ctx.request.get(api())),device=overview.currentDevice
 assert(device);assert.equal(overview.jobs.length,0);assert.equal(overview.preferences.length,0)
 assert.equal((await ctx.request.post(base+"/api/care/devices",{headers:{Origin:base},data:{operationId:randomUUID(),consent:true,name:"Ataque",subscription:{...push.subscription,endpoint:"http://169.254.169.254/latest"}}})).status(),400)
 pass("Explicit gesture; subscription save failure stays inactive; lost committed response retries same operation; no selections means no jobs; SSRF blocked")
 await panel.getByRole("button",{name:"Habilitar mis avisos",exact:true}).click();await panel.getByRole("button",{name:"Pausar todos mis avisos",exact:true}).waitFor()
 await panel.getByRole("button",{name:"Habilitar este paciente",exact:true}).click();await panel.getByRole("button",{name:"Pausar este paciente",exact:true}).waitFor()
 assert.equal((await body(await ctx.request.get(api(f.circleB)))).patient.enabled,false)
 await configure(panel,f.schedules[0].label)
 await panel.getByLabel("Quiero recordar esta organización").check()
 await panel.getByLabel("Hora de aviso para Mañana").fill("08:15");await panel.getByLabel("Hora de aviso para Noche").fill("21:30")
 const timeField=panel.getByLabel("Hora de aviso para Noche");await timeField.focus()
 await page.waitForTimeout(16000);assert.equal(await timeField.inputValue(),"21:30");assert(await timeField.evaluate(el=>el===document.activeElement))
 await panel.getByRole("button",{name:"Siguiente: dispositivos",exact:true}).click()
 assert(await panel.getByRole("button",{name:"Revisar próximos avisos",exact:true}).isDisabled(),"Sin dispositivo elegido no se revisa")
 await panel.getByRole("checkbox",{name:/^Teléfono de prueba/}).check()
 await panel.getByRole("button",{name:"Revisar próximos avisos",exact:true}).click()
 const dialog=panel.getByText("Próximos avisos",{exact:true}).locator("xpath=..");await dialog.waitFor()
 await dialog.getByText(/hora de Argentina · Tucumán/).waitFor()
 assert((await dialog.innerText()).includes("8:15"));assert((await dialog.innerText()) .match(/21:30|9:30/))
 for(const width of [320,390,1440]){await page.setViewportSize({width,height:900});await dialog.scrollIntoViewIfNeeded();await snap(page,`review-${width}`)}
 await page.setViewportSize({width:390,height:900})
 await panel.getByRole("button",{name:"Volver a qué recordar",exact:true}).click();await dialog.waitFor({state:"hidden"});assert.equal((await body(await ctx.request.get(api()))).preferences.length,0)
 await panel.getByRole("button",{name:"Siguiente: dispositivos",exact:true}).click();await panel.getByRole("button",{name:"Revisar próximos avisos",exact:true}).click();await dialog.getByLabel("Revisé paciente, organización, zona y dispositivos.").check()
 let lostPreference=false;const preferenceOperations=[]
 await ctx.route(`**/api/care/circles/${f.circleA}/reminders`,async route=>{
  if(route.request().method()!=="POST"||route.request().postDataJSON().action!=="selection")return route.continue()
  preferenceOperations.push(route.request().postDataJSON().operationId)
  if(!lostPreference){lostPreference=true;await route.fetch();return route.abort()}
  return route.continue()
 })
 await panel.getByRole("button",{name:"Confirmar avisos",exact:true}).click()
 await panel.getByRole("button",{name:"Comprobar o reintentar el mismo pedido",exact:true}).click();await panel.getByRole("button",{name:"Comprobar o reintentar el mismo pedido",exact:true}).waitFor({state:"hidden"})
 assert.equal(new Set(preferenceOperations).size,1);await ctx.unroute(`**/api/care/circles/${f.circleA}/reminders`)

 overview=await body(await ctx.request.get(api()));assert.equal(overview.preferences[0].devices[0],device);assert.deepEqual(overview.preferences[0].times,["08:15","21:30"])
 // El programador corre cada minuto en punto: se espera su pasada real antes de cambiar dispositivos.
 for(let i=0;i<50&&!jobs(f.schedules[0].id);i++)await page.waitForTimeout(2000)
 assert(jobs(f.schedules[0].id),"Actual periodic cron materializes the selected organization")
 pass("Patient isolation, explicit no-hour preferences in original zone, 15-second polling preserves form/focus, no review without a device, review at 320/390/1440, going back never saves; the real cron materializes the selection")
 // A second tab's edit must conflict with the version first loaded in the form.
 await chooseAgain(panel);await configure(panel,f.schedules[0].label)
 const pref=overview.preferences[0]
 await body(await ctx.request.post(api(),{headers:{Origin:base},data:{action:"selection",operationId:randomUUID(),expectedVersion:pref.version,reviewed:true,selection:{scheduleId:pref.scheduleId,enabled:true,times:["09:15","21:30"],devices:[device]}}}))
 await page.waitForTimeout(16000)
 await panel.getByRole("button",{name:"Siguiente: dispositivos",exact:true}).click();await panel.getByRole("button",{name:"Revisar próximos avisos",exact:true}).click();await dialog.getByLabel("Revisé paciente, organización, zona y dispositivos.").check();await panel.getByRole("button",{name:"Confirmar avisos",exact:true}).click()
 await panel.getByText(/La configuración cambió en otra pestaña/).waitFor();assert.deepEqual((await body(await ctx.request.get(api()))).preferences[0].times,["09:15","21:30"])
 await panel.getByRole("button",{name:"Descartar esta edición y volver a elegir la organización",exact:true}).click();await panel.getByRole("heading",{name:"¿Qué querés recordar?",exact:true}).waitFor()
 await configure(panel,f.schedules[0].label);assert.equal(await panel.getByLabel("Hora de aviso para Mañana").inputValue(),"09:15")
 pass("Stale preference form after polling conflicts instead of silently overwriting another tab")
 await page.setViewportSize({width:390,height:900});await panel.scrollIntoViewIfNeeded()
 for(const locale of ["es-MX","es-ES","es-AR"]){
  await page.getByText("Voz e idioma",{exact:true}).click();const saved=page.waitForResponse(r=>r.url().endsWith("/api/care/preferences")&&r.request().method()==="PUT");await page.getByLabel("Idioma de la asistencia",{exact:true}).selectOption(locale);await saved;await page.waitForFunction(v=>document.querySelector('[aria-label="Idioma de la asistencia"]').value===v,locale)
  const guide=panel.locator("details").filter({hasText:"Cómo funcionan los avisos"});if(!(await guide.evaluate(d=>d.open)))await guide.locator("summary").first().click()
  await guide.getByRole("button",{name:"Escuchar cómo funcionan los avisos",exact:true}).click();await page.waitForFunction(v=>window.cu06.said.some(x=>x.lang===v),locale)
  assert((await page.evaluate(()=>window.cu06.said)).some(x=>x.lang===locale))
  await page.getByText("Voz e idioma",{exact:true}).click()
 }
 assert.equal((await page.evaluate(()=>caches.keys())).length,0)
 for(const width of [320,390,1440]){await page.setViewportSize({width,height:900});await panel.scrollIntoViewIfNeeded();await snap(page,`settings-${width}`)}
 pass("Shared AR/MX/ES preference and local voice reader; no health caches; responsive settings and axe checks")
 const second=await context();await second.panel.getByLabel("Nombre de este dispositivo").fill("Computadora de prueba");await second.panel.getByRole("button",{name:"Activar avisos en este dispositivo",exact:true}).click();await second.panel.getByText(/Dispositivo vinculado y comprobado/).waitFor()
 const other=(await body(await second.ctx.request.get(api()))).currentDevice
 assert.notEqual(device,other)
 // Offline logout: local state stops but remote confirmation is explicitly absent.
 await page.setViewportSize({width:390,height:900});await ctx.setOffline(true);await page.getByRole("button",{name:"Más",exact:true}).click();await page.getByRole("dialog").getByRole("button",{name:"Salir",exact:true}).click();await page.getByRole("alertdialog").getByRole("button",{name:"Cerrar sesión",exact:true}).click()
 await page.getByRole("alert").filter({hasText:/No se comprobó la baja remota/}).waitFor()
 assert.equal(await page.evaluate(()=>localStorage.getItem("cu06-subscription")),null)
 await ctx.setOffline(false)
 assert((await body(await second.ctx.request.get(api()))).devices.find(d=>d.id===device).enabled)
 await page.getByRole("button",{name:"Reintentar cierre de sesión",exact:true}).click();await page.waitForURL(u=>u.pathname.startsWith("/login"))
 overview=await body(await second.ctx.request.get(api()));assert(!overview.devices.find(d=>d.id===device).enabled);assert(overview.devices.find(d=>d.id===other).enabled)
 pass("Two own devices; offline logout stops local subscription and reports remote uncertainty; retry detaches only this browser")
 // Login into another account in the same browser never transfers the original subscription.
 await login(second.page,f.accounts.doctor)
 const doctorPanel=second.page.getByRole("region",{name:"Recordatorios personales",exact:true});await doctorPanel.getByRole("heading",{name:"Tus avisos",exact:true}).waitFor()
 assert.equal((await body(await second.ctx.request.get(api()))).devices.length,0)
 assert.equal((await body(await second.ctx.request.get(api()))).currentDevice,null)
 await doctorPanel.getByLabel("Nombre de este dispositivo").fill("Compartido médico y cuidado");await doctorPanel.getByRole("button",{name:"Activar avisos en este dispositivo",exact:true}).click();await doctorPanel.getByText(/Dispositivo vinculado y comprobado/).waitFor()
 const doctorDevice=(await body(await second.ctx.request.get(api()))).currentDevice
 assert.notEqual(doctorDevice,other)
 pass("Two accounts sharing one browser: atomic previous binding deactivation, explicit new activation and no inherited selections")
 // Prepare an actual derived notice and test login return/authorization (no external send).
 const sql=input=>{const r=spawnSync("psql",["postgresql://postgres:postgres@127.0.0.1:55322/postgres","-X","-qAt","-v","ON_ERROR_STOP=1"],{input,encoding:"utf8"});assert.equal(r.status,0,r.stderr);return r.stdout.trim()}
 const notice=sql(`select id from public.care_reminder_jobs where actor_id='${f.accounts.owner.id}' and schedule_id='${f.schedules[0].id}' order by due_at limit 1`)
 assert(notice,"Actual periodic cron materializes the selected organization")
 await login(page,f.accounts.owner,`/cuidado/avisos/${notice}`);assert.equal(new URL(page.url()).pathname,`/cuidado/avisos/${notice}`)
 await page.getByRole("heading",{level:1,name:"Recordatorio",exact:true}).waitFor();await page.getByRole("link",{name:"Ver en Hábitos y avisos",exact:true}).waitFor()
 assert.equal(await page.evaluate(()=>window.cu06.said.length),0,"Opening never speaks automatically")
 const original=await body(await ctx.request.post(`${base}/api/care/reminders/${notice}`,{headers:{Origin:base},data:{}}))
 const secondOpen=await body(await ctx.request.post(`${base}/api/care/reminders/${notice}`,{headers:{Origin:base},data:{}}));assert.equal(original.key,secondOpen.key)
 await body(await second.ctx.request.post(`${base}/api/care/reminders/${notice}`,{headers:{Origin:base},data:{}}),404)
 const altered=await anonymous.request.get(`${base}/login?care=1&next=${encodeURIComponent('https://example.invalid/pwn')}`);assert.equal(altered.status(),200);assert(!(await altered.text()).includes('value="https://example.invalid/pwn"'))
 await page.getByRole("link",{name:"Ver en Hábitos y avisos",exact:true}).click();await page.waitForURL(u=>u.pathname===`/cuidado/${f.circleA}/habitos`)
 assert.equal(new URL(page.url()).searchParams.get("schedule"),f.schedules[0].id)
 pass("Actual cron creates derived notices; expired session returns after login to exact occasion; wrong account is denied; repeated opens and adulterated return stay bounded")
 // Late response after patient switch cannot install the old context.
 let release;const gate=new Promise(r=>{release=r})
 await ctx.route(`**/api/care/circles/${f.circleA}/reminders`,async route=>{if(route.request().method()==="GET"){await gate;return route.continue()}return route.continue()})
 await page.goto(base+avisos());await page.getByRole("heading",{level:1,name:/^Avisos de /}).waitFor();await page.goto(base+avisos(f.circleB));release();await page.getByRole("heading",{name:"Tus avisos",exact:true}).waitFor();await page.waitForTimeout(500)
 assert(!(await page.locator("body").innerText()).includes("Organización CU06 sin hora"))
 pass("Late response discarded after patient change; previous patient's reminder form does not reappear")
 fs.writeFileSync(`${out}/accessibility.json`,JSON.stringify(visual,null,2)+"\n")
} catch(e){
 for(let i=0;i<contexts.length;i++){try{const p=contexts[i].pages()[0];if(p){await p.screenshot({path:`${out}/failure-${i}.png`,fullPage:true});fs.writeFileSync(`${out}/failure-${i}.txt`,await p.locator("body").innerText())}}catch{}}
 throw e
} finally {await browser.close()}
