import {assert,fs,f,sql,q} from './lib/care-coordination-local.mjs'
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs')
const base='http://127.0.0.1:3125',out='docs/cuidador/evidence/cu-08/implementation',checks=[]
sql(`update public.care_profiles set name='Alex Prueba · Nombre extenso para verificar integrantes homónimos y referencias de vínculo persistentes' where user_id in (${q(f.accounts.owner.id)},${q(f.accounts.carer.id)})`)
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--no-sandbox']})
try {
 const ctx=await browser.newContext({viewport:{width:390,height:900},serviceWorkers:'block'});await ctx.route('**/*',r=>['127.0.0.1','localhost'].includes(new URL(r.request().url()).hostname)?r.continue():r.abort());const p=await ctx.newPage()
 await p.goto(base+'/login?care=1');await p.getByLabel('Tu email',{exact:true}).fill(f.accounts.owner.email);await p.getByLabel('Contraseña',{exact:true}).fill(f.accounts.owner.password);await p.getByRole('button',{name:'Ingresar →',exact:true}).click();await p.waitForURL(u=>u.pathname!='/login');await p.goto(`${base}/cuidado/${f.circleA}?schedule=${f.demo.sid}#integrantes`)
 await p.locator('#integrantes').getByText('Alex Prueba · Nombre extenso',{exact:false}).first().waitFor()
 for(const width of [320,390,1440]){await p.setViewportSize({width,height:900});await p.locator('#integrantes').scrollIntoViewIfNeeded();assert((await p.locator('#integrantes').innerText()).includes(f.ownerMembershipId.slice(0,8)));assert((await p.locator('#integrantes').innerText()).includes(f.carerMembershipId.slice(0,8)));await p.addScriptTag({path:'node_modules/axe-core/axe.min.js'});const violations=await p.evaluate(async()=> (await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}})).violations.map(v=>v.id));assert.equal(violations.length,0);assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await p.screenshot({path:`${out}/homonyms-${width}.png`});checks.push({width,violations,overflow:false})}
 // Existing proposal cancellation modal: keyboard-only entry and focus return.
 const button=p.getByRole('region',{name:'Coordinación de esta organización',exact:true}).getByRole('button',{name:'Cancelar propuesta',exact:true});await button.focus();await p.keyboard.press('Enter');await p.getByRole('dialog').waitFor();await p.keyboard.press('Escape');await p.getByRole('dialog').waitFor({state:'hidden'});assert(await button.evaluate(el=>el===document.activeElement));checks.push({keyboard:'Enter/Escape/focus return',passed:true})
 for(const suffix of ['',`?operation=${f.demo.sid}`]){const response=await fetch(`${base}/api/care/circles/${f.circleA}/coordination${suffix}`);assert.equal(response.status,401);assert(response.headers.get('cache-control').includes('no-store'))}
 checks.push({anonymous:'coordination read and receipt deny with no-store',passed:true})
 const targetCtx=await browser.newContext({viewport:{width:390,height:900},serviceWorkers:'block'})
 await targetCtx.route('**/*',r=>['127.0.0.1','localhost'].includes(new URL(r.request().url()).hostname)?r.continue():r.abort())
 const target=await targetCtx.newPage()
 await target.goto(base+'/login?care=1');await target.getByLabel('Tu email',{exact:true}).fill(f.accounts.carer.email);await target.getByLabel('Contraseña',{exact:true}).fill(f.accounts.carer.password);await target.getByRole('button',{name:'Ingresar →',exact:true}).click();await target.waitForURL(u=>u.pathname!='/login');await target.goto(`${base}/cuidado/${f.circleA}?schedule=${f.demo.sid}#seguimiento`)
 await target.getByRole('region',{name:'Coordinación de esta organización',exact:true}).getByRole('button',{name:'Revisar y aceptar',exact:true}).click()
 await target.getByRole('dialog').getByRole('button',{name:'Revisar operación',exact:true}).click()
 const scope=target.getByRole('dialog').getByText('El compromiso propuesto termina',{exact:false})
 await scope.waitFor()
 for(const width of [320,390,1440]){
  await target.setViewportSize({width,height:900});await scope.scrollIntoViewIfNeeded()
  await target.addScriptTag({path:'node_modules/axe-core/axe.min.js'})
  const violations=await target.evaluate(async()=> (await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}})).violations.map(v=>v.id))
  assert.equal(violations.length,0);assert(await target.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  // axe restores the focused modal title; capture the reviewed scope below it.
  await target.getByRole('dialog').evaluate(el=>{el.scrollTop=el.scrollHeight})
  await target.getByRole('dialog').getByRole('button',{name:'Confirmar aceptación',exact:true}).scrollIntoViewIfNeeded()
  await target.screenshot({path:`${out}/acceptance-scope-${width}.png`})
  checks.push({state:'acceptance scope and proposal expiry',width,violations,overflow:false})
 }
 await target.keyboard.press('Escape');await target.getByRole('dialog').waitFor({state:'hidden'})
} finally {await browser.close()}
fs.writeFileSync(`${out}/visual-extra.json`,JSON.stringify({checks,nativeDevices:false},null,2)+'\n');console.log('PASS long homonyms 320/390/1440, axe, keyboard/focus and anonymous protection')
