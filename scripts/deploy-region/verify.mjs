// Explicit migration verification. Credentials and sessions remain outside the repo.
import fs from 'node:fs'
import assert from 'node:assert/strict'
import { randomUUID, createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { createClient } from '@supabase/supabase-js'
import { createServerClient } from '@supabase/ssr'
import { load } from '../lib/load-ts.mjs'

const root = process.env.REGION_MIGRATION_PRIVATE_DIR
assert(root && process.argv.includes('--confirm-target'), 'Explicit target and private config required')
const config = JSON.parse(fs.readFileSync(`${root}/test-config.json`, 'utf8'))
assert.equal(config.ref, process.env.SUPABASE_PROJECT_REF)
assert.equal(config.url, `https://${config.ref}.supabase.co`)
const save = (name, value) => fs.writeFileSync(`${root}/${name}`, JSON.stringify(value), { mode: 0o600 })
const ok = result => { assert.ifError(result.error); return result.data }
const admin = createClient(config.url, config.service, { auth: { persistSession: false, autoRefreshToken: false } })
const secret = JSON.parse(fs.readFileSync(`${root}/worker-secrets.json`, 'utf8'))
const command = process.argv[2]

if (command === 'audio') {
  const response = await fetch('https://api.openai.com/v1/audio/speech', {
    method: 'POST', headers: { Authorization: `Bearer ${secret.OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'tts-1', voice: 'alloy', response_format: 'wav', input: 'Caso completamente ficticio para verificar el sistema. Persona adulta en control de rutina, sin síntomas actuales. No se indicaron medicamentos.' }), signal: AbortSignal.timeout(60000),
  })
  assert.equal(response.status, 200, 'Synthetic test audio provider')
  const pcm = execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-i', 'pipe:0', '-ar', '16000', '-ac', '1', '-f', 's16le', 'pipe:1'], { input: Buffer.from(await response.arrayBuffer()), maxBuffer: 10000000 })
  fs.writeFileSync(`${root}/synthetic.pcm`, pcm, { mode: 0o600 })
  console.log('PASS synthetic audio prepared; no patient audio used')
} else if (command === 'sessions') {
  const fixture = JSON.parse(fs.readFileSync('.env.hospital-demo.json', 'utf8'))
  async function session(email) {
    let cookies = []
    const client = createServerClient(config.url, config.anon, { cookies: { getAll: () => cookies, setAll: values => { for (const c of values) { cookies = cookies.filter(x => x.name !== c.name); cookies.push(c) } } } })
    const known = Object.values(fixture.accounts).find(a => a.email === email)
    const result = known
      ? ok(await client.auth.signInWithPassword({ email, password: known.password }))
      : ok(await client.auth.verifyOtp({ token_hash: ok(await admin.auth.admin.generateLink({ type: 'magiclink', email })).properties.hashed_token, type: 'magiclink' }))
    return { cookies, userId: result.user.id, session: result.session, passwordVerified: Boolean(known) }
  }
  const doctor = ok(await admin.from('staff_profiles').select('user_id,hospital_id').eq('email', 'prueba@batagris.com').single())
  const other = ok(await admin.from('staff_profiles').select('email').eq('role', 'doctor').neq('hospital_id', doctor.hospital_id).is('deactivated_at', null).limit(1).single())
  const adminRow = ok(await admin.from('admin_users').select('user_id').limit(1).single())
  const adminUser = ok(await admin.auth.admin.getUserById(adminRow.user_id)).user
  const sessions = { doctor: await session('prueba@batagris.com'), secretary: await session('secretaria.prueba@batagris.com'), other: await session(other.email), admin: await session(adminUser.email) }
  save('sessions.json', sessions)
  fs.writeFileSync('/tmp/hospitals-public.json', JSON.stringify({ url: config.url, anon: config.anon }), { mode: 0o600 })
  fs.writeFileSync('/tmp/hospitals-sessions.json', JSON.stringify(sessions), { mode: 0o600 })
  fs.writeFileSync('/tmp/hospitals-access.json', JSON.stringify({ bypass: config.bypass }), { mode: 0o600 })
  console.log('PASS four role sessions ready; password logins verified:', Object.values(sessions).filter(s => s.passwordVerified).length)
} else if (command === 'permissions') {
  const sessions = JSON.parse(fs.readFileSync(`${root}/sessions.json`, 'utf8'))
  for (const role of ['anon', 'doctor', 'secretary', 'admin']) {
    const client = createClient(config.url, config.anon, {
      global: { headers: role === 'anon' ? {} : { Authorization: `Bearer ${sessions[role].session.access_token}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    })
    // Invalid job IDs keep this probe harmless even if permissions regress.
    const result = await client.rpc('voice_complete', { p_job: '00000000-0000-0000-0000-000000000000', p_lease: '00000000-0000-0000-0000-000000000000', p_output: null, p_error: null })
    assert.equal(result.error?.code, '42501', `${role} cannot execute internal worker RPC`)
    for (const table of ['voice_jobs', 'voice_worker_config']) {
      const result = await client.from(table).select('*').limit(0)
      assert.equal(result.error?.code, '42501', `${role} cannot read ${table}`)
    }
    console.log('PASS internal functions and tables denied to', role)
  }
} else if (command === 'access') {
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || '/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs')
  const sessions = JSON.parse(fs.readFileSync(`${root}/sessions.json`, 'utf8'))
  const base = process.env.REGION_MIGRATION_BASE || config.base
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] })
  try {
    for (const [role, paths] of [['admin', ['/admin', '/admin/hospitals']], ['doctor', ['/', '/patients', '/consultations', '/schedule']], ['secretary', ['/schedule']]]) {
      const context = await browser.newContext({ extraHTTPHeaders: { 'x-vercel-protection-bypass': config.bypass } })
      await context.addCookies(sessions[role].cookies.map(c => ({ name: c.name, value: c.value, domain: new URL(base).hostname, path: '/', secure: true, sameSite: 'Lax' })))
      const page = await context.newPage()
      for (const path of paths) {
        const response = await page.goto(base + path)
        assert.equal(response.status(), 200, `${role} ${path}`)
        assert(!new URL(page.url()).pathname.startsWith('/login'), `${role} session accepted`)
        assert(!new URL(page.url()).searchParams.has('error'), `${role} page has no error`)
      }
      await context.close(); console.log('PASS web access for', role)
    }
  } finally { await browser.close() }
} else if (command === 'voice') {
  const sessions = JSON.parse(fs.readFileSync(`${root}/sessions.json`, 'utf8'))
  const client = createClient(config.url, config.anon, { global: { headers: { Authorization: `Bearer ${sessions.doctor.session.access_token}` } }, auth: { persistSession: false, autoRefreshToken: false } })
  const rpc = async (name, args) => { const d = ok(await client.rpc(name, args)); assert.equal(d.status, 200, name); return d }
  const patient = ok(await client.from('patients').select('id').limit(1).single())
  const id = randomUUID(), captureId = randomUUID()
  save('voice-test.json', { id, captureId, files: [] })
  await rpc('voice_start', { p_operation: id, p_patient: patient.id })
  const read = async () => (await rpc('voice_read', { p_id: id })).record
  const action = async request => rpc('voice_command', { p_id: id, p_request: { ...request, version: (await read()).version, operationId: randomUUID() } })
  await action({ kind: 'capture', consent: true, captureId })
  const pcm = fs.readFileSync(`${root}/synthetic.pcm`), samples = new Int16Array(pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + pcm.byteLength))
  const { wav } = load('lib/voice/audio.ts')
  const files = []; let count = 0
  for (let offset = 0; offset < samples.length; offset += 240000) {
    const part = samples.subarray(offset, offset + 240000), bytes = wav(part)
    const request = { captureId, index: count++, samples: part.length, sha256: createHash('sha256').update(Buffer.from(bytes)).digest('hex') }
    const reserved = await rpc('voice_segment', { p_id: id, p_request: request })
    files.push(reserved.path); save('voice-test.json', { id, captureId, files })
    ok(await client.storage.from('consultation-audio').upload(reserved.path, bytes, { contentType: 'audio/wav' }))
    await rpc('voice_segment', { p_id: id, p_request: request, p_commit: true })
  }
  await action({ kind: 'generate', segmentCount: count })
  let state
  for (let i = 0; i < 150; i++) {
    state = await read()
    assert.notEqual(state.ai_state, 'failed', 'Worker generation failed')
    if (state.ai_state === 'completed') break
    if (i % 15 === 0) console.log('Voice verification:', state.ai_state)
    await new Promise(r => setTimeout(r, 2000))
  }
  assert.equal(state.ai_state, 'completed'); assert(state.document.summary.trim())
  await action({ kind: 'finalize', reviewed: true }); assert((await read()).final)
  for (const path of files) assert((await client.storage.from('consultation-audio').download(path)).error)
  for (let i = 0; i < 45; i++) {
    if ((await Promise.all(files.map(path => admin.storage.from('consultation-audio').download(path)))).every(r => r.error)) break
    assert(i < 44, 'Physical audio purge timeout'); await new Promise(r => setTimeout(r, 2000))
  }
  const r = await fetch(`${config.url}/functions/v1/voice-worker?forceFunctionRegion=eu-central-1`, { method: 'POST', headers: { 'x-voice-worker-secret': secret.VOICE_WORKER_SECRET }, body: '{}' })
  assert.equal(r.status, 202); assert.equal(r.headers.get('x-sb-edge-region'), 'eu-central-1')
  const denied = await fetch(`${config.url}/functions/v1/voice-worker`, { method: 'POST', body: '{}' }); assert.equal(denied.status, 403)
  console.log('PASS actual voice upload, transcription, generation, finalization, physical purge and Frankfurt execution')
} else throw Error('Unknown verification command')
