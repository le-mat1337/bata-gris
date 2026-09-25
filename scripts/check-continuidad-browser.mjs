import fs from 'node:fs'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { fixture } from './fixtures/ux04b.mjs'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || '/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs')
const s = JSON.parse(fs.readFileSync('/tmp/continuidad-status.json'))
assert.equal(s.API_URL,'http://127.0.0.1:55421')
const base = 'http://127.0.0.1:3110', out = process.env.CONTINUITY_OUTPUT || 'docs/ux/evidence/continuidad-clinica'
const admin = createClient(s.API_URL,s.SERVICE_ROLE_KEY,{auth:{persistSession:false}})
const email = `continuidad-${Date.now()}@example.test`, password = randomBytes(24).toString('base64url')
const user = await admin.auth.admin.createUser({email,password,email_confirm:true}); assert.ifError(user.error)
assert.ifError((await admin.from('doctors').upsert({id:user.data.user.id,name:'Profesional ficticio continuidad',email,license_number:'FICTICIO'})).error)
const browser = await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--no-sandbox','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']})
const context = await browser.newContext({viewport:{width:390,height:900},locale:'es-AR',permissions:['microphone'],reducedMotion:'reduce'})
const page=await context.newPage(), results=[]
page.setDefaultTimeout(30000)
try {
 console.log('Paso: login'); await page.goto(base); await page.waitForURL('**/login')
 await page.getByLabel('Email',{exact:true}).fill(email); await page.getByLabel('Contraseña',{exact:true}).fill(password)
 await page.getByRole('button',{name:'Iniciar sesión',exact:true}).click(); await page.waitForURL(base+'/')
 let analyses=0
 page.on('request',r=>{if(r.url().endsWith('/api/clinical-analysis')&&r.method()==='POST')analyses++})
 // Existing/new/anonymous by text; summary is supplied manually, no AI provider.
 for (const input of ['text','audio']) for (const mode of ['new','existing','anonymous']) {
  console.log('Paso: continuidad',mode,input); let patientId = null
  if(mode==='existing') {
   const p = await admin.from('patients').insert({doctor_id:user.data.user.id,full_name:'Paciente existente ficticio'}).select('id').single(); assert.ifError(p.error); patientId=p.data.id
  }
  const create = await page.request.post(base+'/api/consultations',{data:{patient:mode==='new'?{kind:'new',data:{firstName:'Paciente ficticio',lastName:'Continuidad'}}:mode==='existing'?{kind:'existing',patientId}:{kind:'anonymous'}}})
  assert.equal(create.status(),200)
  const {consultationId:id}=await create.json(); assert(id)
  await page.goto(base+`/consultations/${id}`)
  const before=(await (await page.request.get(base+`/api/consultations/${id}`)).json()).consultation
  await page.getByLabel('Confirmo que el paciente dio').check()
  if (input === 'text') {
   await page.getByRole('button',{name:'Escribir consulta',exact:true}).click()
   await page.getByLabel('Texto temporal de la consulta').fill('Material ficticio. Sin datos de personas reales.')
   await page.getByRole('button',{name:'Usar este texto',exact:true}).click()
  } else {
   await page.route('**/api/transcriptions',route=>route.fulfill({status:200,json:{transcription:'Audio sintético ficticio para continuidad.'}}))
   await page.getByRole('button',{name:'Iniciar Grabación',exact:true}).click()
   await page.getByText('Grabando',{exact:true}).waitFor()
   await page.waitForTimeout(1200)
   await page.getByRole('button',{name:'Detener',exact:true}).click()
   await page.getByRole('button',{name:'Transcribir Audio',exact:true}).click()
  }
  if (input==='audio' && mode==='anonymous') await page.route('**/api/consultations/*/summary',async route=>{
   const response=await route.fetch(); assert.equal(response.status(),200); await route.abort('failed')
  })
  // Find the clinician-authored summary editor.
  const editor=page.locator('textarea').last(); await editor.fill('Resumen clínico ficticio para comprobar continuidad.')
  await page.getByRole('button',{name:'Confirmar resumen clínico',exact:true}).click()
  await page.getByRole('heading',{name:'Análisis clínico orientativo',exact:true}).waitFor()
  assert.equal(await page.evaluate(()=>document.activeElement?.id),'clinical-analysis')
  assert.equal(analyses,0)
  const after=(await (await page.request.get(base+`/api/consultations/${id}`)).json()).consultation
  assert.equal(after.id,before.id); assert.equal(after.patient?.id ?? null,before.patient?.id ?? null);
  if(mode === "anonymous") assert.equal(after.patient,null); else assert(after.patient?.id); assert.equal(after.status,'summarized')
  assert.equal(await page.locator('details').filter({hasText:'Resumen clínico fuente'}).getAttribute('open'),null)
  if(mode==='anonymous'&&input==='text') {
   const referral=await page.request.patch(base+`/api/consultations/${id}/follow-up`,{data:{followUp:{required:false,date:null,notes:null},interconsultation:{decision:'accepted',specialty:'Especialidad ficticia',notes:'Decisión médica sin score IA'}}})
   assert.equal(referral.status(),200,await referral.text())
  }

  await page.getByRole('button',{name:'Confirmar sin antecedentes',exact:true}).click()
  await page.getByText('Texto que se enviará al proveedor',{exact:true}).waitFor()
  for(const width of [320,390,768,1440]) {
   await page.setViewportSize({width,height:900}); assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
   const button=page.getByRole('button',{name:'Generar análisis clínico orientativo',exact:true})
   const box=await button.boundingBox(); assert(box && box.y>=0 && box.y+box.height<=900)
   if(mode==='anonymous' && input==='text')await page.screenshot({path:`${out}/continuidad-${width}.png`,fullPage:true})
  }
  results.push({mode,input,route:`/consultations/${id}`,id,patientId:after.patient?.id ?? null,status:after.status,action:'Generar análisis clínico orientativo',focus:'clinical-analysis'})
 }
 console.log('Paso: resultado v2'); const c = await admin.from('consultations').insert({doctor_id:user.data.user.id,status:'ai_generated',ai_output:fixture,clinical_summary:'Resumen fuente ficticio'}).select('id').single(); assert.ifError(c.error)
 await page.goto(base+`/consultations/${c.data.id}`)
 await page.getByLabel('Fundamento del triage o de su ausencia').waitFor()
 await page.getByLabel('Fundamento del triage o de su ausencia').fill('Sin clasificación final en este caso ficticio.')
 for(const button of await page.getByRole('button',{name:'Aceptar',exact:true}).all()) await button.click()
 await page.getByRole('button',{name:'Ver vista previa',exact:true}).click()
 await page.getByRole('heading',{name:'Vista previa local · sin confirmar'}).waitFor()
 await page.reload(); await page.getByLabel('Fundamento del triage o de su ausencia').waitFor();
 assert.equal(await page.getByLabel('Fundamento del triage o de su ausencia').inputValue(),'Sin clasificación final en este caso ficticio.');
 await page.getByRole('button',{name:'Ver vista previa',exact:true}).click()
 const signedResponse=page.waitForResponse(r=>r.url().endsWith('/validate') && r.request().method()==='PATCH');
 await page.getByRole('button',{name:'Confirmar validación médica',exact:true}).click();
 const signed=await signedResponse; assert.equal(signed.status(),200,JSON.stringify(await signed.json()))
 await page.getByRole('button',{name:'Ver versión guardada'}).click()
 await page.getByText('Resultado médico',{exact:true}).waitFor()
 const saved=await admin.from('consultations').select('doctor_validated_output').eq('id',c.data.id).single();assert.ifError(saved.error)
 assert.equal(saved.data.doctor_validated_output.validationVersion,'clinical-validation.v2');assert.deepEqual(saved.data.doctor_validated_output.medicalResult.diagnosticos,[])
 const pdf=await page.request.get(base+`/api/consultations/${c.data.id}/final-report`); assert.equal(pdf.status(),200); assert.match(pdf.headers()['content-type'],/pdf/)
 fs.writeFileSync(out+'/resultado-v2.pdf',await pdf.body())
 results.push({mode:'v2',id:c.data.id,status:'validated',diagnoses:0,pdf:true})
 await page.goto(base+'/metrics/population'); await page.getByRole('heading',{name:'Población atendida'}).waitFor(); await page.getByRole('heading',{name:'Triage final médico',exact:true}).waitFor(); assert.equal(await page.getByText('No se pudieron consultar los agregados clínicos.',{exact:false}).count(),0)

 // Patient closure is independent of the signed report, and mail remains disabled.
 await page.goto(base+`/consultations/${c.data.id}`)
 await page.getByLabel('Indicaciones médicas',{exact:true}).fill('Indicación ficticia para documento seleccionado')
 await page.getByLabel('Pautas de alarma',{exact:true}).fill('Alarma ficticia no seleccionada')
 await page.getByLabel('Seguimiento',{exact:true}).fill('Control ficticio no seleccionado')
 await page.locator('input[name="documents"][value="indicaciones"]').check()
 await page.getByRole('button',{name:'Vista previa para paciente',exact:true}).click()
 await page.getByRole('heading',{name:'Vista previa del documento seleccionado'}).waitFor()
 const previewPatient=page.locator('article').filter({hasText:'Vista previa del documento seleccionado'})
 assert(!await previewPatient.innerText().then(t=>t.includes('Alarma ficticia no seleccionada')))
 let dropped=false
 await page.route('**/api/consultations/*/operations',async route=>{
   if(route.request().method()==='POST'&&!dropped&&route.request().postDataJSON().kind==='closure'){dropped=true;const r=await route.fetch();assert.equal(r.status(),200);await route.abort('failed')}else await route.continue()
 })
 await page.getByRole('button',{name:'Confirmar nueva versión del cierre',exact:true}).click()
 await page.getByRole('button',{name:'Comprobar operación pendiente',exact:true}).click()
 await page.getByText('Cierre versión 1',{exact:false}).waitFor()
 const ops=await (await page.request.get(base+`/api/consultations/${c.data.id}/operations`)).json()
 assert.equal(ops.closures.length,1)
 const patientPdf=await page.request.get(base+`/api/consultations/${c.data.id}/closure-document?version=1`)
 assert.equal(patientPdf.status(),200);fs.writeFileSync(out+'/indicaciones-paciente-v1.pdf',await patientPdf.body())
 const mail=await page.request.post(base+`/api/consultations/${c.data.id}/operations`,{data:{kind:'message',data:{operationId:crypto.randomUUID(),closureId:ops.closures[0].id,recipient:'paciente',caregiverId:null,destination:'fixture@example.test',correctionReason:'Destino ficticio',confirmed:true}}})
 assert.equal(mail.status(),503);assert.equal(ops.messages.length,0)
 const obsolete=await page.request.post(base+`/api/consultations/${c.data.id}/operations`,{data:{kind:'closure',data:{operationId:crypto.randomUUID(),expectedVersion:0,indications:'No guardar',alarms:'No guardar',followUp:'No guardar',documents:['indicaciones']}}})
 assert.equal(obsolete.status(),409)
 await page.unroute('**/api/consultations/*/operations')
 // Registered appointment and task: no external calendar.
 await page.getByText('Citas registradas',{exact:true}).click()
 const appointment=page.locator('details').filter({has:page.getByText('Citas registradas',{exact:true})})
 await appointment.getByLabel('Fecha',{exact:true}).fill('2026-10-01')
 await appointment.getByRole('button',{name:'Registrar cita',exact:true}).click()
 await appointment.getByText('2026-10-01 Sin hora',{exact:false}).waitFor()
 await page.getByText('Tareas de seguimiento',{exact:true}).click()
 const task=page.locator('details').filter({has:page.getByText('Tareas de seguimiento',{exact:true})})
 await task.getByLabel('Tarea',{exact:true}).fill('Seguimiento ficticio')
 await task.getByLabel('Vencimiento',{exact:true}).fill('2026-10-01')
 await task.getByRole('button',{name:'Registrar tarea',exact:true}).click()
 await task.getByRole('button',{name:'Completar',exact:true}).click()
 await task.getByText('completada',{exact:false}).waitFor()
 for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:900});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:`${out}/cierre-${width}.png`,fullPage:true})}
 results.push({mode:'closure',lostResponseReconciled:true,versions:1,patientPdf:true,mail:'not_configured',appointment:'propuesta_sin_hora',task:'completada'})
 // Empty selection persists across reload and defaults require explicit adoption.
 const pref=await page.request.put(base+'/api/metrics/population-preferences',{data:{enabled:[]}});assert.equal(pref.status(),200)
 await page.goto(base+'/metrics/population');assert.equal(await page.getByRole('heading',{name:'Triage final médico',exact:true}).count(),0)
 await page.getByText('Elegir métricas visibles',{exact:true}).click();await page.getByRole('button',{name:'Adoptar selección recomendada',exact:true}).click();await page.getByRole('heading',{name:'Triage final médico',exact:true}).waitFor()
 results.push({mode:'preferences',emptyPreserved:true,explicitDefaults:true})
 fs.writeFileSync(out+'/browser.json',JSON.stringify(results,null,2)+'\n')
 console.log('OK: seis flujos, respuesta perdida, foco/anchos, derivación sin score, firma v2, PDF profesional/paciente, cierre idempotente, citas/tareas y preferencias')
} finally { await browser.close() }
