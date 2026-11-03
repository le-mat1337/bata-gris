// Navegador real + Auth/consultas locales. Persistencia parcial SIMULADA EN
// MEMORIA DEL RUNNER: D22-04 no habilita la base. No aplica migraciones/jobs.
import fs from "node:fs"
import assert from "node:assert/strict"
import { randomBytes, randomUUID } from "node:crypto"
import ts from "typescript"
import vm from "node:vm"
import { createClient } from "@supabase/supabase-js"
import { fixture } from "./fixtures/ux04b.mjs"
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright")
import { localTestSettings } from "./lib/local-test-settings.mjs"
const s = localTestSettings()
const base = process.env.UX04B_BASE_URL || "http://127.0.0.1:3107", out = process.env.UX04B_OUTPUT || "docs/ux/evidence/ux-04b/implementacion/navegador"
assert.equal(new URL(base).hostname, "127.0.0.1")
fs.mkdirSync(out, { recursive: true })
const compiled = ts.transpileModule(fs.readFileSync("lib/consultations/section-text.ts", "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText
const exports = {}; vm.runInNewContext(compiled, { exports })
const keys = ["resumenClinico", "datosClinicosEstructurados", "triage", "diagnosticosDiferenciales", "pautasAlarma", "preguntasFaltantes", "sugerenciasMedicas", "limitaciones", "disclaimer"]
const originals = Object.fromEntries(keys.map(k => [k, exports.sectionOriginalToText(k, fixture)]))
const results = [], writes = []
const check = label => { results.push(label); fs.writeFileSync(`${out}/resultados.json`, JSON.stringify(results, null, 2) + "\n"); console.log("OK:",label) }
let browser
try {
  const admin = createClient(s.API_URL, s.SERVICE_ROLE_KEY, { auth: { persistSession: false } })
  const email = `ux04b-${randomUUID()}@example.test`, password = randomBytes(24).toString("base64url")
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  assert(!created.error, "fixture médico local")
  const doctorId = created.data.user.id
  assert(!(await admin.from("doctors").insert({ id: doctorId, email, name: "Profesional ficticio UX04B", license_number: "FICTICIA" })).error)
  browser = await chromium.launch({ executablePath: "/usr/bin/chromium", headless: true, args: ["--no-sandbox"] })
  const ctx = await browser.newContext({ viewport: { width: 390, height: 900 }, locale: "es-AR", reducedMotion: "reduce" })
  const page = await ctx.newPage(); page.setDefaultTimeout(12000)
  await page.goto(base + "/login")
  await page.getByLabel("Email", { exact: true }).fill(email)
  await page.getByLabel("Contraseña", { exact: true }).fill(password)
  await page.getByRole("button", { name: "Ingresar", exact: true }).click()
  await page.waitForURL(base + "/inicio")
  const make = await page.request.post(base + "/api/consultations", { data: { patient: { kind: "anonymous" } } })
  assert.equal(make.status(), 200)
  const id = (await make.json()).consultationId
  assert(!(await admin.from("consultations").update({ status: "ai_generated", ai_output: fixture, clinical_summary: "Resumen ficticio confirmado UX04B" }).eq("id",id).eq("doctor_id",doctorId)).error)
  const url = base + `/consultations/${id}`
  const disabled = await page.request.get(base + `/api/consultations/${id}/review`)
  assert.equal(disabled.status(),503); assert.equal((await disabled.json()).code,"disabled")
  check("API local real con migración ausente: recuperación deshabilitada, 503 explícito")
  const otherUser = await admin.auth.admin.createUser({email:`ux04b-other-${randomUUID()}@example.test`,password:randomBytes(24).toString("base64url"),email_confirm:true})
  assert(!otherUser.error)
  assert(!(await admin.from("doctors").insert({id:otherUser.data.user.id,email:otherUser.data.user.email,name:"Otro médico ficticio",license_number:"FICTICIA"})).error)
  const foreign = await admin.from("consultations").insert({doctor_id:otherUser.data.user.id,status:"ai_generated",ai_output:fixture}).select("id").single()
  assert(!foreign.error)
  const foreignResponse=await page.request.get(base+`/api/consultations/${foreign.data.id}/review`)
  const absentResponse=await page.request.get(base+`/api/consultations/${randomUUID()}/review`)
  assert.equal(foreignResponse.status(),404); assert.equal(absentResponse.status(),404)
  assert.deepEqual(await foreignResponse.json(),await absentResponse.json())
  const anonymous=await browser.newContext()
  assert.equal((await anonymous.request.get(base+`/api/consultations/${id}/review`)).status(),401)
  await anonymous.close()
  assert(!(await admin.from("doctors").update({deactivated_at:new Date().toISOString()}).eq("id",doctorId)).error)
  assert.equal((await page.request.get(base+`/api/consultations/${id}/review`)).status(),403)
  assert.equal((await page.request.patch(base+`/api/consultations/${id}/validate`,{data:{}})).status(),403)
  assert(!(await admin.from("doctors").update({deactivated_at:null}).eq("id",doctorId)).error)
  check("API local real: anónimo 401, médico desactivado 403 (revisión/validación), consulta ajena e inexistente 404 indistinguibles")

  let state = { status: 200, state: "empty", generation: null, version: 0, originalRef: "a".repeat(64), operationId: null, expiresAt: null, savedAt: null, serverNow: new Date().toISOString(), content: null }
  let disconnected = false, lose = false, holdRead = false, releaseRead, readStarted, writeDelay = 0
  const clone = x => JSON.parse(JSON.stringify(x))
  await ctx.route("**/api/consultations/*/review", async route => {
    if (disconnected) { await route.abort("internetdisconnected"); return }
    if (route.request().method() === "GET") {
      const snapshot = clone(state)
      if (holdRead) { holdRead = false; readStarted?.(); await new Promise(resolve => { releaseRead = resolve }) }
      await route.fulfill({ json: { ...snapshot, ...(snapshot.content ? { originalTexts: originals } : {}) } }); return
    }
    const op = route.request().postDataJSON(); writes.push(clone(op))
    if (writeDelay) await new Promise(resolve => setTimeout(resolve,writeDelay))
    if (op.kind === "create" && (state.state === "active" || op.previousGeneration !== state.generation) || op.kind !== "create" && (op.generation !== state.generation || op.version !== state.version || state.state !== "active")) {
      await route.fulfill({ status:409,json:{error:"Conflicto"} }); return
    }
    if (op.kind === "discard") state = { ...state, state: "discarded", content: null, operationId: null }
    else {
      const changed = JSON.stringify(state.content) !== JSON.stringify(op.content)
      state = { ...state, state: "active", generation: op.kind === "create" ? randomUUID() : state.generation,
        version: op.kind === "create" ? 1 : state.version + (changed ? 1 : 0), content: clone(op.content), operationId: op.operationId,
        savedAt: new Date().toISOString(), expiresAt: new Date(Date.now()+7*86400000).toISOString() }
    }
    if (lose) { lose = false; await route.abort("failed"); return }
    await route.fulfill({ json: { ...state, ...(state.content ? { originalTexts: originals } : {}) } }).catch(() => {})
  })
  await page.goto(url)
  await page.getByText("Los cambios se guardarán como revisión pendiente.").waitFor()
  const section = page.locator("#review-resumenClinico")
  await section.getByRole("button", { name:"Editar",exact:true }).click()
  await page.getByText(/Revisión pendiente guardada a las/).waitFor()
  assert.equal(writes.at(-1).content.sections.find(s=>s.sectionKey==="resumenClinico").editedText.kind,"original")
  await page.getByLabel("Versión editada por el médico",{exact:true}).fill("EDICION FICTICIA UX04B")
  await page.getByText(/Revisión pendiente guardada a las/).waitFor()
  await section.getByRole("button",{name:"Aceptar",exact:true}).click()
  await page.getByRole("button",{name:"Cambiar decisión",exact:true}).click()
  await page.getByText(/Revisión pendiente guardada a las/).waitFor()
  await section.getByRole("button",{name:"Editar",exact:true}).click()
  assert.equal(await page.getByLabel("Versión editada por el médico",{exact:true}).inputValue(),"EDICION FICTICIA UX04B")
  await page.getByText(/Revisión pendiente guardada a las/).waitFor()
  await page.reload()
  await page.getByText("Se recuperó una revisión pendiente, sin confirmar.").waitFor()
  assert.equal(await page.getByLabel("Versión editada por el médico",{exact:true}).inputValue(),"EDICION FICTICIA UX04B")
  check("Navegador + transporte simulado: autosave, referencia de precarga, texto alternativo y recuperación tras recarga")
  for (const width of [320,390,768,1440]) {
    await page.setViewportSize({width,height:900})
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`reflow ${width}`)
    await page.screenshot({path:`${out}/recuperada-${width}.png`,fullPage:true})
    await page.locator('section[aria-label="Guardado de revisión pendiente"]').screenshot({path:`${out}/estado-${width}.png`})
  }
  check("Reflow sin overflow global a 320/390/768/1440 CSS px emulados; capturas de Chromium real, no dispositivos físicos")
  const second = await ctx.newPage(); second.setDefaultTimeout(12000)
  await second.goto(url); await second.getByText("Se recuperó una revisión pendiente, sin confirmar.").waitFor()
  await page.getByLabel("Versión editada por el médico",{exact:true}).fill("Pestaña A ficticia")
  await page.getByText(/Revisión pendiente guardada a las/).waitFor()
  await second.getByLabel("Versión editada por el médico",{exact:true}).fill("Pestaña B ficticia")
  await second.getByRole("button",{name:"Consultar versión guardada",exact:true}).waitFor()
  assert.equal(await second.getByLabel("Versión editada por el médico",{exact:true}).inputValue(),"Pestaña B ficticia")
  await second.getByRole("button",{name:"Consultar versión guardada",exact:true}).click()
  await second.getByText("Ver decisiones y textos guardados",{exact:true}).click()
  await second.getByText(/Pestaña A ficticia/).waitFor()
  await second.getByRole("button",{name:"Comparé: conservar mi trabajo",exact:true}).click()
  await second.getByText(/Revisión pendiente guardada a las/).waitFor()
  assert.equal(state.content.sections.find(s=>s.sectionKey==="resumenClinico").editedText.value,"Pestaña B ficticia")
  await second.close()
  check("Dos pestañas reales con versión simulada: conflicto visible conserva local, compara y exige elección")
  await page.reload(); await page.getByText("Se recuperó una revisión pendiente, sin confirmar.").waitFor()
  lose = true
  await page.getByLabel("Versión editada por el médico",{exact:true}).fill("RESPUESTA PERDIDA FICTICIA")
  await page.getByRole("button",{name:"Consultar versión guardada",exact:true}).waitFor()
  const count = writes.length
  await page.waitForTimeout(2400); assert.equal(writes.length,count)
  await page.getByRole("button",{name:"Consultar versión guardada",exact:true}).click()
  await page.getByText("Guardado confirmado al consultar el servidor.").waitFor()
  assert.equal(writes.length,count)
  check("Pérdida de respuesta simulada: bloquea reenvíos, reconcilia por operación, no anuncia guardado anticipado")
  disconnected = true
  await ctx.setOffline(true)
  await page.getByLabel("Versión editada por el médico",{exact:true}).fill("DESCONECTADO FICTICIO")
  await page.getByRole("button",{name:"Consultar versión guardada",exact:true}).waitFor()
  await page.getByRole("button",{name:"Consultar versión guardada",exact:true}).click()
  await page.getByText(/No se pudo comprobar/).waitFor()
  assert.equal(await page.getByLabel("Versión editada por el médico",{exact:true}).inputValue(),"DESCONECTADO FICTICIO")
  disconnected = false
  await ctx.setOffline(false)
  await page.getByRole("button",{name:"Consultar versión guardada",exact:true}).click()
  await page.getByRole("button",{name:"Comparé: conservar mi trabajo",exact:true}).click()
  await page.getByText(/Revisión pendiente guardada a las/).waitFor()
  check("Desconexión simulada y lectura fallida conservan texto; reconectar exige consultar y elegir")
  writeDelay = 22000
  await page.getByLabel("Versión editada por el médico",{exact:true}).fill("TIMEOUT FICTICIO")
  await page.getByRole("button",{name:"Consultar versión guardada",exact:true}).waitFor({timeout:30000})
  await page.waitForTimeout(2500)
  writeDelay = 0
  const afterTimeout = writes.length
  await page.getByRole("button",{name:"Consultar versión guardada",exact:true}).click()
  await page.getByText("Guardado confirmado al consultar el servidor.").waitFor()
  assert.equal(writes.length,afterTimeout)
  check("Timeout cliente real de 20 s sobre demora simulada: reconciliación por operación sin repetir escritura")
  writeDelay = 1000
  await page.getByLabel("Versión editada por el médico",{exact:true}).fill("DOBLE CLIC FICTICIO")
  const beforeDouble = writes.length
  await page.getByRole("button",{name:"Guardar revisión pendiente",exact:true}).dblclick({delay:10})
  await page.getByText(/Revisión pendiente guardada a las/).waitFor()
  assert.equal(writes.length,beforeDouble+1); writeDelay = 0
  check("Doble clic y respuesta demorada: una sola escritura en vuelo por pestaña")
  const beforeContinuous = writes.length
  for (let i=0;i<12;i++) {
    await page.getByLabel("Versión editada por el médico",{exact:true}).fill(`CONTINUA FICTICIA ${i}`)
    await page.waitForTimeout(1400)
  }
  assert(writes.length>beforeContinuous,"autosave antes de terminar edición continua")
  await page.getByText(/Revisión pendiente guardada a las/).waitFor()
  assert.equal(state.content.sections.find(s=>s.sectionKey==="resumenClinico").editedText.value,"CONTINUA FICTICIA 11")
  check("Edición continua real durante 16,8 s: intenta guardar a los 15 s y confirma luego el contenido más reciente")
  holdRead = true
  const started = new Promise(resolve => { readStarted=resolve })
  await page.reload(); await started
  await page.locator("#review-resumenClinico").getByRole("button",{name:"Editar",exact:true}).click()
  await page.getByLabel("Versión editada por el médico",{exact:true}).fill("LOCAL DURANTE LECTURA FICTICIO")
  releaseRead()
  await page.getByRole("button",{name:"Comparé: conservar mi trabajo",exact:true}).waitFor()
  assert.equal(await page.getByLabel("Versión editada por el médico",{exact:true}).inputValue(),"LOCAL DURANTE LECTURA FICTICIO")
  await page.getByRole("button",{name:"Comparé: conservar mi trabajo",exact:true}).click()
  await page.getByText(/Revisión pendiente guardada a las/).waitFor()
  check("Lectura tardía simulada no reemplaza edición local; resolución explícita")
  await page.getByRole("button",{name:"Descartar revisión pendiente",exact:true}).click()
  await page.getByRole("button",{name:"Confirmar descarte",exact:true}).click()
  await page.getByRole("button",{name:"Iniciar revisión vacía",exact:true}).click()
  await page.getByRole("button",{name:"Confirmar inicio vacío",exact:true}).click()
  await page.getByText(/0\/9 secciones revisadas/).first().waitFor()
  assert(state.content.sections.length===0)
  await page.waitForTimeout(2500); assert.equal(state.content.sections.length,0)
  check("Descarte confirmado y reinicio vacío; no reenvía texto del ciclo anterior (transporte simulado)")
  // Resolver nueve decisiones por UI; el endpoint final sigue real/legacy porque
  // no se activa D22-04. La ruta simulada verifica el token y desempaqueta el envío.
  for (const key of keys) await page.locator(`#review-${key}`).getByRole("button",{name:"Aceptar",exact:true}).click()
  await page.getByText(/Revisión pendiente guardada a las/).waitFor()
  await page.getByRole("button",{name:"Ver vista previa",exact:true}).click()
  await page.getByRole("heading",{name:"Vista previa local · sin confirmar",exact:true}).waitFor()
  const beforePreview = writes.length
  await page.waitForTimeout(2500); assert.equal(writes.length,beforePreview)
  await page.getByRole("button",{name:"Volver a revisar",exact:true}).click()
  await page.getByText(/9\/9 secciones revisadas/).first().waitFor()
  await page.getByRole("button",{name:"Ver vista previa",exact:true}).click()
  let conflictAfterPreview = true
  await ctx.route("**/api/consultations/*/validate", async route => {
    const body=route.request().postDataJSON()
    assert.equal(body.reviewToken.generation,state.generation); assert.equal(body.reviewToken.version,state.version)
    if (conflictAfterPreview) {
      conflictAfterPreview=false
      state={...state, version:state.version+1, operationId:randomUUID(), content:{...state.content,validationNotes:"NOTA REMOTA FICTICIA"}}
      await route.fulfill({status:409,json:{error:"La revisión cambió"}})
      return
    }
    const response=await route.fetch({postData:JSON.stringify(body.validation)})
    if (response.ok()) state={...state,state:"validated",content:null,operationId:null}
    await route.fulfill({response})
  })
  await page.getByRole("button",{name:"Confirmar validación médica",exact:true}).click()
  await page.getByRole("alert").filter({hasText:"La revisión cambió"}).waitFor()
  await page.getByRole("button",{name:"Volver a revisar",exact:true}).click()
  await page.getByRole("button",{name:"Comparé: conservar mi trabajo",exact:true}).click()
  await page.getByText(/Revisión pendiente guardada a las/).waitFor()
  await page.getByRole("button",{name:"Ver vista previa",exact:true}).click()
  await page.getByRole("button",{name:"Confirmar validación médica",exact:true}).click()
  await page.getByText("Validación guardada en el servidor",{exact:true}).waitFor()
  const row=await admin.from("consultations").select("status,ai_output,doctor_validated_output").eq("id",id).single()
  assert.equal(row.data.status,"validated"); assert.deepEqual(row.data.ai_output,fixture)
  check("Nueve decisiones, previa/regreso y autosave pausado; token simulado y validación UX04A real reconciliada, ai_output intacto")
  const stored=await page.evaluate(()=>JSON.stringify({local:{...localStorage},session:{...sessionStorage}}))
  assert(!stored.includes("FICTICIO")); assert(!stored.includes("UX04B"))
  fs.writeFileSync(`${out}/fixtures.json`,JSON.stringify({doctorId,consultationId:id,otherDoctorId:otherUser.data.user.id,foreignConsultationId:foreign.data.id,parcial:"solo memoria del runner",estadoConsulta:"validated"},null,2)+"\n")
  check("Sin contenido parcial en localStorage/sessionStorage; fixtures locales documentadas sin credenciales")
} catch(error) {
  console.error("Falló UX04B navegador:",error.message,error.stack?.split("\n").find(x=>x.includes("check-ux04b-browser")))
  process.exitCode=1
} finally { await browser?.close() }
