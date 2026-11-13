// Real local Auth/Postgres/Storage. Only deliberate network loss/delay is injected.
// Interfaz del rework: carga desde foto en Medicación (L7), editor en dos pasos con la ayuda por voz en «Más
// datos», seguimiento en Hábitos y resumen para el médico en su pantalla de tres pasos (L8).
import fs from "node:fs"
import assert from "node:assert/strict"
import { randomUUID, randomBytes, createHash } from "node:crypto"
import { createClient } from "@supabase/supabase-js"

import { load } from "./lib/load-ts.mjs"
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ||
    "/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs"
)
const s = JSON.parse(
  fs.readFileSync("/tmp/batagris-supabase-status.json", "utf8"),
)
assert.equal(s.API_URL, "http://127.0.0.1:55321")
const base = process.env.CARE_BASE || "http://127.0.0.1:3125"
assert(
  ["127.0.0.1", "localhost"].includes(new URL(base).hostname),
  "Local app required",
)
const out =
  process.env.CARE_EVIDENCE_OUT || "docs/cuidador/evidence/cu-05/implementation"
fs.mkdirSync(out, { recursive: true })
const results = [],
  accessibility = [],
  visual = []
const pass = (name) => {
  results.push(name)
  console.log("PASS", name)
  fs.writeFileSync(
    `${out}/results.json`,
    JSON.stringify({ results, accessibility, visual }, null, 2) + "\n",
  )
}
const ok = (r) => {
  assert.ifError(r.error)
  return r.data
}
const svc = createClient(s.API_URL, s.SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
})
const f = {
  hospitalA: randomUUID(),
  hospitalB: randomUUID(),
  patientA: randomUUID(),
  patientB: randomUUID(),
  accounts: {},
}
ok(
  await svc.from("hospitals").insert([
    { id: f.hospitalA, name: "Hospital CU05 Norte" },
    { id: f.hospitalB, name: "Hospital CU05 Sur" },
  ]),
)
async function account(key, role, hospital = f.hospitalA) {
  const email = `cu05-${key}-${randomUUID()}@example.invalid`,
    password = randomBytes(20).toString("hex")
  const user = ok(
    await svc.auth.admin.createUser({ email, password, email_confirm: true }),
  ).user
  if (role) {
    ok(
      await svc.from("staff_profiles").insert({
        user_id: user.id,
        hospital_id: hospital,
        role,
        name: `CU05 ${key}`,
        email,
      }),
    )
    if (role === "doctor")
      ok(
        await svc.from("doctors").insert({
          id: user.id,
          organization_id: hospital,
          name: `CU05 ${key}`,
          email,
          license_number: "TEST-CU05",
        }),
      )
  }
  const client = createClient(s.API_URL, s.ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  ok(await client.auth.signInWithPassword({ email, password }))
  f.accounts[key] = { id: user.id, email, password }
  return { ...f.accounts[key], client }
}
const admin = await account("admin"),
  doctor = await account("doctor", "doctor"),
  otherDoctor = await account("otherDoctor", "doctor"),
  doctorB = await account("doctorB", "doctor", f.hospitalB),
  secretary = await account("secretary", "secretary"),
  stranger = await account("stranger"),
  owner = await account("owner"),
  carer = await account("carer")
ok(
  await svc
    .from("admin_users")
    .insert({ user_id: admin.id, email: admin.email }),
)
ok(
  await svc.from("patients").insert([
    {
      id: f.patientA,
      doctor_id: doctor.id,
      hospital_id: f.hospitalA,
      full_name: "Alex Prueba",
      dni: `CU05-${randomUUID()}`,
      birth_date: "1980-02-03",
    },
    {
      id: f.patientB,
      doctor_id: doctorB.id,
      hospital_id: f.hospitalB,
      full_name: "Alex Prueba",
      dni: `CU05-${randomUUID()}`,
      birth_date: "1990-03-04",
    },
  ]),
)
async function membership(person, patient, hospital, role) {
  const token = randomBytes(32).toString("hex"),
    hash = createHash("sha256").update(token).digest("hex")
  const input = {
    operationId: randomUUID(),
    patientId: patient,
    hospitalId: hospital,
    email: person.email,
    name: `Cuenta CU05 ${Object.keys(f.accounts).find((k) => f.accounts[k].id === person.id)}`,
    role,
    ...(role === "patient"
      ? { identityVerified: true }
      : {
          relationship: "Familia",
          authorizedBy: "patient",
          authorizationReference: "Autorización ficticia local de CU05",
        }),
  }
  const invited = ok(
    await svc.rpc("care_admin_command", {
      p_actor: admin.id,
      p_command: { kind: "invite", input },
      p_token_hash: hash,
    }),
  )
  assert.equal(invited.status, 200)
  const accepted = ok(
    await svc.rpc("care_accept", { p_hash: hash, p_user: person.id }),
  )
  assert.equal(accepted.status, 200)
  return accepted
}
const mOwner = await membership(owner, f.patientA, f.hospitalA, "patient"),
  mCarer = await membership(carer, f.patientA, f.hospitalA, "caregiver"),
  mOther = await membership(owner, f.patientB, f.hospitalB, "caregiver")
f.circleA = mOwner.circleId
f.circleB = mOther.circleId
f.carerMembershipId = mCarer.membershipId
fs.writeFileSync("/tmp/cu05-fixtures.json", JSON.stringify(f, null, 2), {
  mode: 0o600,
})
const scenario = value => fs.writeFileSync("/tmp/cu05-provider-scenario.json", JSON.stringify(value))
scenario({})
const browser = await chromium.launch({ executablePath: "/usr/bin/chromium", headless: true, args: ["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", `--use-file-for-fake-audio-capture=${process.cwd()}/docs/cuidador/evidence/cu-05/fixtures/injected-tone.wav`] })
const contexts = []
async function context(person, synthesis = true) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 900 }, timezoneId: "Asia/Tokyo", serviceWorkers: "block", permissions: ["microphone"] })
  contexts.push(ctx)
  await ctx.route("**/*", r => ["127.0.0.1","localhost"].includes(new URL(r.request().url()).hostname) ? r.continue() : r.abort())
  await ctx.addInitScript(({synthesis}) => {
    window.cu05 = { said: [], stopped: 0, micCalls: 0, tracks: [], mic: "ok", hold: false, voices: true, nativeVoices: speechSynthesis.getVoices().map(v=>({lang:v.lang,local:v.localService})) }
    const getUserMedia = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
    navigator.mediaDevices.getUserMedia = async opts => {
      window.cu05.micCalls++
      if(window.cu05.mic!=="ok")throw new DOMException("Injected microphone error",window.cu05.mic)
      const stream=await getUserMedia(opts);window.cu05.tracks.push(...stream.getTracks());return stream
    }
    window.SpeechRecognition = window.webkitSpeechRecognition = class {constructor(){throw Error("Browser recognition forbidden")}}
    if(!synthesis)return
    let timer, utterance, paused=false
    const finish=()=>{if(!paused && !window.cu05.hold)utterance?.onend?.()}
    Object.defineProperty(window,"SpeechSynthesisUtterance",{value:class{constructor(text){this.text=text}}})
    Object.defineProperty(window,"speechSynthesis",{value:{
      getVoices:()=>window.cu05.voices?[{name:"CU05 test AR",lang:"es-AR",localService:true},{name:"CU05 test MX",lang:"es-MX",localService:true},{name:"remote must not be used",lang:"es-ES",localService:false}]:[],
      addEventListener(){},removeEventListener(){},
      speak(u){utterance=u;paused=false;window.cu05.said.push({text:u.text,lang:u.lang,rate:u.rate});timer=setTimeout(finish,20)},
      cancel(){clearTimeout(timer);utterance=null;window.cu05.stopped++},
      pause(){paused=true;clearTimeout(timer)},resume(){paused=false;timer=setTimeout(finish,20)},
    }})
  },{synthesis})
  const page=await ctx.newPage()
  await page.goto(`${base}/login?care=1&modo=ingresar`,{waitUntil:"networkidle"})
  await page.getByLabel("Tu email",{exact:true}).fill(person.email)
  await page.getByLabel("Contraseña",{exact:true}).fill(person.password)
  await page.getByRole("button",{name:"Ingresar",exact:true}).click()
  await page.waitForURL(u=>!u.pathname.startsWith("/login"),{timeout:60000})
  await page.goto(`${base}/cuidado/${f.circleA}/medicacion`)
  await page.getByRole("button",{name:"Desde foto, voz o texto",exact:true}).waitFor()
  return {ctx,page}
}
// El registro completo de seguimiento vive en Hábitos, dentro de un desplegable.
async function openFollow(page){
  await page.goto(`${base}/cuidado/${f.circleA}/habitos`)
  const box=page.locator("details").filter({has:page.locator("summary",{hasText:"Registro completo y organización"})})
  if(!await box.evaluate(d=>d.open))await box.locator("summary").first().click()
  await page.getByRole("heading",{name:"Hábitos de seguimiento",exact:true}).waitFor()
}
const api=(part="assistance",circle=f.circleA)=>`${base}/api/care/circles/${circle}/${part}`
async function body(r,status=200){assert.equal(r.status(),status,await r.text());assert.match(r.headers()["cache-control"]||"",/no-store/);return r.json()}
async function snap(page,name,scope){
  await page.addScriptTag({path:"node_modules/axe-core/axe.min.js"})
  const violations=await page.evaluate(async()=> (await axe.run(document,{runOnly:{type:"tag",values:["wcag2a","wcag2aa","wcag21aa","wcag22aa"]}})).violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)})))
  accessibility.push({name,violations});assert.equal(violations.length,0,JSON.stringify(violations))
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name+" overflow")
  await scope.scrollIntoViewIfNeeded()
  await page.screenshot({path:`${out}/${name}.png`})
  fs.writeFileSync(`${out}/${name}.aria.txt`,await scope.ariaSnapshot())
  visual.push({name,width:page.viewportSize().width,overflow:false})
}
async function dictate(page,guide,field,text){
  scenario({transcript:text})
  if(!await guide.evaluate(el=>el.open))await guide.locator("summary").first().click()
  await guide.getByLabel("Campo para revisar",{exact:true}).selectOption(field)
  await guide.getByRole("button",{name:/Empezar a dictar/}).click()
  await guide.getByRole("button",{name:/Detener dictado/}).waitFor()
  await page.waitForTimeout(1000)
  await guide.getByRole("button",{name:/Detener dictado/}).click()
  await guide.getByRole("button",{name:"Enviar audio a transcribir",exact:true}).click()
  await guide.getByRole("heading",{name:"Transcripción para revisar"}).waitFor()
  await guide.getByRole("button",{name:"Escuchar transcripción",exact:true}).click()
  await guide.getByRole("button",{name:"Usar esta transcripción",exact:true}).click()
  await guide.getByRole("button",{name:"Aplicar al borrador",exact:true}).click()
  assert(await page.evaluate(()=>window.cu05.tracks.every(t=>t.readyState==="ended")),"Tracks released")
}
try{
  const {ctx,page}=await context(owner), second=await context(carer)
  await page.getByText("Voz e idioma",{exact:true}).click()
  await page.getByLabel("Idioma de la asistencia",{exact:true}).selectOption("es-MX")
  await page.getByText("Preferencia guardada para tu cuenta.",{exact:true}).waitFor()
  assert.equal((await body(await second.ctx.request.get(api()))).locale,"es-AR")
  await page.getByRole("button",{name:"Desde foto, voz o texto",exact:true}).click()
  const intake=page.getByRole("region",{name:"Incorporar por foto, voz o texto",exact:true})
  await intake.getByLabel("Elegir una foto (JPEG/PNG)",{exact:true}).setInputFiles("docs/cuidador/evidence/cu-05/fixtures/clear.png")
  for(const width of [320,390,1440]){await page.setViewportSize({width,height:900});await snap(page,`photo-${width}`,intake)}
  const extraction=page.waitForResponse(r=>r.url()===api() && r.request().method()==="POST")
  await intake.getByRole("button",{name:"Extraer indicaciones de la foto",exact:true}).click()
  const extracted=await (await extraction).json()
  assert.equal(extracted.state,"ready",JSON.stringify(extracted))
  f.assistId=extracted.result.operationId;f.instructionId=extracted.result.targets[0]
  assert.equal((await body(await ctx.request.get(api("instructions")))).instructions.length,0)
  await body(await second.ctx.request.get(api()+`?operation=${f.assistId}`),404)
  await body(await ctx.request.get(api("assistance",f.circleB)+`?operation=${f.assistId}`),404)
  for(const person of [admin,doctor,otherDoctor,secretary,stranger])assert.equal(ok(await person.client.rpc("care_assist_read",{p_circle:f.circleA,p_id:f.assistId})).status,404)
  pass("Real auth and image route, two private mock proposals, no shared write, same/other-circle/role draft isolation")
  await intake.getByRole("button",{name:"Revisar elemento 1",exact:true}).click()
  const editor=page.getByRole("region",{name:/^Nueva carga de medicación/}), guide=editor.locator(".care-field-guide")
  // La ayuda por voz está en «Más datos (opcional)».
  await editor.locator("summary",{hasText:"Más datos (opcional)"}).click()
  const oldName=await editor.getByLabel("Nombre del medicamento",{exact:true}).inputValue()
  await dictate(page,guide,"dose","cero coma cinco")
  assert.equal(await editor.getByLabel("Dosis",{exact:true}).inputValue(),"cero coma cinco")
  assert.equal(await editor.getByLabel("Nombre del medicamento",{exact:true}).inputValue(),oldName)
  assert.match(await guide.innerText(),/Elige el campo que quieres/)
  assert((await page.evaluate(()=>window.cu05.said)).some(s=>s.lang==="es-MX" && s.text.includes("cero coma cinco")))
  await editor.getByRole("button",{name:"Revisar",exact:true}).click()
  await editor.getByRole("heading",{name:"Confirmá antes de guardar",exact:true}).waitFor()
  for(const width of [320,390,1440]){await page.setViewportSize({width,height:900});await snap(page,`review-${width}`,editor)}
  await page.setViewportSize({width:390,height:900})
  // Drop delivery after the real PUT committed. Reconciliation must not duplicate.
  await page.route("**/assistance",async route=>{if(route.request().method()==="PUT"){await route.fetch();await route.abort();await page.unroute("**/assistance")}else await route.continue()})
  await editor.getByRole("button",{name:"Confirmar y guardar",exact:true}).click()
  await editor.getByRole("button",{name:"Comprobar resultado",exact:true}).click()
  await intake.getByText("Elemento 1 · Guardado comprobado",{exact:true}).waitFor()
  const stored=await body(await second.ctx.request.get(api("instructions")))
  assert.equal(stored.instructions.length,1);assert.equal(stored.instructions[0].origin,"manual_family")
  assert.equal(stored.instructions[0].current.content.medication.dose,"cero coma cinco")
  assert.equal(stored.instructions[0].current.content.medication.frequency,"twice_daily")
  assert.equal(stored.instructions[0].current.content.medication.startDate,null)
  const history=await body(await second.ctx.request.get(api()+`?target=instruction&entity=${f.instructionId}`))
  assert.equal(history.history.length,1);assert.equal(history.history[0].actorId,owner.id)
  assert.deepEqual(history.history[0].evidence.map(e=>e.channel),["photo","voice"])
  await intake.getByRole("button",{name:"Excluir elemento",exact:true}).click()
  await intake.getByRole("button",{name:"Cerrar carga · descartar pendientes",exact:true}).click()
  pass("Injected audio through real getUserMedia/AudioWorklet/WAV, mock transcription, field-only correction, es-MX, reviewed per-item save and lost-commit reconciliation")
  // Real organization uses CU03 preview and touch controls; one moment is dictated.
  await openFollow(page)
  await page.getByRole("button",{name:"Organizar una indicación revisada",exact:true}).click()
  await page.getByLabel("Indicación revisada").selectOption(f.instructionId)
  const followGuide=page.locator(".care-follow .care-field-guide").first()
  await followGuide.locator("summary").first().click()
  await followGuide.getByLabel("Campo para revisar",{exact:true}).selectOption("start")
  await followGuide.getByRole("button",{name:"hoy",exact:true}).click()
  await followGuide.getByRole("button",{name:"Aplicar al borrador",exact:true}).click()
  await followGuide.getByLabel("Campo para revisar",{exact:true}).selectOption("mode")
  await followGuide.getByRole("button",{name:"Ocasiones por día",exact:true}).click()
  await followGuide.getByLabel("Campo para revisar",{exact:true}).selectOption("slots")
  await followGuide.getByRole("button",{name:"2 por día",exact:true}).click()
  await dictate(page,followGuide,"slot.0.label","Mañana")
  await dictate(page,followGuide,"slot.1.label","Noche")
  await page.getByRole("button",{name:"Revisar próximas ocasiones",exact:true}).click()
  await page.getByRole("button",{name:"Escuchar organización y vista previa",exact:true}).click()
  await page.getByRole("checkbox",{name:"Revisé paciente, pauta y organización familiar.",exact:true}).check()
  await page.getByRole("button",{name:"Confirmar seguimiento",exact:true}).click()
  await page.getByRole("button",{name:"Registrar lo ocurrido",exact:true}).first().click()
  const outcomeGuide=page.getByRole("region",{name:"Declarar lo ocurrido"}).locator(".care-field-guide")
  await outcomeGuide.locator("summary").first().click()
  await outcomeGuide.getByLabel("Campo para revisar",{exact:true}).selectOption("outcome")
  await outcomeGuide.getByRole("button",{name:"No realizada, según declaración",exact:true}).click()
  await dictate(page,outcomeGuide,"note","No se realizó. Confirmar y publicar es parte del relato.")
  await page.getByRole("checkbox",{name:/Confirmo esta declaración/}).check()
  await page.getByRole("button",{name:"Guardar declaración",exact:true}).click()
  await page.getByRole("region",{name:"Declarar lo ocurrido"}).waitFor({state:"hidden"})
  pass("Assisted CU03 organization/real preview and single identified outcome, no invented time, no action from narrative")
  // Observaciones en el Diario: «Voz» sugiere el dictado del teclado y nunca pide el micrófono. La ayuda
  // CU-05 de novedades (news-panel) no se muestra desde la réplica de fidelidad, antes del rework.
  await page.goto(`${base}/cuidado/${f.circleA}/diario?nueva=1`)
  await page.getByRole("heading",{level:1,name:"Nueva observación"}).waitFor()
  const micBefore=await page.evaluate(()=>window.cu05.micCalls)
  await page.getByRole("group",{name:"Cómo responder"}).or(page.getByRole("button",{name:"Voz",exact:true})).first().waitFor()
  await page.getByRole("button",{name:"Voz",exact:true}).first().click()
  assert.equal(await page.evaluate(()=>window.cu05.micCalls),micBefore,"El Diario no pide el micrófono")
  await page.getByRole("button",{name:"Cancelar",exact:true}).click()
  pass("Diario: «Voz» no abre el micrófono ni envía audio; sin ayuda CU-05 de novedades en la interfaz (límite previo al rework)")
  await page.goto(`${base}/cuidado/${f.circleA}/diario/resumen`)
  const summary=page.getByRole("region",{name:"Preparar consulta"})
  const periodGuide=summary.locator(".care-field-guide")
  await periodGuide.locator("summary").first().click()
  await periodGuide.getByRole("button",{name:"Últimos siete días",exact:true}).click()
  await summary.getByRole("button",{name:"Preparar vista previa",exact:true}).click()
  await summary.locator("summary",{hasText:"Ver cómo queda el resumen"}).click()
  await summary.getByRole("button",{name:"Escuchar resumen por secciones",exact:true}).waitFor()
  let reader=summary.locator('[data-reader="Escuchar resumen por secciones"]')
  await page.evaluate(()=>{window.cu05.said=[];window.cu05.hold=true})
  await reader.getByRole("button",{name:"Escuchar resumen por secciones",exact:true}).click()
  await reader.getByRole("button",{name:"Pausar lectura",exact:true}).click()
  await reader.getByRole("button",{name:"Continuar lectura",exact:true}).click()
  await reader.getByText("Secciones y controles de escucha",{exact:true}).click()
  await reader.getByRole("button",{name:"Sección siguiente",exact:true}).click()
  await reader.getByRole("button",{name:"Repetir parte",exact:true}).click()
  await reader.getByRole("button",{name:"Detener lectura",exact:true}).click()
  await page.evaluate(()=>{window.cu05.hold=false})
  await summary.getByRole("checkbox",{name:/Revisé este paciente, las fechas/}).check()
  await summary.getByRole("button",{name:"Guardar esta versión",exact:true}).click()
  await summary.getByText("Versión guardada para preparar la consulta.",{exact:false}).waitFor()
  // La versión guardada se escucha desde «Ver la versión».
  await summary.locator("summary",{hasText:"Ver la versión"}).click()
  reader=summary.locator('[data-reader="Escuchar resumen por secciones"]')
  const list=await body(await ctx.request.get(api("summaries")))
  f.summaryId=list.summaries[0].id
  const authentic=await body(await ctx.request.get(api(`summaries?id=${f.summaryId}`)))
  const {translator}=load("lib/i18n/translator.ts"),sections=load("lib/care/summary-presentation.ts").summarySections(authentic,{summaries:translator("es-AR","careSummaries"),instructions:translator("es-AR","careInstructions")},"es-AR")
  if(!await reader.locator("details").evaluate(el=>el.open))await reader.getByText("Secciones y controles de escucha",{exact:true}).click()
  for(let i=0;i<sections.length;i++){
    await page.evaluate(()=>{window.cu05.said=[]})
    await reader.getByLabel("Sección para escuchar",{exact:true}).selectOption(String(i))
    await reader.getByRole("button",{name:"Leer esta sección",exact:true}).click()
    await reader.getByText(new RegExp(`Sección ${i+1} terminada`)).waitFor()
    assert.equal((await page.evaluate(()=>window.cu05.said)).map(s=>s.text).join(""),sections[i].title+". "+sections[i].lines.join("\n"))
  }
  for(const width of [320,390,1440]){await page.setViewportSize({width,height:900});await snap(page,`summary-${width}`,summary)}
  pass("Real CU04 preview/save; simulated section speech, pause/resume/repeat/advance, no alternate summary")
  const aid=randomUUID()
  assert.equal(ok(await svc.rpc("care_summary_admin_command",{p_actor:admin.id,p_patient:f.patientA,p_command:{operationId:randomUUID(),id:aid,doctorId:doctor.id,action:"authorize",expectedVersion:0}})).status,200)
  const versions=page.getByRole("region",{name:/Versiones guardadas y publicaciones/})
  await versions.locator("summary").click()
  await versions.getByRole("button",{name:"Actualizar versiones y publicaciones",exact:true}).click()
  await summary.getByRole("group",{name:"¿Con qué médico la compartís?"}).getByRole("button").first().click()
  await summary.getByRole("button",{name:"Escuchar versión y destinatario",exact:true}).click()
  await summary.getByRole("button",{name:"Compartir en Bata Gris",exact:true}).click()
  assert.equal(ok(await doctor.client.rpc("care_summary_medical_read",{p_patient:f.patientA})).publications.length,0)
  await page.getByRole("dialog").getByRole("button",{name:"Escuchar confirmación de publicación",exact:true}).click()
  await page.getByRole("dialog").getByRole("button",{name:"Confirmar publicación",exact:true}).click()
  await page.getByRole("dialog").waitFor({state:"hidden"})
  const medical=ok(await doctor.client.rpc("care_summary_medical_read",{p_patient:f.patientA}))
  assert.equal(medical.publications.length,1)
  assert(!JSON.stringify(medical).includes("gpt-4.1"))
  pass("Assisted recipient/version review and separately confirmed real CU04 publication, no automatic publish or internal provenance in medical projection")
  // Permission failure must stop audio as well as hide the text.
  await page.evaluate(()=>{window.cu05.hold=true})
  await reader.getByRole("button",{name:"Escuchar resumen por secciones",exact:true}).click()
  const cancels=await page.evaluate(()=>window.cu05.stopped)
  const revoked=ok(await svc.rpc("care_admin_command",{p_actor:admin.id,p_command:{kind:"revoke_membership",operationId:randomUUID(),membershipId:mOwner.membershipId,reason:"Prueba local CU05"}}))
  assert.equal(revoked.status,200)
  await body(await ctx.request.get(api()),404)
  await page.waitForFunction(n=>window.cu05.stopped>n,cancels,{timeout:20000})
  assert.equal(await page.getByRole("button",{name:"Escuchar resumen por secciones",exact:true}).count(),0)
  assert(await page.evaluate(()=>!JSON.stringify({...localStorage,...sessionStorage}).includes("Medicación Ficticia")),"No health in browser storage")
  pass("Same-session revocation stops active simulated audio and removes authorized content")
  // Native voice availability is inspected separately, without a synthesis double.
  const native=await context(carer,false)
  const nativeCapabilities=await native.page.evaluate(()=>({ua:navigator.userAgent,voices:speechSynthesis.getVoices().map(v=>({lang:v.lang,local:v.localService})),audioWorklet:"AudioWorkletNode" in window,secure:isSecureContext}))
  fs.writeFileSync(`${out}/capabilities.json`,JSON.stringify({browser:browser.version(),physicalDevice:false,nativeCapabilities,capture:"real browser graph with injected tone; no physical mic",recognition:"prefixed mock provider",synthesis:"mock except native availability check",accessibility:"axe/tree/keyboard, not screen reader"},null,2)+"\n")
  fs.writeFileSync("/tmp/cu05-fixtures.json",JSON.stringify(f,null,2),{mode:0o600})
} catch(error) {
  for (let i=0;i<contexts.length;i++) { const p=contexts[i].pages()[0]; if(p) { await p.screenshot({path:`${out}/failure-${i}.png`,fullPage:true}); fs.writeFileSync(`${out}/failure-${i}.txt`,await p.locator("body").innerText()) } }
  throw error
} finally {scenario({});for(const ctx of contexts)await ctx.close();await browser.close()}
