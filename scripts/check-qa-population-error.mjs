// Fallo SSR real en entorno descartable; restaura el permiso en finally.
import fs from 'node:fs'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { localTestSettings } from './lib/local-test-settings.mjs'
process.env.QA_ISOLATED='1'
const s=localTestSettings(),base='http://127.0.0.1:3110'
const out='docs/ux/evidence/qa-integral-2026-09-23/local/population-error'
fs.mkdirSync(out,{recursive:true})
const {chromium}=await import('/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs')
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--no-sandbox']})
const page=await browser.newPage(),credentials=JSON.parse(fs.readFileSync('/tmp/qa-mcp-login.json','utf8'))
const sql=q=>execFileSync('psql',[s.DB_URL,'-v','ON_ERROR_STOP=1','-c',q],{stdio:'pipe'})
try{
  await page.goto(base+'/login');await page.getByLabel('Email',{exact:true}).fill(credentials.email);await page.getByLabel('Contraseña',{exact:true}).fill(credentials.password);await page.getByRole('button',{name:'Iniciar sesión',exact:true}).click();await page.waitForURL(base+'/')
  await page.goto(base+'/metrics/population?start=2026-09-24&end=2026-09-01');await page.getByRole('alert').filter({hasText:'Revisá las fechas'}).waitFor()
  await page.goto(base+'/metrics/population');await page.getByText('Consultas: 0 · Pacientes únicos por ficha: 0 · Consultas anónimas: 0',{exact:true}).waitFor()
  sql('revoke execute on function public.clinical_population(date,date) from authenticated;')
  await page.reload();await page.getByRole('alert').filter({hasText:'No equivale a cero pacientes'}).waitFor()
  assert.equal(await page.getByText('Consultas: 0 · Pacientes únicos por ficha: 0 · Consultas anónimas: 0',{exact:true}).count(),0)
  await page.screenshot({path:out+'/error-real-ssr.png',fullPage:true})
  sql('grant execute on function public.clinical_population(date,date) to authenticated;')
  await page.reload();await page.getByText('Consultas: 0 · Pacientes únicos por ficha: 0 · Consultas anónimas: 0',{exact:true}).waitFor()
  fs.writeFileSync(out+'/results.json',JSON.stringify({invalidRange:true,realZero:true,ssrPermissionFailure:'visible_error_without_zero',permissionRestored:true,recovery:true},null,2)+'\n')
  console.log('OK: rango inválido, cero real, fallo RPC real visible en SSR y recuperación tras restaurar permiso')
}finally{sql('grant execute on function public.clinical_population(date,date) to authenticated;');await browser.close()}
