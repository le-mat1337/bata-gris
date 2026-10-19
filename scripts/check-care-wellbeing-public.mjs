// Anonymous CU09 publication boundary. No accounts, successful writes or providers.
import assert from 'node:assert/strict'
import fs from 'node:fs'
const cloud = process.argv.includes('--cloud')
const base = cloud ? 'https://batagris.vercel.app' : 'http://127.0.0.1:3125'
const output = process.env.CU09_PUBLIC_OUTPUT || `docs/cuidador/evidence/cu-09/${cloud ? 'production' : 'public-local-publish'}`
assert(output.startsWith('docs/cuidador/evidence/cu-09/'))
const id = '94000000-0000-4000-8000-000000000099'
const results = []
for (const query of ['', '?view=context', '?view=checkin', '?view=note', `?view=detail&id=${id}`, `?view=detail&id=${id}&beforeVersion=2`, `?view=receipt&operation=${id}`]) {
  const response = await fetch(`${base}/api/care/wellbeing${query}`, { redirect: 'manual' })
  assert.equal(response.status, 401)
  assert.match(response.headers.get('cache-control'), /private/)
  assert.match(response.headers.get('cache-control'), /no-store/)
  const body = await response.json()
  assert(!('items' in body) && !('profile' in body) && !('receipt' in body))
  results.push({ test: `anonymous GET /api/care/wellbeing${query}`, status: response.status, contentReturned: false })
}
for (const origin of [base, 'https://example.invalid']) {
  const response = await fetch(`${base}/api/care/wellbeing`, { method: 'POST', redirect: 'manual', headers: { origin, 'content-type': 'application/json' }, body: '{}' })
  assert.equal(response.status, 401)
  assert.match(response.headers.get('cache-control'), /private/)
  assert.match(response.headers.get('cache-control'), /no-store/)
  results.push({ test: `anonymous POST, ${origin === base ? 'same' : 'foreign'} origin`, status: response.status, dataWritten: false })
}
const response = await fetch(`${base}/cuidado/bienestar`, { redirect: 'manual' })
assert.equal(response.status, 307)
const location = new URL(response.headers.get('location'), base)
assert.equal(location.pathname, '/login')
assert.equal(location.searchParams.get('care'), '1')
assert.equal(location.searchParams.get('next'), null)
assert.match(response.headers.get('cache-control'), /private/)
assert.match(response.headers.get('cache-control'), /no-store/)
results.push({ test: 'personal route requires care login; own-space link is available after login', status: response.status })
fs.mkdirSync(output, { recursive: true })
fs.writeFileSync(`${output}/wellbeing.json`, JSON.stringify({ at: new Date().toISOString(), base, results, authenticatedTests: 'local only', accountsCreated: false, providersActivated: false }, null, 2) + '\n')
console.log(`PASS CU09: ${results.length} anonymous boundaries; private/no-store, no accounts, data or providers`)
