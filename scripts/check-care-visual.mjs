// Final matching-size evidence and actual computed-style comparison against the original HTML.
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {createClient} from '@supabase/supabase-js'
import {load} from './lib/load-ts.mjs'
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs')
const s=JSON.parse(fs.readFileSync('/tmp/batagris-supabase-status.json')),f=JSON.parse(fs.readFileSync('/tmp/cu01-fixtures.json'))
assert.equal(s.API_URL,'http://127.0.0.1:55321');const base='http://127.0.0.1:3125'
const svc=createClient(s.API_URL,s.SERVICE_ROLE_KEY,{auth:{persistSession:false}}),ok=r=>{assert.ifError(r.error);return r.data}
const {generateInviteToken,hashInviteToken}=load('lib/admin/tokens.ts'),root='docs/cuidador/evidence/cu-01',out=root+'/implementation'
const ref=JSON.parse(fs.readFileSync(root+'/reference/results.json','utf8'))
assert(ref.every(r=>r.fontsLoaded),'The original must have its actual fonts loaded')
const invited=async email=>{const token=generateInviteToken();const r=ok(await svc.rpc('care_admin_command',{p_actor:f.accounts.admin.id,p_command:{kind:'invite',input:{operationId:randomUUID(),patientId:f.patientA,hospitalId:f.hospitalA,email,name:'Camila Prueba',role:'caregiver',relationship:'Familia',authorizedBy:'patient',authorizationReference:'Nueva autorización ficticia para recorrido local'}},p_token_hash:hashInviteToken(token)}));assert.equal(r.status,200);return {token,...r}}
// A new invitation after revocation creates NEW history, never restores the old row.
const existing=ok(await svc.from('care_memberships').select('id').eq('circle_id',f.circleA).eq('user_id',f.accounts.care.id).is('revoked_at',null))
if(!existing.length){const i=await invited(f.accounts.care.email);assert.equal(ok(await svc.rpc('care_accept',{p_hash:hashInviteToken(i.token),p_user:f.accounts.care.id})).status,200)}
const preview=await invited(`cu01-preview-${randomUUID()}@example.invalid`)
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--no-sandbox']})
const report=[]
try {
 const context=await browser.newContext({viewport:{width:390,height:900},serviceWorkers:'block'})
 await context.route('**/*',r=>['127.0.0.1','localhost'].includes(new URL(r.request().url()).hostname)?r.continue():r.abort())
 const page=await context.newPage()
 for(const width of [320,390,1440]){
  await page.setViewportSize({width,height:900});await page.goto(`${base}/invite/care/${preview.token}`);await page.evaluate(()=>document.fonts.ready)
  const metrics=await page.evaluate(()=>{const measure=selector=>{const el=document.querySelector(selector),s=getComputedStyle(el);return Object.fromEntries(['fontSize','fontWeight','padding','borderRadius','backgroundColor','color'].map(k=>[k,s[k]]))};return {input:measure('#care-password'),button:measure('.care-btn'),title:measure('h1')}})
  assert.deepEqual(metrics,ref.find(r=>r.width===width).metrics,'Input/button/title typography, padding, radii and colors match original')
  assert(await page.evaluate(()=>document.fonts.check('400 16px CareDM')&&document.fonts.check('500 16px CareDM')&&document.fonts.check('700 16px CareSyne')))
  await page.screenshot({path:`${out}/signup-${width}.png`,fullPage:true,animations:'disabled'})
  await page.getByRole('link',{name:'Ingresá',exact:true}).click();await page.getByLabel('Tu email').waitFor();await page.screenshot({path:`${out}/login-${width}.png`,fullPage:true,animations:'disabled'})
  report.push({width,sharedStylesMatch:true,metrics,fontsLoaded:true})
 }
 await page.getByLabel('Tu email').fill(f.accounts.care.email);await page.getByLabel('Contraseña',{exact:true}).fill(f.accounts.care.password)
 // This preview belongs to a different recipient; login preserves the invitation until explicitly leaving it.
 await page.getByRole('button',{name:'Ingresar →'}).click();await page.getByText('Esta invitación corresponde a otra cuenta.',{exact:false}).waitFor();await page.goto(base+'/cuidado');await page.locator('.care-patient-link').nth(1).waitFor()
 for(const width of [320,390,1440]){
  await page.setViewportSize({width,height:900});await page.goto(base+'/cuidado');await page.locator('.care-patient-link').nth(1).waitFor();await page.screenshot({path:`${out}/list-${width}.png`,fullPage:true,animations:'disabled'})
  await page.locator(`.care-patient-link[href='/cuidado/${f.circleA}']`).click();await page.locator('.care-detail').waitFor();await page.screenshot({path:`${out}/detail-${width}.png`,fullPage:true,animations:'disabled'})
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));assert.equal(await page.locator('.care-circle').first().evaluate(n=>n.getBoundingClientRect().width),76)
  await page.locator(`.care-nav-person[href='/cuidado/${f.circleB}']`).focus();await page.keyboard.press('Enter');await page.locator('.care-detail').getByText('Hospital CU Sur',{exact:true}).waitFor();assert.equal(await page.locator('.care-detail').getByText('Hospital CU Norte',{exact:true}).count(),0)
  await page.getByRole('button',{name:'Salir',exact:true}).click();await page.getByRole('alertdialog').waitFor();await page.screenshot({path:`${out}/logout-${width}.png`,fullPage:true,animations:'disabled'});await page.keyboard.press('Escape');await page.getByRole('alertdialog').waitFor({state:'hidden'})
  // Accessibility tree and axe are technical checks; no claim of a physical screen-reader session.
  await page.addScriptTag({path:'node_modules/axe-core/axe.min.js'});const violations=await page.evaluate(async()=>{const r=await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}});return r.violations.map(v=>({id:v.id,targets:v.nodes.map(n=>n.target)}))});assert.deepEqual(violations,[])
  report.find(r=>r.width===width).portalAxeViolations=violations
  fs.writeFileSync(`${out}/accessibility-tree-${width}.txt`,await page.locator('body').ariaSnapshot())
 }
  await page.getByRole('button',{name:'Salir',exact:true}).click()
  await page.getByRole('button',{name:'Cerrar sesión',exact:true}).click()
  await page.waitForURL(base+'/login?care=1')
  assert.equal((await context.request.get(base+'/api/care/session')).status(),401)
  await svc.rpc('care_admin_command',{p_actor:f.accounts.admin.id,p_command:{kind:'revoke_invitation',operationId:randomUUID(),invitationId:preview.id}})
 fs.writeFileSync(`${out}/visual-report.json`,JSON.stringify(report,null,2)+'\n')
 const sections=[['signup','Crear cuenta'],['login','Ingresar'],['detail','Paciente seleccionado'],['list','Selección explícita']]
 const markup=sections.map(([state,title])=>[320,390,1440].map(w=>`<section><h2>${title} · ${w} px</h2><div class="pair"><figure><figcaption>HTML original</figcaption><img src="reference/${state==='list'||state==='detail'?'selection':state}-${w}.png" alt="HTML original ${title} ${w} px"></figure><figure><figcaption>CU-01 · adaptaciones documentadas</figcaption><img src="implementation/${state}-${w}.png" alt="CU-01 ${title} ${w} px"></figure></div></section>`).join('')).join('')
 fs.writeFileSync(root+'/comparacion.html',`<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>CU-01 · comparación con el HTML</title><style>body{font:16px system-ui;background:#fbfafd;color:#211a2e;margin:24px}section{margin:40px 0}.pair{display:flex;gap:20px;align-items:start;overflow:auto}figure{margin:0;flex:1;min-width:300px}img{width:100%;height:auto;border:1px solid #ddd}figcaption{margin-bottom:8px}</style><h1>CU-01 · comparación visual</h1><p>Referencias aisladas con servicios externos bloqueados. Misma tipografía y anchos. Invitación administrativa, datos mínimos y funciones futuras excluidas; ver CORRESPONDENCIA.md.</p>${markup}</html>`)
 console.log('PASS exact shared form metrics, local fonts, 76px selectors, 320/390/1440, context switching by keyboard and axe; comparison gallery generated')
} finally {await browser.close()}
