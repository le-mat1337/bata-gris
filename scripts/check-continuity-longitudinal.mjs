import fs from 'node:fs'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {createClient} from '@supabase/supabase-js'
import {fixture} from './fixtures/ux04b.mjs'
import {load} from './lib/load-ts.mjs'
const {emptyMedicalResult}=load('lib/schemas/medical-result.ts'),{packReview}=load('lib/consultations/partial-review.ts'),{reviewRequest}=load('lib/consultations/review.ts'),{buildSectionOriginals}=load('lib/schemas/clinical-validation.ts')
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs')
const s=JSON.parse(fs.readFileSync('/tmp/continuidad-status.json'));assert.equal(s.API_URL,'http://127.0.0.1:55421')
const admin=createClient(s.API_URL,s.SERVICE_ROLE_KEY,{auth:{persistSession:false}}),base='http://127.0.0.1:3110',out=process.env.CONTINUITY_OUTPUT || 'docs/ux/evidence/continuidad-clinica'
const email=`longitudinal-${Date.now()}@example.test`,password=randomBytes(24).toString('base64url')
const {data:user,error}=await admin.auth.admin.createUser({email,password,email_confirm:true});assert.ifError(error)
assert.ifError((await admin.from('doctors').upsert({id:user.user.id,name:'Profesional ficticio evolución',email,license_number:'FICTICIO'})).error)
const {data:patient,error:pe}=await admin.from('patients').insert({doctor_id:user.user.id,full_name:'Paciente ficticio posquirúrgico',email:'ficticio@example.test'}).select('id').single();assert.ifError(pe)
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--no-sandbox']}),context=await browser.newContext({viewport:{width:390,height:900}}),page=await context.newPage()
page.setDefaultTimeout(30000)
const states=Object.fromEntries(Object.keys(buildSectionOriginals(fixture)).map(k=>[k,{action:'accepted',editedText:'',note:''}]))
async function post(path,body){const r=await page.request.post(base+path,{data:body});assert.equal(r.status(),200,await r.text());return r.json()}
async function sign(id,analysis,result){const url=`/api/consultations/${id}/review`;const r=await page.request.get(base+url),initial=await r.json();const saved=await post(url,{kind:'create',operationId:crypto.randomUUID(),previousGeneration:null,originalRef:initial.originalRef,content:packReview(analysis,states,'',result)});const v=await page.request.patch(base+`/api/consultations/${id}/validate`,{data:{reviewToken:{generation:saved.generation,version:saved.version,originalRef:saved.originalRef},validation:reviewRequest(analysis,states,'',result)}});assert.equal(v.status(),200,await v.text())}
try{
 await page.goto(base+'/login');await page.getByLabel('Email',{exact:true}).fill(email);await page.getByLabel('Contraseña',{exact:true}).fill(password);await page.getByRole('button',{name:'Iniciar sesión',exact:true}).click();await page.waitForURL(base+'/')
 const consultations=[],observations=[];let episode
 for(let i=0;i<3;i++){
  const {data:c,error}=await admin.from('consultations').insert({doctor_id:user.user.id,patient_id:patient.id,status:i?'summarized':'ai_generated',clinical_summary:`Control ficticio ${i+1}`,ai_output:i?{}:fixture}).select('id').single();assert.ifError(error)
  let analysis=fixture
  if(i){await page.goto(base+`/consultations/${c.id}`);await page.getByText('Contexto para este análisis',{exact:true}).waitFor();const history=await (await page.request.get(base+`/api/consultations/${c.id}/context`)).json();const source=history.items.find(x=>x.consultationId===consultations[i-1]);assert(source);const saved=await post(`/api/consultations/${c.id}/context`,{operationId:crypto.randomUUID(),expectedContextId:null,expectedSummaryAt:null,preparedSummary:`Control ficticio ${i+1}`,references:[{consultationId:source.consultationId,signedAt:source.signedAt,redactions:[]}]});analysis={...fixture,metadata:{...fixture.metadata,promptVersion:'clinical-analysis.v3'},longitudinalContext:{snapshotId:saved.context.id,antecedentesConfirmados:saved.context.sources.map(x=>({consulta:x.consultationId,fecha:x.date,texto:x.preparedText})),historicosInciertos:[]}};assert.ifError((await admin.from('consultations').update({status:'ai_generated',ai_output:analysis}).eq('id',c.id)).error)}
  const oid=crypto.randomUUID(),result={...emptyMedicalResult(),triage:{origen:'sin_clasificacion',fundamento:'Sin clasificación en fixture'},observaciones:[{id:oid,referenciaConsulta:i?consultations[i-1]:null,referenciaObservacion:i?observations[i-1]:null,evolucion:i===0?'nuevo':i===1?'persistente':'resuelto',texto:`Observación ficticia control ${i+1}`},...(i===0?[{id:crypto.randomUUID(),referenciaConsulta:null,referenciaObservacion:null,evolucion:'nuevo',texto:'Observación no reevaluada ficticia'}]:[])]}
  await sign(c.id,analysis,result);consultations.push(c.id);observations.push(oid)
  if(!i){const created=await post(`/api/consultations/${c.id}/operations`,{kind:'episode',data:{operationId:crypto.randomUUID(),action:'create',procedure:'Procedimiento ficticio',date:null}});episode=created.value.id}
  await post(`/api/consultations/${c.id}/operations`,{kind:'episode',data:{operationId:crypto.randomUUID(),action:'link',episodeId:episode,linked:true}})
  console.log(`OK control posquirúrgico ${i+1}`)
 }
 await page.goto(base+`/consultations/${consultations[2]}`)
 await page.getByText('Contexto utilizado en el análisis',{exact:true}).waitFor()
 for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:900});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))}
 await page.setViewportSize({width:390,height:900})
 await page.goto(base+`/patients/${patient.id}`);await page.getByRole('heading',{name:'Timeline clínica y comparación'}).waitFor();const timeline=page.locator('section').filter({has:page.getByRole('heading',{name:'Timeline clínica y comparación'})}).last();await timeline.locator('details').nth(1).locator('summary').click();await timeline.locator('details').nth(2).locator('summary').click();await timeline.locator('details').nth(1).getByLabel('Comparar',{exact:true}).check();await timeline.locator('details').nth(2).getByLabel('Comparar',{exact:true}).check();await page.getByText('Observación no reevaluada ficticia: No reevaluado',{exact:true}).waitFor();await page.screenshot({path:out+'/comparacion-ficticia.png',fullPage:true})
 // Session/RLS caregiver workflow and immutable closure.
 const id=consultations[2],closure=await post(`/api/consultations/${id}/operations`,{kind:'closure',data:{operationId:crypto.randomUUID(),expectedVersion:0,indications:'Indicación ficticia',alarms:'Alarma ficticia',followUp:'Control ficticio',documents:['indicaciones']}})
 const caregiver=crypto.randomUUID();await post(`/api/consultations/${id}/operations`,{kind:'caregiver',data:{operationId:crypto.randomUUID(),id:caregiver,action:'authorize',name:'Cuidador ficticio',relationship:'Familiar',email:'cuidador@example.test',scope:['indicaciones'],authorization:'Autorización ficticia'}});await post(`/api/consultations/${id}/operations`,{kind:'caregiver',data:{operationId:crypto.randomUUID(),id:caregiver,action:'revoke'}})
 const op=await (await page.request.get(base+`/api/consultations/${id}/operations`)).json();assert(op.caregivers[0].revoked_at);assert.equal(op.closures[0].id,closure.value.id);assert(op.episodes[0].linked)
 // Legacy v1 review remains signable and its PDF remains readable.
 const {data:legacy,error:le}=await admin.from('consultations').insert({doctor_id:user.user.id,status:'ai_generated',ai_output:fixture}).select('id').single();assert.ifError(le)
 await sign(legacy.id,fixture,undefined)
 const legacyPdf=await page.request.get(base+`/api/consultations/${legacy.id}/final-report`);assert.equal(legacyPdf.status(),200);fs.writeFileSync(out+'/resultado-v1.pdf',await legacyPdf.body())
 // Two tabs both read the same empty review; only one can create it.
 const {data:concurrent,error:ce}=await admin.from('consultations').insert({doctor_id:user.user.id,status:'ai_generated',ai_output:fixture}).select('id').single();assert.ifError(ce)
 const initialReview=await (await page.request.get(base+`/api/consultations/${concurrent.id}/review`)).json()
 await post(`/api/consultations/${concurrent.id}/review`,{kind:'create',operationId:crypto.randomUUID(),previousGeneration:null,originalRef:initialReview.originalRef,content:packReview(fixture,states,'',{...emptyMedicalResult(),triage:{origen:'sin_clasificacion',fundamento:'Inicial ficticio'}})})
 const tab=await context.newPage();await Promise.all([page.goto(base+`/consultations/${concurrent.id}`),tab.goto(base+`/consultations/${concurrent.id}`)])
 await Promise.all([page.getByLabel('Fundamento del triage o de su ausencia').waitFor(),tab.getByLabel('Fundamento del triage o de su ausencia').waitFor()])
 await page.getByLabel('Fundamento del triage o de su ausencia').fill('Primera pestaña ficticia')
 const firstWrite=page.waitForResponse(r=>r.url().endsWith('/review')&&r.request().method()==='POST')
 await page.getByRole('button',{name:'Guardar revisión pendiente',exact:true}).click();assert.equal((await firstWrite).status(),200)
 await tab.getByLabel('Fundamento del triage o de su ausencia').fill('Segunda pestaña ficticia')
 const secondWrite=tab.waitForResponse(r=>r.url().endsWith('/review')&&r.request().method()==='POST')
 await tab.getByRole('button',{name:'Guardar revisión pendiente',exact:true}).click();assert.equal((await secondWrite).status(),409)
 await tab.getByRole('button',{name:'Consultar versión guardada',exact:true}).click()
 await tab.getByRole('heading',{name:'Comparación con la versión guardada',exact:true}).waitFor()
 assert.equal(await tab.getByLabel('Fundamento del triage o de su ausencia').inputValue(),'Segunda pestaña ficticia')
 await tab.close()
 fs.writeFileSync(out+'/longitudinal-browser.json',JSON.stringify({controls:3,episodeLinked:true,comparison:'persistent_and_not_reevaluated',caregiverRevoked:true,twoTabs:'conflict_detected',legacyPdf:true,provider:'fixture'},null,2)+'\n')
 console.log('OK: tres controles, comparación, episodios, cuidador revocado y dos pestañas')
}catch(error){fs.writeFileSync('/tmp/continuity-longitudinal-debug.txt',page.url()+'\n'+await page.locator('body').innerText());await page.screenshot({path:'/tmp/continuity-longitudinal-debug.png',fullPage:true});throw error}finally{await browser.close()}
