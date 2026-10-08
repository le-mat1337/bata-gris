// Checks the explicitly authorized demo center. Leaves one cancelled verification appointment.
import fs from 'node:fs'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
assert(process.argv.includes('--confirm-cloud-hospitals'))
const base = process.env.HOSPITAL_CLOUD_BASE || 'https://batagris-qoxweqo7e-bata-gris1.vercel.app'
const { url, anon } = JSON.parse(fs.readFileSync('/tmp/hospitals-public.json', 'utf8'))
const sessions = JSON.parse(fs.readFileSync('/tmp/hospitals-sessions.json', 'utf8'))
const { bypass } = JSON.parse(fs.readFileSync('/tmp/hospitals-access.json', 'utf8'))
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || '/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs')
const checks = [], errors = [], log = text => { checks.push(text); console.log('PASS', text) }
const clients = Object.fromEntries(Object.entries(sessions).map(([role, s]) => [role, createClient(url, anon, { global: { headers: { Authorization: `Bearer ${s.session.access_token}` } }, auth: { persistSession: false, autoRefreshToken: false } })]))
const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Tucuman', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
const future = new Date(`${day}T12:00:00Z`); future.setUTCDate(future.getUTCDate() + 2)
const bookingDay = future.toISOString().slice(0, 10)
const doctorId = sessions.doctor.userId
assert.equal(doctorId, '7f2cf799-1dc9-456f-8081-f84c076d5488')
const patients = await clients.doctor.from('patients').select('id').order('id'); assert.ifError(patients.error); assert(patients.data.length >= 13)
const patientId = patients.data[0].id
const administrative = await clients.secretary.rpc('patient_admin_read', { p_id: patientId }); assert.ifError(administrative.error)
assert.equal(administrative.data.id, patientId); assert(!('complementary_studies' in administrative.data))
const hidden = await clients.other.rpc('patient_admin_read', { p_id: patientId }); assert.ifError(hidden.error); assert.equal(hidden.data, null)
const secretDirect = await clients.secretary.from('patients').select('id'); assert(secretDirect.error || secretDirect.data.length === 0)
log('Pacientes compartidos por proyección administrativa; aislamiento clínico y entre centros')
const confirmed = await clients.doctor.from('consultations').select('id,patient_id').eq('status', 'validated').not('patient_id', 'is', null).limit(1).single(); assert.ifError(confirmed.error)
const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] })
const contexts = {}
const out = process.env.HOSPITAL_CLOUD_OUTPUT || 'docs/ux/evidence/cloud-hospitals'; fs.mkdirSync(out, { recursive: true })
let exceptionId, appointmentId
async function context(role) {
 const c = await browser.newContext({ baseURL: base, viewport: { width: 1440, height: 1000 }, locale: 'es-AR', timezoneId: role === 'secretary' ? 'Europe/Madrid' : 'America/Argentina/Tucuman', extraHTTPHeaders: { 'x-vercel-protection-bypass': bypass } })
 await c.addCookies(sessions[role].cookies.map(k => ({ name: k.name, value: k.value, domain: new URL(base).hostname, path: '/', secure: true, sameSite: 'Lax' })))
 contexts[role] = c
 const p = await c.newPage(); p.on('pageerror', e => errors.push(e.message)); p.on('response', r => { if (r.url().startsWith(base) && r.status() >= 500) errors.push(`HTTP ${r.status()} ${new URL(r.url()).pathname}`) })
 p.setDefaultTimeout(30000)
 return p
}
async function command(kind, data) {
 const r = await contexts.secretary.request.post('/api/scheduling', { data: { operationId: randomUUID(), kind, data } })
 const body = await r.json(); assert.equal(r.status(), 200, `${kind}: ${JSON.stringify(body)}`); return body
}
async function appointment() {
 const r = await contexts.secretary.request.get(`/api/scheduling?day=${bookingDay}&days=1`); assert.equal(r.status(), 200)
 return (await r.json()).appointments.find(a => a.id === appointmentId)
}
try {
 const secretary = await context('secretary'), doctor = await context('doctor'), other = await context('other')
 for (const p of [secretary, doctor]) { const r = await p.goto(`${base}/schedule?day=${bookingDay}`); assert.equal(r.status(), 200); await p.locator('.rbc-time-view').waitFor() }
 assert.equal(await secretary.getByRole('link', { name: 'Inicio', exact: true }).count(), 0)
 assert.equal(await doctor.getByRole('link', { name: 'Inicio', exact: true }).count(), 1)
 await secretary.getByText('Centro Médico de Prueba', { exact: false }).first().waitFor()
 for (const [button, selector] of [['Semana', '.rbc-time-view'], ['Mes', '.rbc-month-view'], ['Día', '.rbc-time-view']]) { await secretary.getByRole('button', { name: button, exact: true }).click(); await secretary.locator(selector).waitFor() }
 assert.equal((await contexts.secretary.request.get(`/api/scheduling?day=${day}&days=42`)).status(), 200)
 assert.equal((await contexts.secretary.request.get(`/api/scheduling?day=${day}&days=43`)).status(), 400)
 log('Navegación por rol y calendario diario, semanal y mensual en la web desplegada')
 const docSchedule = await contexts.doctor.request.get(`/api/scheduling?day=${bookingDay}&days=1`)
 const secSchedule = await contexts.secretary.request.get(`/api/scheduling?day=${bookingDay}&days=1`)
 assert.deepEqual((await docSchedule.json()).appointments, (await secSchedule.json()).appointments)
 const forbidden = await contexts.other.request.get(`/api/scheduling?day=${day}&days=1&doctor=${doctorId}`); assert([403, 404].includes(forbidden.status()), `Cross-hospital schedule returned HTTP ${forbidden.status()}`)
 for (const role of ['secretary', 'other']) {
  const history = await contexts[role].request.post(`/api/patients/${confirmed.data.patient_id}/history`, { data: {} }); assert([403, 404].includes(history.status()))
  const pdf = await contexts[role].request.get(`/api/consultations/${confirmed.data.id}/final-report`); assert([403, 404].includes(pdf.status()))
 }
 const pdf = await contexts.doctor.request.get(`/api/consultations/${confirmed.data.id}/final-report`); assert.equal(pdf.status(), 200); assert.equal((await pdf.body()).subarray(0, 4).toString(), '%PDF')
 const history = await contexts.doctor.request.post(`/api/patients/${confirmed.data.patient_id}/history`, { data: {} }); assert.equal(history.status(), 200)
 log('Agenda sincronizada; historial y PDF disponibles al médico y protegidos frente a secretaría y otros centros')
 if (!process.argv.includes('--read-only')) {
  exceptionId = randomUUID()
  await command('exception', { id: exceptionId, version: 0, doctorId, day: bookingDay, from: '09:00', until: '11:00', type: 'open', reason: 'Verificación técnica de despliegue; disponibilidad temporal' })
  appointmentId = randomUUID()
  await command('appointment', { id: appointmentId, version: 0, doctorId, patientId, localStart: `${bookingDay}T09:00`, minutes: 30, room: 'Verificación de despliegue' })
  await doctor.locator('.rbc-event').filter({ hasText: administrative.data.full_name }).first().waitFor()
  let a = await appointment(); assert.equal(a.state, 'scheduled')
  await command('appointment', { id: appointmentId, version: a.version, doctorId, patientId, localStart: `${bookingDay}T09:30`, minutes: 30, room: 'Verificación de despliegue', reason: 'Reprogramación ficticia para verificar el despliegue' })
  a = await appointment(); assert.equal(new Date(a.starts_at).toISOString(), `${bookingDay}T12:30:00.000Z`)
  await command('status', { id: appointmentId, version: a.version, state: 'cancelled', reason: 'Verificación técnica de despliegue finalizada; turno ficticio' })
  await doctor.locator('.rbc-event').filter({ hasText: administrative.data.full_name }).waitFor({ state: 'hidden' })
  log('Reserva y reprogramación desde secretaría visibles por polling al médico; turno ficticio cancelado')
 }
 await secretary.screenshot({ path: `${out}/agenda-secretaria.png`, fullPage: true })
 await secretary.setViewportSize({ width: 390, height: 844 })
 assert(await secretary.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
 await secretary.screenshot({ path: `${out}/agenda-secretaria-mobile.png`, fullPage: true })
 await secretary.goto(`${base}/`); await secretary.waitForURL(/\/schedule/)
 log('Secretaría abre Agenda al ingresar; vista móvil sin desbordes')
 await doctor.goto(`${base}/patients`); assert(!doctor.url().includes('/login'))
 await doctor.goto(`${base}/consultations/${confirmed.data.id}`); assert(!doctor.url().includes('/login'))
 await other.close()
 assert.deepEqual(errors, [])
 log('Sin errores de navegador ni respuestas 5xx')
} finally {
 if (appointmentId && contexts.secretary) { const a = await appointment(); if (a && a.state !== 'cancelled') await command('status', { id: a.id, version: a.version, state: 'cancelled', reason: 'Cierre de verificación técnica de despliegue' }) }
 if (exceptionId && contexts.secretary) { const r = await contexts.secretary.request.get(`/api/scheduling?day=${bookingDay}&days=1`); const e = (await r.json()).exceptions.find(e => e.id === exceptionId); if (e) await command('remove_exception', { id: e.id, version: e.version, doctorId }) }
 await browser.close()
 fs.writeFileSync(`${out}/${process.argv.includes('--read-only') ? 'production' : 'staged'}.json`, JSON.stringify({ checkedAt: new Date().toISOString(), base, checks, errors, appointmentId }, null, 2) + '\n')
}
