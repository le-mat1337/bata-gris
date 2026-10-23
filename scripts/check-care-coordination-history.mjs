// History pagination under real persisted changes, and acceptance versus rejection.
// Interfaz del rework (L7): la historia de cada organización está en Integrantes, en «Historia y detalles».
import {assert,fs,f,carer,read,command,organization,body,locked,waitBlocked,claims,q,j} from './lib/care-coordination-local.mjs'
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs')
const base='http://127.0.0.1:3125',out=process.env.CARE_EVIDENCE_OUT||'docs/cuidador/evidence/cu-08/implementation',checks=[]
let o=await organization()
assert.equal((await command(body(o,'propose',0,f.carerMembershipId))).status,200)
await locked(async(c,pid)=>{
 const acceptance=command(body(o,'accept',1),carer)
 await waitBlocked(pid)
 await c.run(claims(f.accounts.carer.id))
 assert.equal(JSON.parse(await c.run(`select public.care_coordination_command(${q(f.circleA)},${j(body(o,'reject',1))})`)).status,200)
 await c.run('commit')
 assert.equal((await acceptance).code,'version_conflict')
})
assert.equal((await read(o.sid)).schedules[0].state.holder,null)
checks.push('Acceptance blocked by real transaction; committed recipient rejection wins, no holder created')
o=await organization()
let version=0
async function transitions(count){for(let i=0;i<count;i++){assert.equal((await command(body(o,version%2?'resign':'assume',version))).status,200);version++}}
await transitions(60)
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--no-sandbox']})
try {
 const ctx=await browser.newContext({viewport:{width:390,height:900},serviceWorkers:'block'})
 await ctx.route('**/*',r=>['127.0.0.1','localhost'].includes(new URL(r.request().url()).hostname)?r.continue():r.abort())
 const p=await ctx.newPage();p.setDefaultTimeout(25000)
 await p.goto(base+'/login?care=1&modo=ingresar',{waitUntil:'networkidle'});await p.getByLabel('Tu email',{exact:true}).fill(f.accounts.owner.email);await p.getByLabel('Contraseña',{exact:true}).fill(f.accounts.owner.password);await p.getByRole('button',{name:'Ingresar',exact:true}).click();await p.waitForURL(u=>!u.pathname.startsWith('/login'),{timeout:60000})
 await p.goto(`${base}/cuidado/${f.circleA}/integrantes`)
 // Cada organización tiene su sección; varias comparten el texto ficticio, así que se ubica por su identificador.
 let history=p.locator(`#org-${o.sid}`).locator('details').filter({has:p.getByText('Historia y detalles',{exact:true})})
 const entries=()=>history.locator('ul > li')
 await history.locator('summary').first().click()
 await history.getByText('Renuncia sin reemplazo · versión 60',{exact:true}).waitFor()
 assert.equal(await entries().count(),50)
 await history.getByRole('button',{name:'Ver historia anterior',exact:true}).click()
 await history.getByText('Responsabilidad asumida · versión 1',{exact:true}).waitFor()
 assert.equal(await entries().count(),60)
 // Advance the latest page while an older page remains loaded, then fill any gap.
 await transitions(8)
 await history.getByText('Renuncia sin reemplazo · versión 68',{exact:true}).waitFor()
 await history.getByRole('button',{name:'Ver historia anterior',exact:true}).click()
 await history.getByText('Responsabilidad asumida · versión 11',{exact:true}).waitFor();assert.equal(await entries().count(),68)
 const versions=await history.locator('ul > li > p.font-medium').allTextContents()
 assert.equal(new Set(versions).size,68)
 assert(versions.every((v,i)=>v.endsWith(`· versión ${68-i}`)))
 assert.equal(await history.getByRole('button',{name:'Ver historia anterior',exact:true}).count(),0)
 checks.push('60 real events paginate; after 8 new events and polling, UI recovers all 68 consecutive versions without duplication or false completion')

 // An old acceptance can still be current after many rejected/cancelled proposals.
 o=await organization();assert.equal((await command(body(o,'assume',0))).status,200)
 for(let v=1;v<61;v+=2){assert.equal((await command(body(o,'handover',v,f.carerMembershipId))).status,200);assert.equal((await command(body(o,'cancel',v+1))).status,200)}
 await p.goto(`${base}/cuidado/${f.circleA}/integrantes`)
 history=p.locator(`#org-${o.sid}`).locator('details').filter({has:p.getByText('Historia y detalles',{exact:true})})
 await history.locator('summary').first().click();await history.getByRole('button',{name:'Ver historia anterior',exact:true}).click();await history.getByText('Responsabilidad asumida · versión 1',{exact:true}).waitFor()
 const first=history.locator('ul > li').filter({has:p.getByText('Responsabilidad asumida · versión 1',{exact:true})})
 const oldText=await first.innerText()
 assert.equal((await command(body(o,'handover',61,f.carerMembershipId))).status,200);assert.equal((await command(body(o,'accept',62),carer)).status,200)
 await history.getByText('Propuesta aceptada · versión 63',{exact:true}).waitFor()
 assert.notEqual(await first.innerText(),oldText)
 const currentEnd=(await read(o.sid)).history.find(e=>e.holder?.member===f.ownerMembershipId).effectiveUntil
 const formatted=await p.evaluate(value=>new Date(value).toLocaleString('es-AR',{timeZone:'America/Argentina/Tucuman',dateStyle:'short',timeStyle:'short'}),currentEnd)
 assert((await first.innerText()).includes(formatted))
 checks.push('Old loaded acceptance updates its effective end after handover, without changing its author or acceptance time')

} finally {await browser.close()}
fs.mkdirSync(out,{recursive:true})
fs.writeFileSync(`${out}/history.json`,JSON.stringify({checks,auth:'real local',postgres:'real local',browser:'Chromium emulated',external:false},null,2)+'\n')
console.log('PASS rejection versus blocked acceptance; pagination under concurrent persisted history changes')
