// Solo proyectos locales conocidos; nunca permite dirigir fixtures a una base remota.
import fs from 'node:fs'
import assert from 'node:assert/strict'

export function localTestSettings() {
  const isolated = process.env.QA_ISOLATED === '1'
  const settings = JSON.parse(fs.readFileSync(isolated ? '/tmp/continuidad-status.json' : '/tmp/batagris-supabase-status.json', 'utf8'))
  const apiPort = isolated ? 55421 : 55321
  assert.equal(settings.API_URL, `http://127.0.0.1:${apiPort}`)
  return { ...settings, DB_URL: `postgresql://postgres:postgres@127.0.0.1:${apiPort + 1}/postgres` }
}
