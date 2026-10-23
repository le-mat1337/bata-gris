// CU-09 ciclo de vida sobre la interfaz del rework (L8): notas privadas en el Diario y check-in en Bienestar.
import {assert,fs,f,command,setZone,make,sql,q,report,detail} from './lib/care-wellbeing-local.mjs'
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs')
const pass=report('lifecycle'),base='http://127.0.0.1:3125',ctx=await setZone(),note=make(ctx,'note',{text:'CU09_LIFECYCLE_PRIVATE'});assert.equal((await command(note)).status,200)
const NOTAS='/cuidado/diario',BIEN='/cuidado/bienestar',out=`${process.env.CARE_EVIDENCE_OUT||'docs/cuidador/evidence/cu-09'}/lifecycle`
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--no-sandbox']})
const browserContext=await browser.newContext({viewport:{width:390,height:900},serviceWorkers:'block'});await browserContext.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort())
const p=await browserContext.newPage();p.setDefaultTimeout(20000);p.on('dialog',d=>d.accept())
async function verify(){await p.evaluate(()=>window.dispatchEvent(new Event('focus')))}
const visible=t=>p.getByText(t,{exact:true}).first().waitFor()
try{
 await p.goto(base+'/login?care=1&modo=ingresar',{waitUntil:'networkidle'});await p.getByLabel('Tu email',{exact:true}).fill(f.accounts.owner.email);await p.getByLabel('Contraseña',{exact:true}).fill(f.accounts.owner.password);await p.getByRole('button',{name:'Ingresar',exact:true}).click();await p.waitForURL(u=>!u.pathname.startsWith('/login'),{timeout:60000})
 await p.goto(base+NOTAS);await visible(note.text)
 const cookies=await browserContext.cookies();assert.equal((await detail(note.id)).status,200)
 sql(`update public.care_memberships set revoked_at=clock_timestamp(),revoked_by=${q(f.accounts.admin.id)} where user_id=${q(f.accounts.owner.id)} and revoked_at is null`)
 await verify();await visible(note.text);await p.goto(base+'/cuidado');await p.getByRole('link',{name:'Tus notas privadas',exact:true}).click();await p.waitForURL(u=>u.pathname===NOTAS);await visible(note.text)
 sql(`update public.hospitals set active=false where id=${q(f.hospitalA)}`);await verify();await visible(note.text);sql(`update public.hospitals set active=true where id=${q(f.hospitalA)}`)
 pass('Same logged-in browser after last membership revocation and hospital disablement retains private notes in the Diario and the entry from «Tu espacio»')
 // Bienestar abierto en otra pestaña antes del bloqueo: también oculta su contenido privado.
 const bp=await browserContext.newPage();bp.setDefaultTimeout(20000);await bp.goto(base+BIEN);await bp.waitForFunction(()=>document.documentElement.dataset.wellbeingAccess==='verified')
 sql(`update auth.users set banned_until=clock_timestamp()+interval '1 day' where id=${q(f.accounts.owner.id)}`);await verify();await visible('Tu espacio privado no está habilitado para esta cuenta.');assert(!(await p.locator('body').innerText()).includes(note.text))
 await bp.evaluate(()=>window.dispatchEvent(new Event('focus')));await bp.getByText('Tu espacio no está habilitado para esta cuenta.',{exact:true}).waitFor();assert.equal(await bp.evaluate(()=>document.documentElement.dataset.wellbeingAccess),'blocked')
 const sameCookies=await browserContext.cookies();assert.deepEqual(sameCookies.filter(c=>c.name.includes('auth-token')).map(c=>c.value),cookies.filter(c=>c.name.includes('auth-token')).map(c=>c.value))
 for(const query of ['?view=note','?view=detail&id='+note.id,'?view=receipt&operation='+note.operationId]){const response=await browserContext.request.get(base+'/api/care/wellbeing'+query);assert.equal(response.status(),404);assert(response.headers()['cache-control'].includes('no-store'))}
 sql(`update auth.users set banned_until=null where id=${q(f.accounts.owner.id)}`);await bp.getByRole('button',{name:'Reintentar acceso',exact:true}).click();await bp.waitForFunction(()=>document.documentElement.dataset.wellbeingAccess==='verified');await bp.close()
 await p.getByRole('button',{name:'Reintentar',exact:true}).click();await visible(note.text)
 pass('Global ban with unchanged browser Auth cookie removes private DOM in the Diario and Bienestar and denies API detail/list/receipt; explicit retry after rehabilitation recovers only retained personal data')
 await browserContext.route('**/api/care/wellbeing?view=context',r=>r.fulfill({status:401,contentType:'application/json',body:'{"error":"injected expired session"}'}));await verify();await visible('La sesión venció. Volvé a ingresar.');assert(!(await p.locator('body').innerText()).includes(note.text));await browserContext.unroute('**/api/care/wellbeing?view=context');await p.getByRole('button',{name:'Reintentar',exact:true}).click();await visible(note.text)
 // Uncertain personal permission (503): the notes are hidden and inert; retrying with the same account keeps the draft.
 await p.getByRole('button',{name:'Nueva nota privada',exact:true}).click();await p.getByLabel('Tu nota',{exact:true}).fill('CU09_UNCERTAIN_DRAFT')
 await browserContext.route('**/api/care/wellbeing?view=context',r=>r.fulfill({status:503,contentType:'application/json',body:'{"error":"injected"}'}));await verify();await visible('No pudimos comprobar tu espacio privado. Reintentá con conexión.');assert.equal(await p.getByLabel('Tu nota',{exact:true}).isVisible(),false);assert.equal(await p.getByText(note.text,{exact:true}).first().isVisible(),false)
 await browserContext.unroute('**/api/care/wellbeing?view=context');await p.getByRole('button',{name:'Reintentar',exact:true}).click();await p.getByLabel('Tu nota',{exact:true}).waitFor();assert.equal(await p.getByLabel('Tu nota',{exact:true}).inputValue(),'CU09_UNCERTAIN_DRAFT');await p.getByRole('button',{name:'Descartar borrador',exact:true}).click()
 // The circle endpoint failing is unrelated to personal authorization; no request for a circle is made here.
 let circleCalls=0;await browserContext.route('**/api/care/circles/**',r=>{circleCalls++;return r.fulfill({status:503,body:'{}'})});await verify();await visible(note.text);assert.equal(circleCalls,0)
 const current=await (await browserContext.request.get(base+'/api/care/wellbeing?view=context')).json()
 await p.getByRole('button',{name:'Nueva nota privada',exact:true}).click();await p.getByLabel('Tu nota',{exact:true}).fill('CU09_CALENDAR_DRAFT')
 await browserContext.route('**/api/care/wellbeing?view=context',async r=>{const response=await r.fetch(),body=await response.json();return r.fulfill({response,json:{...body,today:'2099-01-01',earliestDay:'2098-12-02'}})});await verify();await p.getByText('Cambió el calendario personal.',{exact:false}).waitFor();assert.equal(await p.getByLabel('Tu nota',{exact:true}).inputValue(),'CU09_CALENDAR_DRAFT');await p.getByRole('button',{name:'Actualizar referencia para revisar',exact:true}).waitFor()
 await browserContext.unroute('**/api/care/wellbeing?view=context');await browserContext.unroute('**/api/care/circles/**');assert(current.today)
 pass('Injected session expiry clears notes; uncertain permission hides them and keeps the draft; independent circle failure cannot invalidate personal space; simulated day rollover preserves the draft for explicit rereview (server calendar rejection tested separately)')
 await p.getByRole('button',{name:'Revisar antes de guardar',exact:true}).click();await p.getByRole('dialog').waitFor();await p.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})));await p.getByRole('dialog').waitFor({state:'hidden',timeout:2000});await p.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));await p.getByRole('dialog').waitFor();await p.keyboard.press('Escape')
 pass('Private review modal is concealed on pagehide and restored on pageshow after revalidation')
 fs.mkdirSync(out,{recursive:true});await p.screenshot({path:`${out}/retained-draft-390.png`,fullPage:true})
}catch(e){fs.writeFileSync("/tmp/cu09-lifecycle-failure.txt",await p.locator("body").innerText().catch(()=>''),{mode:0o600});throw e}finally{sql(`update auth.users set banned_until=null where id=${q(f.accounts.owner.id)};update public.hospitals set active=true where id=${q(f.hospitalA)}`);await browser.close()}
