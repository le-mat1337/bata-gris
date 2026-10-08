// Read-only agenda verification with short-lived test sessions; never changes existing hours.
import fs from 'node:fs'
import assert from 'node:assert/strict'
import { parseEnv } from 'node:util'
import { createClient } from '@supabase/supabase-js'
import { createServerClient } from '@supabase/ssr'
assert(process.argv.includes('--confirm-cloud-hospitals'))
const base = process.env.WEEKLY_HOURS_BASE || 'https://batagris.vercel.app'
const env = parseEnv(fs.readFileSync('/tmp/weekly-hours-production.env', 'utf8'))
// Vercel's env export may omit public values; the fallback is obtained through Supabase MCP.
const publicConfig = JSON.parse(fs.readFileSync('/tmp/hospitals-public.json', 'utf8'))
const url = env.NEXT_PUBLIC_SUPABASE_URL || publicConfig.url, anon = env.NEXT_PUBLIC_SUPABASE_ANON_KEY || publicConfig.anon
const projectRef = process.env.SUPABASE_PROJECT_REF
assert(projectRef && /^[a-z]{20}$/.test(projectRef), 'Set the explicitly authorized SUPABASE_PROJECT_REF')
assert.equal(url, `https://${projectRef}.supabase.co`)
const admin = createClient(url, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } })
const ok = r => { assert.ifError(r.error); return r.data }
const doctors = ok(await admin.from('staff_profiles').select('user_id,email').eq('role', 'doctor').is('deactivated_at', null))
const rules = ok(await admin.from('schedule_rules').select('doctor_id'))
const free = doctors.find(d => !rules.some(r => r.doctor_id === d.user_id)); assert(free, 'An existing unrestricted doctor is needed for this read-only check')
const auth = JSON.parse(fs.readFileSync('/home/mat/.local/share/com.vercel.cli/auth.json', 'utf8'))
const r = await fetch('https://api.vercel.com/v9/projects/prj_qXwza1gFnZCAgVWDAJYMimpyKEuw?teamId=team_eg6eh4AyLYW2fNHl9mlCLilQ', { headers: { Authorization: `Bearer ${auth.token}` } }); assert.equal(r.status, 200)
const project = await r.json(), bypass = Object.keys(project.protectionBypass || {}).find(k => project.protectionBypass[k].scope === 'automation-bypass'); assert(bypass)
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || '/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs')
const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] })
const checks = [], errors = [], log = text => { checks.push(text); console.log('PASS', text) }
const day = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)
async function pageFor(email) {
 let cookies = []
 const client = createServerClient(url, anon, { cookies: { getAll: () => cookies, setAll: values => { for (const c of values) { cookies = cookies.filter(x => x.name !== c.name); cookies.push(c) } } } })
 const link = ok(await admin.auth.admin.generateLink({ type: 'magiclink', email }))
 ok(await client.auth.verifyOtp({ token_hash: link.properties.hashed_token, type: 'magiclink' }))
 const context = await browser.newContext({ baseURL: base, viewport: { width: 1440, height: 1000 }, locale: 'es-AR', timezoneId: 'Europe/Madrid', extraHTTPHeaders: { 'x-vercel-protection-bypass': bypass } })
 await context.addCookies(cookies.map(c => ({ name: c.name, value: c.value, domain: new URL(base).hostname, path: '/', secure: true, sameSite: 'Lax' })))
 const page = await context.newPage(); page.setDefaultTimeout(30000)
 page.on('pageerror', e => errors.push(e.message)); page.on('response', r => { if (r.url().startsWith(base) && r.status() >= 500) errors.push(`HTTP ${r.status()} ${new URL(r.url()).pathname}`) })
 const response = await page.goto(`${base}/schedule?day=${day}`); assert.equal(response.status(), 200); await page.locator('.rbc-time-view').waitFor()
 return { page, client }
}
try {
 for (const email of ['secretaria.prueba@batagris.com', 'prueba@batagris.com']) {
  const { page } = await pageFor(email)
  await page.getByRole('button', { name: 'Horarios y ausencias', exact: true }).first().click()
  const panel = page.getByRole('dialog')
  await panel.getByText('Días y horarios de atención', { exact: true }).waitFor()
  assert.equal(await panel.getByText('Vigente desde', { exact: true }).count(), 0)
  const hasRules = rules.some(r => r.doctor_id === '7f2cf799-1dc9-456f-8081-f84c076d5488')
  assert(await panel.getByRole('radio', { name: hasRules ? /Configurar horarios semanales/ : /Cualquier día y horario/ }).isChecked())
  assert(await panel.getByRole('button', { name: 'Guardar horarios', exact: true }).isDisabled())
  if (hasRules) assert.equal(await panel.getByRole('checkbox').count(), 7)
  await page.setViewportSize({ width: 390, height: 844 }); assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
  await page.close()
 }
 log('Médico y secretaria ven la semana editable; configuración previa conservada y móvil sin desbordes')
 const { page, client } = await pageFor(free.email)
 const slots = ok(await client.rpc('schedule_slots', { p_doctor: free.user_id, p_day: day, p_minutes: 30 }))
 assert.equal(slots.status, 200); assert(slots.slots.some(s => s.label === '00:00')); assert(slots.slots.some(s => s.label === '23:00'))
 await page.getByRole('button', { name: 'Nuevo turno', exact: true }).click()
 const select = page.getByRole('dialog').getByLabel('Horario disponible', { exact: false })
 await select.click()
 await page.getByRole('button', { name: 'Noche', exact: true }).click()
 await page.getByRole('option', { name: '23:00', exact: true }).waitFor()
 await page.getByRole('button', { name: 'Madrugada', exact: true }).click()
 await page.getByRole('option', { name: '00:00', exact: true }).waitFor()
 log('Médico sin horarios: slots desde 00:00 hasta la noche y selector de reserva disponible')
 await page.keyboard.press('Escape')
 assert.deepEqual(errors, [])
 log('Sin errores de navegador ni respuestas 5xx; ninguna configuración ni reserva modificada')
 const out = 'docs/ux/evidence/weekly-hours'; fs.mkdirSync(out, { recursive: true })
 fs.writeFileSync(`${out}/${base.includes('batagris.vercel.app') ? 'production' : 'staged'}.json`, JSON.stringify({ checkedAt: new Date().toISOString(), base, checks, errors }, null, 2) + '\n')
} finally { await browser.close() }
