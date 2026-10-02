import fs from 'node:fs'
import assert from 'node:assert/strict'
import { randomUUID, randomBytes } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { localTestSettings } from './lib/local-test-settings.mjs'
const s = localTestSettings(); assert.equal(s.API_URL, 'http://127.0.0.1:55321')
const admin = createClient(s.API_URL, s.SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || '/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs')
const hospital = randomUUID(), users = [], errors = [], base = 'http://127.0.0.1:3125'
const ok = r => { assert.ifError(r.error); return r.data }
let browser
try {
 ok(await admin.from('hospitals').insert({ id: hospital, name: 'Centro ficticio · Horarios' }))
 async function account(role) {
  const email = `weekly-${randomUUID()}@example.test`, password = randomBytes(24).toString('hex'), id = ok(await admin.auth.admin.createUser({ email, password, email_confirm: true })).user.id
  users.push(id)
  ok(await admin.from('staff_profiles').insert({ user_id: id, hospital_id: hospital, role, name: role === 'doctor' ? 'Dra. Demo' : 'Secretaría Demo', email }))
  if (role === 'doctor') ok(await admin.from('doctors').insert({ id, organization_id: hospital, name: 'Dra. Demo', email, license_number: 'TEST' }))
  const client = createClient(s.API_URL, s.ANON_KEY, { auth: { persistSession: false } }); ok(await client.auth.signInWithPassword({ email, password }))
  return { id, email, password, client }
 }
 const doctor = await account('doctor'), secretary = await account('secretary')
 const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Tucuman', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
 const date = new Date(`${today}T12:00:00Z`); date.setUTCDate(date.getUTCDate() + (8 - date.getUTCDay()) % 7 + 7)
 const day = date.toISOString().slice(0, 10)
 const patient = ok(await secretary.client.rpc('register_patient', { p_data: { first_name: 'Prueba', last_name: 'Horarios', full_name: 'Prueba Horarios', document_unknown: true, birth_date_unknown: true, no_contact: true, coverage_status: 'unknown' }, p_attempt_id: randomUUID() })).patientId
 const appointmentId = randomUUID()
 async function send(client, kind, data) { const r = ok(await client.rpc('schedule_command', { p_request: { operationId: randomUUID(), kind, data } })); assert.equal(r.status, 200, JSON.stringify(r)); return r }
 const read = () => secretary.client.rpc('schedule_read', { p_day: day }).then(ok)
 let slots = ok(await secretary.client.rpc('schedule_slots', { p_doctor: doctor.id, p_day: day, p_minutes: 30 }))
 assert(slots.slots.some(x => x.label === '00:00')); assert(slots.slots.some(x => x.label === '23:00'))
 await send(secretary.client, 'appointment', { id: appointmentId, version: 0, doctorId: doctor.id, patientId: patient, localStart: `${day}T23:00`, minutes: 30 })
 browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] })
 const context = await browser.newContext({ viewport: { width: 1440, height: 1050 }, locale: 'es-AR', timezoneId: 'Europe/Madrid' })
 const page = await context.newPage(); page.setDefaultTimeout(30000); page.on('pageerror', e => errors.push(e.message))
 await page.goto(`${base}/login`); await page.getByLabel('Email', { exact: true }).fill(secretary.email); await page.getByLabel('Contraseña', { exact: true }).fill(secretary.password); await page.getByRole('button', { name: 'Iniciar sesión', exact: true }).click(); await page.waitForURL(u => u.pathname !== '/login')
 await page.goto(`${base}/schedule?day=${day}`); await page.locator('.rbc-time-view').waitFor()
 assert.equal(await page.locator('.schedule-slot-open').count() > 0, true)
 await page.getByRole('button', { name: 'Horarios y ausencias', exact: true }).first().click()
 let panel = page.getByRole('dialog')
 assert(await panel.getByRole('radio', { name: /Cualquier día y horario/ }).isChecked())
 await panel.getByRole('radio', { name: /Configurar horarios semanales/ }).check()
 await panel.getByRole('button', { name: 'Guardar horarios', exact: true }).click()
 await panel.getByText('Activá al menos un día y completá su horario.').waitFor()
 await panel.getByLabel('Lunes: atiende', { exact: true }).check()
 await panel.getByRole('button', { name: 'Agregar otro horario del lunes', exact: true }).click()
 await panel.getByLabel('Miércoles: atiende', { exact: true }).check()
 await panel.getByLabel('Miércoles: desde 1', { exact: true }).fill('10:00')
 await page.waitForTimeout(5500)
 assert.equal(await panel.getByLabel('Miércoles: desde 1', { exact: true }).inputValue(), '10:00')
 await panel.getByRole('button', { name: 'Guardar horarios', exact: true }).click()
 await panel.getByRole('region', { name: 'Revisión de horarios' }).waitFor()
 assert.equal((await read()).rules.length, 0)
 await panel.getByRole('button', { name: 'Confirmar y guardar', exact: true }).click()
 await panel.getByRole('region', { name: 'Revisión de horarios' }).waitFor({ state: 'hidden' })
 assert.equal((await read()).rules.length, 3)
 console.log('PASS semana completa, horario partido, polling y confirmación de turnos afectados')
 await panel.getByLabel('Lunes: desde 1', { exact: true }).fill('10:30')
 page.once('dialog', d => d.dismiss()); await page.keyboard.press('Escape'); assert(await panel.isVisible())
 assert.equal(await panel.getByLabel('Lunes: desde 1', { exact: true }).inputValue(), '10:30')
 page.once('dialog', d => d.accept()); await page.keyboard.press('Escape'); await panel.waitFor({ state: 'hidden' })
 await page.getByRole('button', { name: 'Horarios y ausencias', exact: true }).first().click(); panel = page.getByRole('dialog')
 assert.equal(await panel.getByLabel('Lunes: desde 1', { exact: true }).inputValue(), '09:00')
 await panel.getByLabel('Lunes: desde 1', { exact: true }).fill('10:00')
 const old = await read()
 await send(doctor.client, 'weekly_hours', { id: randomUUID(), doctorId: doctor.id, mode: 'unrestricted', expectedRules: old.rules.map(r => ({ id: r.id, version: r.version })), intervals: [] })
 await panel.getByText(/Los horarios cambiaron en otra sesión/).waitFor()
 assert.equal(await panel.getByLabel('Lunes: desde 1', { exact: true }).inputValue(), '10:00')
 assert(await panel.getByRole('button', { name: 'Guardar horarios', exact: true }).isDisabled())
 page.once('dialog', d => d.accept()); await panel.getByRole('button', { name: 'Cargar horarios guardados' }).click()
 assert(await panel.getByRole('radio', { name: /Cualquier día y horario/ }).isChecked())
 console.log('PASS protección al cerrar y conflicto entre médico y secretaria sin perder edición')
 const appointment = (await read()).appointments.find(a => a.id === appointmentId)
 await send(secretary.client, 'status', { id: appointmentId, version: appointment.version, state: 'cancelled', reason: 'Fin de prueba' })
 await panel.getByRole('radio', { name: /Configurar horarios semanales/ }).check(); await panel.getByLabel('Martes: atiende', { exact: true }).check()
 await panel.getByRole('button', { name: 'Guardar horarios', exact: true }).click()
 await page.waitForFunction(() => [...document.querySelectorAll('button')].some(b => b.textContent === 'Guardar horarios' && b.disabled))
 assert.equal((await read()).rules.length, 1); assert.equal(await panel.getByRole('region', { name: 'Revisión de horarios' }).count(), 0)
 const out = 'docs/ux/evidence/weekly-hours'; fs.mkdirSync(out, { recursive: true })
 await page.screenshot({ path: `${out}/semana.png`, fullPage: true })
 await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(300)
 assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
 await page.screenshot({ path: `${out}/semana-mobile.png`, fullPage: true })
 await panel.getByRole('radio', { name: /Cualquier día y horario/ }).check(); await panel.getByRole('button', { name: 'Guardar horarios', exact: true }).click()
 await page.waitForTimeout(1000); assert.equal((await read()).rules.length, 0)
 slots = ok(await secretary.client.rpc('schedule_slots', { p_doctor: doctor.id, p_day: day, p_minutes: 30 })); assert(slots.slots.some(x => x.label === '23:00'))
 assert.deepEqual(errors, [])
 console.log('PASS guardado directo sin impactos, móvil y regreso a disponibilidad libre')
} catch (e) {
 if (browser) await browser.contexts()[0]?.pages()[0]?.screenshot({ path: '/tmp/weekly-hours-failure.png', fullPage: true }).catch(() => {})
 throw e
} finally {
 if (browser) await browser.close()
 for (const table of ['schedule_requests', 'schedule_appointments', 'schedule_exceptions', 'schedule_rules']) await admin.from(table).delete().eq('hospital_id', hospital)
 for (const id of users) await admin.from('schedule_operations').delete().eq('actor_id', id)
 await admin.from('hospitals').update({ active: false }).eq('id', hospital)
 for (const id of users) await admin.from('staff_profiles').update({ deactivated_at: new Date().toISOString() }).eq('user_id', id)
}
