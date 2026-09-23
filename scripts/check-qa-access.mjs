// Complemento de regresión: permisos HTTP reales, perfil y tokens administrativos.
import fs from 'node:fs'
import assert from 'node:assert/strict'
import { randomBytes, createHash } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { localTestSettings } from './lib/local-test-settings.mjs'
import { fixture } from './fixtures/ux04b.mjs'
process.env.QA_ISOLATED = '1'
const s = localTestSettings(), base = 'http://127.0.0.1:3110'
const out = 'docs/ux/evidence/qa-integral-2026-09-23/local/access'
fs.mkdirSync(out,{recursive:true})
const admin = createClient(s.API_URL,s.SERVICE_ROLE_KEY,{auth:{persistSession:false}})
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || '/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs')
const browser = await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--no-sandbox']})
const results=[], ids=[]
function check(label){results.push(label);fs.writeFileSync(out+'/results.json',JSON.stringify(results,null,2)+'\n');console.log('OK:',label)}
async function account(profile=true){
  const email=`qa-access-${randomBytes(8).toString('hex')}@example.test`,password=randomBytes(24).toString('base64url')
  const {data,error}=await admin.auth.admin.createUser({email,password,email_confirm:true});assert.ifError(error)
  const id=data.user.id;ids.push(id)
  if(profile)assert.ifError((await admin.from('doctors').insert({id,email,name:'Profesional ficticio QA acceso',license_number:'QA-ACCESO'})).error)
  const context=await browser.newContext({locale:'es-AR'}),page=await context.newPage();page.setDefaultTimeout(20000)
  await page.goto(base+'/login');await page.getByLabel('Email',{exact:true}).fill(email);await page.getByLabel('Contraseña',{exact:true}).fill(password);await page.getByRole('button',{name:'Iniciar sesión',exact:true}).click();await page.waitForURL(u=>u.pathname!='/login')
  return {id,email,password,page,context}
}
try {
  const a=await account(),b=await account()
  const created=await a.page.request.post(base+'/api/consultations',{data:{patient:{kind:'new',data:{firstName:'Paciente ficticio',lastName:'QA acceso'}}}});assert.equal(created.status(),200)
  const {consultationId:id}=await created.json();const c=(await(await a.page.request.get(base+`/api/consultations/${id}`)).json()).consultation
  const paths=[`/api/consultations/${id}`,`/api/consultations/${id}/context`,`/api/consultations/${id}/operations`,`/api/consultations/${id}/review`,`/api/consultations/${id}/final-report`,`/api/patients/${c.patient.id}`,`/api/patients/${c.patient.id}/timeline`]
  const anon=await browser.newContext()
  for(const path of paths){assert.equal((await b.page.request.get(base+path)).status(),404,path);assert.equal((await anon.request.get(base+path)).status(),401,path)}
  for(const suffix of ['context','operations','review']){const r=await a.page.request.get(base+`/api/consultations/${id}/${suffix}`);assert.match(r.headers()['cache-control'],/no-store/)}
  check('Dos médicos: consulta, paciente, contexto, operaciones, parcial, PDF y timeline ajenos 404; anónimos 401; respuestas propias no-store')
  const denied=await b.page.request.patch(base+`/api/consultations/${id}/summary`,{data:{clinicalSummary:'Cambio ajeno ficticio'}});assert.equal(denied.status(),404)
  assert.equal((await admin.from('consultations').select('clinical_summary').eq('id',id).single()).data.clinical_summary,null)
  // Comprobar RLS también contra la API de datos, sin service role.
  const session=createClient(s.API_URL,s.ANON_KEY,{auth:{persistSession:false}});assert.ifError((await session.auth.signInWithPassword({email:b.email,password:b.password})).error)
  const hidden=await session.from('consultations').select('id').eq('id',id);assert.ifError(hidden.error);assert.deepEqual(hidden.data,[])
  assert((await session.from('doctors').update({email:'alterado@example.test'}).eq('id',b.id)).error)
  assert((await session.from('doctors').update({deactivated_at:new Date().toISOString()}).eq('id',b.id)).error)
  check('RLS oculta consulta ajena y permisos impiden modificar email o estado de cuenta desde sesión médica')
  await a.page.goto(base+'/profile');await a.page.getByLabel('Nombre y apellido',{exact:true}).fill('Perfil ficticio corregido');await a.page.getByLabel('Matrícula',{exact:true}).fill('QA-NUEVA');await a.page.getByRole('button',{name:'Guardar perfil',exact:true}).click();await a.page.waitForURL(base+'/')
  const saved=(await admin.from('doctors').select('name,license_number,email').eq('id',a.id).single()).data;assert.equal(saved.name,'Perfil ficticio corregido');assert.equal(saved.license_number,'QA-NUEVA');assert.equal(saved.email,a.email)
  check('Edición real del perfil guarda nombre/matrícula y conserva identidad; regresión del error 42501')
  const bootstrap=await account(false)
  await bootstrap.page.goto(base+'/profile');assert.equal(await bootstrap.page.getByRole('button',{name:'Guardar perfil'}).count(),0)
  assert.ifError((await admin.from('admin_users').insert({user_id:bootstrap.id,email:bootstrap.email})).error)
  await bootstrap.page.reload();await bootstrap.page.getByLabel('Nombre y apellido',{exact:true}).fill('Admin ficticio bootstrap');await bootstrap.page.getByLabel('Matrícula',{exact:true}).fill('QA-ADMIN');await bootstrap.page.getByRole('button',{name:'Guardar perfil',exact:true}).click();await bootstrap.page.waitForURL(base+'/')
  assert((await admin.from('doctors').select('id').eq('id',bootstrap.id).single()).data)
  check('Usuario sin perfil no obtiene formulario; administrador explícito puede crear su propio perfil')
  for(const kind of ['invite','reset'])for(const state of ['revoked','expired']){
    const token=randomBytes(32).toString('hex'),hash=createHash('sha256').update(token).digest('hex')
    const common={token_hash:hash,status:state==='expired'?'pending':'revoked',expires_at:new Date(Date.now()+(state==='expired'?-60000:3600000)).toISOString()}
    const table=kind==='invite'?'doctor_invitations':'password_reset_requests'
    const payload=kind==='invite'?{...common,email:`qa-token-${randomBytes(6).toString('hex')}@example.test`,name:'Invitado ficticio',license_number:'QA-TOKEN',invited_by:bootstrap.id}:{...common,doctor_id:a.id,created_by:bootstrap.id}
    const row=await admin.from(table).insert(payload).select('id').single();assert.ifError(row.error)
    const page=await anon.newPage();await page.goto(base+(kind==='invite'?'/invite/':'/reset-password/')+token);await page.getByText(kind==='invite'?'Invitación no disponible':'Enlace no disponible',{exact:true}).waitFor();assert.equal(await page.locator('input[type=password]').count(),0);await page.close()
  }
  check('Invitación y reset revocados/vencidos rechazan acceso al formulario sin ejecutar acciones')
  assert.ifError((await admin.from('consultations').update({status:'ai_generated',clinical_summary:'Resumen ficticio',ai_output:fixture}).eq('id',id)).error)
  const feedback=await a.page.request.patch(base+`/api/consultations/${id}/ai-feedback`,{data:{rating:'useful',comment:'Comentario ficticio QA'}})
  assert.equal(feedback.status(),200)
  assert.deepEqual((await admin.from('consultations').select('ai_output').eq('id',id).single()).data.ai_output,fixture)
  check('Feedback IA real conserva inmutable el análisis original')
  assert.ifError((await admin.from('doctors').update({deactivated_at:new Date().toISOString()}).eq('id',a.id)).error)
  for(const suffix of ['context','operations','review'])assert.equal((await a.page.request.get(base+`/api/consultations/${id}/${suffix}`)).status(),403)
  check('Sesión previamente abierta de médico desactivado recibe 403 en endpoints clínicos nuevos')
}catch(error){console.error('Fallo de QA acceso:',error.name);fs.writeFileSync(out+'/failure.json',JSON.stringify({type:error.name,completed:results.length},null,2));process.exitCode=1}
finally{fs.writeFileSync(out+'/fixtures.json',JSON.stringify({doctorIds:ids},null,2)+'\n');await browser.close()}
