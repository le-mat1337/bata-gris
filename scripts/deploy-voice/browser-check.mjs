import fs from 'node:fs'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {encounters,patients} from './manifest.mjs'
assert(process.argv.includes('--confirm-cloud-demo'))
const base=process.env.VOICE_CLOUD_BASE||'https://batagris-8qq732pna-bata-gris1.vercel.app'
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs')
const bypass=fs.readFileSync('/tmp/cloud-voice-vercel-bypass','utf8'),cookies=JSON.parse(fs.readFileSync('/tmp/cloud-voice-browser-session.json','utf8'))
const out='docs/ux/evidence/cloud-voice',checks=[],errors=[]
const browser=await chromium.launch({headless:true}),context=await browser.newContext({viewport:{width:1440,height:1000}})
await context.addCookies(cookies.map(c=>({name:c.name,value:c.value,domain:new URL(base).hostname,path:'/',secure:true,sameSite:'Lax'})))
await context.route(base+'/**',route=>route.continue({headers:{...route.request().headers(),'x-vercel-protection-bypass':bypass}}))
const page=await context.newPage();page.setDefaultTimeout(30000)
page.on('pageerror',e=>errors.push(e.message))
page.on('response',r=>{if(r.url().startsWith(base)&&r.status()>=500)errors.push(`HTTP ${r.status()} ${new URL(r.url()).pathname}`)})
const log=s=>{checks.push(s);console.log('PASS',s)}
try{
 for(const [path,label] of [['/','inicio'],['/patients','pacientes'],['/consultations','consultas'],['/metrics','metricas'],['/consultations/new','seleccion'],[`/patients/${patients[0].id}`,'historial'],[`/consultations/${encounters[0].id}`,'confirmada']]){
  const response=await page.goto(base+path,{waitUntil:'networkidle'});assert.equal(response.status(),200,label);assert(!page.url().includes('/login'))
  if(label==='historial')await page.getByText('Historial de este paciente',{exact:true}).waitFor()
  if(label==='confirmada')await page.getByText('Consulta guardada en el historial',{exact:true}).waitFor()
  await page.screenshot({path:`${out}/${label}-1440.png`,fullPage:true});log(`${label}: carga autenticada correcta`)
 }
 const e=encounters.find(e=>e.number===26)
 await page.goto(base+`/consultations/${e.id}`,{waitUntil:'networkidle'})
 await page.getByRole('button',{name:'Corregir consulta',exact:true}).click()
 const summary=page.getByRole('textbox',{name:'Resumen clínico',exact:true})
 await summary.waitFor();const original=await summary.inputValue()
 await summary.fill(original+'\nSe verificó la coherencia del registro ficticio para la demostración.')
 const finalize=page.getByRole('button',{name:'Finalizar consulta',exact:true})
 await page.waitForFunction(()=>[...document.querySelectorAll('button')].some(b=>b.textContent==='Finalizar consulta'&&!b.disabled))
 await finalize.click();await page.getByText('Consulta guardada en el historial',{exact:true}).waitFor()
 await page.reload({waitUntil:'networkidle'});await page.getByText('Consulta guardada en el historial',{exact:true}).waitFor()
 log('Corrección, autoguardado, finalización y recarga desde la interfaz')
 const pdf=await context.request.get(base+`/api/consultations/${e.id}/final-report`,{headers:{'x-vercel-protection-bypass':bypass}})
 assert.equal(pdf.status(),200);const bytes=await pdf.body();assert.equal(bytes.subarray(0,4).toString(),'%PDF')
 fs.writeFileSync('/tmp/cloud-voice-report.pdf',bytes,{mode:0o600})
 const text=execFileSync('pdftotext',['/tmp/cloud-voice-report.pdf','-'],{encoding:'utf8'});assert(text.includes('Jorge Alberto Ríos'));assert(text.includes('demostración'))
 log('PDF generado y contenido correspondiente a la consulta revisada')
 for(const width of [390,320]){
  await page.setViewportSize({width,height:900})
  for(const [path,label] of [['/patients','pacientes'],[`/patients/${patients[0].id}`,'historial'],[`/consultations/${encounters.at(-1).id}`,'borrador']]){
   await page.goto(base+path,{waitUntil:'networkidle'})
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),`${label} overflow at ${width}`)
   await page.screenshot({path:`${out}/${label}-${width}.png`,fullPage:true})
  }
  log(`Ficha, historial y borrador sin desborde a ${width}px`)
 }
 assert.deepEqual(errors,[])
 fs.writeFileSync(`${out}/browser.json`,JSON.stringify({checkedAt:new Date().toISOString(),base,checks,errors},null,2)+'\n')
}finally{await browser.close()}
