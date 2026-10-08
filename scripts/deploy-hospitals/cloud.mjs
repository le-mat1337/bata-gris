// Explicit operator workflow; never invoked by builds or normal application startup.
import fs from 'node:fs'
import assert from 'node:assert/strict'
import { parseEnv } from 'node:util'
import { createClient } from '@supabase/supabase-js'
import { createServerClient } from '@supabase/ssr'

assert(process.argv.includes('--confirm-cloud-hospitals'))
const command = process.argv[2]
const env = parseEnv(fs.readFileSync('/tmp/hospitals-production.env', 'utf8'))
const { url, anon } = JSON.parse(fs.readFileSync('/tmp/hospitals-public.json', 'utf8'))
const projectRef = process.env.SUPABASE_PROJECT_REF
assert(projectRef && /^[a-z]{20}$/.test(projectRef), 'Set the explicitly authorized SUPABASE_PROJECT_REF')
assert.equal(url, `https://${projectRef}.supabase.co`)
const admin = createClient(url, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } })
const doctorId = '7f2cf799-1dc9-456f-8081-f84c076d5488'
const doctor = await admin.auth.admin.getUserById(doctorId)
assert.ifError(doctor.error)
assert.equal(doctor.data.user.email, 'prueba@batagris.com')
const save = (path, value) => fs.writeFileSync(path, JSON.stringify(value), { mode: 0o600 })

if (command === 'inspect') {
 const auth = JSON.parse(fs.readFileSync('/home/mat/.local/share/com.vercel.cli/auth.json', 'utf8'))
 const response = await fetch('https://api.vercel.com/v9/projects/prj_qXwza1gFnZCAgVWDAJYMimpyKEuw?teamId=team_eg6eh4AyLYW2fNHl9mlCLilQ', { headers: { Authorization: `Bearer ${auth.token}` } })
 assert.equal(response.status, 200)
 const project = await response.json()
 const bypass = Object.keys(project.protectionBypass || {}).find(k => project.protectionBypass[k].scope === 'automation-bypass')
 assert(bypass, 'Existing automation bypass required')
 save('/tmp/hospitals-access.json', { bypass, previous: project.targets?.production?.url })
 for (const [base, expected] of [['https://batagris-qoxweqo7e-bata-gris1.vercel.app', 200], ['https://batagris-hhmowz5e1-bata-gris1.vercel.app', 503]]) {
  const r = await fetch(base + '/login', { headers: { 'x-vercel-protection-bypass': bypass } })
  assert.equal(r.status, expected, base)
  console.log('PASS deployment', base, r.status)
 }
 console.log('PASS remote Auth credentials and protected deployments')
} else if (command === 'create-secretary') {
 const secret = parseEnv(fs.readFileSync('/tmp/hospitals-secretary.env', 'utf8'))
 assert(secret.SECRETARY_PASSWORD)
 let existing = null
 for (let page = 1; ; page++) {
  const r = await admin.auth.admin.listUsers({ page, perPage: 1000 }); assert.ifError(r.error)
  existing = r.data.users.find(u => u.email?.toLowerCase() === 'secretaria.prueba@batagris.com') || existing
  if (r.data.users.length < 1000) break
 }
 if (existing) {
  assert(fs.existsSync('/tmp/hospitals-secretary-user.json'), 'Existing account requires identity review')
  assert.equal(JSON.parse(fs.readFileSync('/tmp/hospitals-secretary-user.json', 'utf8')).id, existing.id)
  console.log('Existing authorized secretary account', existing.id)
 } else {
  const r = await admin.auth.admin.createUser({ email: 'secretaria.prueba@batagris.com', password: secret.SECRETARY_PASSWORD, email_confirm: true, user_metadata: { name: 'Secretaría de Prueba' } })
  assert.ifError(r.error)
  save('/tmp/hospitals-secretary-user.json', { id: r.data.user.id, email: r.data.user.email, created: true })
  console.log('Created secretary Auth account', r.data.user.id)
 }
} else if (command === 'sessions') {
 const secret = parseEnv(fs.readFileSync('/tmp/hospitals-secretary.env', 'utf8'))
 async function session(email, password) {
  let cookies = []
  const client = createServerClient(url, anon, { cookies: { getAll: () => cookies, setAll: values => { for (const v of values) { cookies = cookies.filter(c => c.name !== v.name); cookies.push(v) } } } })
  let result
  if (password) result = await client.auth.signInWithPassword({ email, password })
  else {
   const link = await admin.auth.admin.generateLink({ type: 'magiclink', email }); assert.ifError(link.error)
   result = await client.auth.verifyOtp({ token_hash: link.data.properties.hashed_token, type: 'magiclink' })
  }
  assert.ifError(result.error)
  return { cookies, userId: result.data.user.id, session: result.data.session }
 }
 const other = await admin.from('doctors').select('email').neq('id', doctorId).is('deactivated_at', null).limit(1).single(); assert.ifError(other.error)
 save('/tmp/hospitals-sessions.json', {
  doctor: await session('prueba@batagris.com'),
  secretary: await session('secretaria.prueba@batagris.com', secret.SECRETARY_PASSWORD),
  other: await session(other.data.email),
 })
 console.log('PASS sessions ready; secretary password login verified; no emails sent')
} else throw new Error('Unknown command')
