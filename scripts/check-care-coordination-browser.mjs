// CU-08 en el navegador, sobre la interfaz del rework (L7): coordinación por organización en Integrantes
// («Quién se ocupa») y el registro de lo ocurrido en Hábitos. Auth/Postgres/aplicación locales reales.
import {assert,fs,f,read,command,organization,body,save,sql,q} from './lib/care-coordination-local.mjs'
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs')
const base='http://127.0.0.1:3125',out=process.env.CARE_EVIDENCE_OUT||'docs/cuidador/evidence/cu-08/implementation';fs.mkdirSync(out,{recursive:true})
const o=await organization();f.demo=o;save()
const results=[],visual=[],accessibility=[]
const pass=name=>{results.push(name);fs.writeFileSync(`${out}/results.json`,JSON.stringify({results,visual,accessibility,real:'Auth/Postgres/application',simulated:['lost response after commit','late response','permission uncertainty'],external:false},null,2)+'\n');console.log('PASS',name)}
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--no-sandbox']})
let a,b
async function context(who){const ctx=await browser.newContext({viewport:{width:1440,height:1000},serviceWorkers:'block'});await ctx.route('**/*',r=>['127.0.0.1','localhost'].includes(new URL(r.request().url()).hostname)?r.continue():r.abort());const page=await ctx.newPage();page.setDefaultTimeout(20000);await page.goto(base+'/login?care=1&modo=ingresar',{waitUntil:'networkidle'});await page.getByLabel('Tu email',{exact:true}).fill(f.accounts[who].email);await page.getByLabel('Contraseña',{exact:true}).fill(f.accounts[who].password);await page.getByRole('button',{name:'Ingresar',exact:true}).click();await page.waitForURL(u=>!u.pathname.startsWith('/login'),{timeout:60000});await page.goto(members());return {ctx,page}}
const members=(circle=f.circleA)=>`${base}/cuidado/${circle}/integrantes`
const panel=p=>p.getByRole('region',{name:/^Quién se ocupa: Acción ficticia para coordinar/})
async function snap(p,name){await p.addScriptTag({path:'node_modules/axe-core/axe.min.js'});const violations=await p.evaluate(async()=> (await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa']}})).violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)})));accessibility.push({name,violations});assert.equal(violations.length,0,JSON.stringify(violations));const width=p.viewportSize().width,scroll=await p.evaluate(()=>document.documentElement.scrollWidth);assert(scroll<=width,`${name}: ${scroll}>${width}`);await p.screenshot({path:`${out}/${name}.png`});visual.push({name,width,scroll})}
const CONFIRM=/^Confirmar( aceptación)?$/
async function review(p){await p.getByRole('dialog').getByRole('button',{name:'Revisar',exact:true}).click();await p.getByRole('dialog').getByRole('button',{name:CONFIRM}).waitFor()}
async function confirm(p){await p.getByRole('dialog').getByRole('button',{name:CONFIRM}).click();await p.getByRole('dialog').waitFor({state:'hidden'})}
try {
 a=await context('owner');b=await context('carer');const ap=a.page,bp=b.page
 await panel(ap).getByRole('button',{name:'Proponer a otra persona',exact:true}).click();await ap.getByLabel('Integrante destinatario',{exact:true}).selectOption(f.carerMembershipId);await ap.getByLabel('Último día inclusive',{exact:false}).fill(o.day)
 const selection=ap.getByLabel('Integrante destinatario',{exact:true});await selection.focus();const el=await selection.elementHandle();await ap.waitForTimeout(16000);assert(await el.evaluate(n=>n===document.activeElement));assert.equal(await selection.inputValue(),f.carerMembershipId)
 await review(ap)
 for(const width of [320,390,1440]){await ap.setViewportSize({width,height:900});await snap(ap,`proposal-${width}`)}
 await ap.keyboard.press('Escape');await ap.getByRole('dialog').waitFor({state:'hidden'});assert.equal((await read(o.sid)).history.length,0)
 await panel(ap).getByRole('button',{name:'Proponer a otra persona',exact:true}).click();await ap.getByLabel('Integrante destinatario',{exact:true}).selectOption(f.carerMembershipId);await ap.getByLabel('Último día inclusive',{exact:false}).fill(o.day);await review(ap)
 let lost=false;await a.ctx.route(`**/api/care/circles/${f.circleA}/coordination`,async r=>{if(r.request().method()==='POST'&&!lost){lost=true;const response=await r.fetch();assert.equal(response.status(),200);return r.abort()}return r.continue()})
 await ap.getByRole('dialog').getByRole('button',{name:CONFIRM}).click();await ap.getByRole('button',{name:'Consultar recibo',exact:true}).waitFor();await ap.waitForFunction(()=>[...document.querySelectorAll('button')].some(b=>b.textContent==='Consultar recibo'&&!b.disabled));assert.equal((await read(o.sid)).history.length,1);await ap.getByRole('button',{name:'Consultar recibo',exact:true}).click();await ap.getByRole('dialog').waitFor({state:'hidden'});await a.ctx.unroute(`**/api/care/circles/${f.circleA}/coordination`)
 await bp.reload();await panel(bp).getByRole('button',{name:'Revisar y aceptar',exact:true}).click();await review(bp);assert((await bp.getByRole('dialog').innerText()).includes('El compromiso propuesto termina'));assert((await bp.getByRole('dialog').innerText()).includes('La propuesta vence'));await confirm(bp)
 let d=await read(o.sid);assert.equal(d.schedules[0].state.holder.member,f.carerMembershipId)
 pass('Reviewed proposal, 15-second poll preserves focus/selection, Escape does not save, lost commit response recovered; separate B session accepts')
 await ap.goto(`${base}/cuidado/${f.circleA}/habitos?schedule=${o.sid}`);const follow=ap.getByRole('region',{name:'Seguimiento cotidiano'});await follow.getByRole('button',{name:'Registrar lo ocurrido',exact:true}).first().click();await follow.getByLabel('Confirmo esta declaración y su fecha; no reemplaza una revisión médica.',{exact:true}).check();await follow.getByRole('button',{name:'Guardar declaración',exact:true}).click();await follow.getByRole('button',{name:'Consultar / corregir registro',exact:true}).first().waitFor()
 assert.equal(sql(`select count(*) from public.care_declarations where schedule_id=${q(o.sid)}`),'1');assert.equal(sql(`select snapshot->>'actor' from public.care_declarations where schedule_id=${q(o.sid)}`),f.accounts.owner.id)
 await bp.reload();await panel(bp).getByRole('button',{name:'Pedir relevo',exact:true}).click();await bp.getByLabel('Integrante destinatario',{exact:true}).selectOption(f.ownerMembershipId);await review(bp);await confirm(bp)
 await ap.goto(members());await panel(ap).getByText('sigue a cargo mientras espera',{exact:false}).waitFor();assert((await panel(ap).innerText()).includes('sigue a cargo mientras espera'));await panel(ap).getByRole('button',{name:'Revisar y aceptar',exact:true}).click();await review(ap);await confirm(ap)
 d=await read(o.sid);assert.equal(d.schedules[0].state.holder.member,f.ownerMembershipId);assert.equal(d.history.length,4);assert.equal(sql(`select count(*) from public.care_declarations where schedule_id=${q(o.sid)}`),'1')
 await panel(ap).getByText('Historia y detalles',{exact:true}).click()
 for(const width of [320,390,1440]){await ap.setViewportSize({width,height:900});await panel(ap).scrollIntoViewIfNeeded();await snap(ap,`history-${width}`)}
 pass('A records result while B responsible; B proposes handover and remains responsible until A explicitly accepts; unique result and historical effective periods')
 // Role/source/origin/limits at API, no hidden UI-only permission.
 const endpoint=`${base}/api/care/circles/${f.circleA}/coordination`
 const api=await a.ctx.request.get(endpoint);assert.equal(api.status(),200);assert(api.headers()['cache-control'].includes('no-store'))
 assert.equal((await a.ctx.request.post(endpoint,{headers:{origin:'https://invalid.example'},data:body(o,'resign',4)})).status(),400)
 assert.equal((await a.ctx.request.post(endpoint,{headers:{origin:base},data:{...body(o,'resign',4),actor:f.accounts.carer.id}})).status(),400)
 assert.equal((await a.ctx.request.post(endpoint,{headers:{origin:base},data:'x'.repeat(9000)})).status(),413)
 // Conflict while dialog stays open: preserve review, require review again.
 await panel(ap).getByRole('button',{name:'Pedir relevo',exact:true}).click();await ap.getByLabel('Integrante destinatario',{exact:true}).selectOption(f.carerMembershipId);await review(ap)
 assert.equal((await command(body(o,'resign',4))).status,200)
 await ap.getByRole('dialog').getByRole('button',{name:CONFIRM}).click();await ap.getByRole('dialog').getByText('Otra persona cambió la coordinación.',{exact:false}).waitFor();assert(await ap.getByRole('button',{name:'Volver a revisar',exact:true}).isVisible());await ap.keyboard.press('Escape')
 pass('Private no-store API rejects wrong origin, forged actor and oversized body; version conflict stays reviewable')
 await ap.reload();await panel(ap).getByRole('button',{name:'Asumir',exact:true}).click();await ap.getByLabel('Último día inclusive',{exact:false}).fill(o.day)
 await a.ctx.route('**/api/care/session',r=>r.fulfill({status:503,contentType:'application/json',body:'{"error":"test"}'}));await ap.evaluate(()=>window.dispatchEvent(new Event('focus')));await ap.getByText('No pudimos comprobar tu acceso.',{exact:true}).waitFor();assert.equal(await ap.getByRole('dialog').count(),0);assert.equal(await panel(ap).isVisible(),false);await a.ctx.unroute('**/api/care/session');await ap.reload()
 // Delayed response from the former circle cannot populate the new one.
 let release,received;const waiting=new Promise(r=>received=r),gate=new Promise(r=>release=r)
 await a.ctx.route(`**/api/care/circles/${f.circleA}/coordination*`,async route=>{const response=await route.fetch();received();await gate;await route.fulfill({response}).catch(()=>{})})
 await ap.reload({waitUntil:'domcontentloaded'});await waiting;await ap.goto(members(f.circleB));release();await a.ctx.unroute(`**/api/care/circles/${f.circleA}/coordination*`);await ap.locator('#integrantes').getByText('Proponer una responsabilidad no agrega integrantes.',{exact:false}).waitFor();assert(!(await ap.locator('body').innerText()).includes(f.carerMembershipId.slice(0,8)))
 assert.equal(await ap.evaluate(()=>Object.keys(localStorage).length+Object.keys(sessionStorage).length),0)
 pass('Uncertain permission hides modal and content; late previous-circle response discarded; no clinical browser storage')
 // Leave the demo with a pending proposal for the second session.
 assert.equal((await command(body(o,'propose',5,f.carerMembershipId))).status,200);f.demoVersion=6;save()
 sql(`update public.care_profiles set name='Alex Prueba · Nombre extenso para verificar integrantes homónimos y referencias de vínculo persistentes' where user_id in (${q(f.accounts.owner.id)},${q(f.accounts.carer.id)})`)
 await ap.goto(members());await ap.locator('#integrantes').getByText('Proponer una responsabilidad no agrega integrantes.',{exact:false}).waitFor()
 for(const width of [320,390,1440]){await ap.setViewportSize({width,height:900});await ap.locator('#integrantes').scrollIntoViewIfNeeded();await snap(ap,`members-${width}`)}
 pass('Reload and second session retain persisted coordination; responsive members/proposal/history 320/390/1440 and axe')
} catch(e){for(const [name,c] of [['a',a],['b',b]])if(c){fs.writeFileSync(`/tmp/cu08-browser-${name}.txt`,await c.page.locator('body').innerText().catch(()=>''),{mode:0o600});await c.page.screenshot({path:`${out}/failure-${name}.png`}).catch(()=>{})}throw e} finally{await browser.close()}
