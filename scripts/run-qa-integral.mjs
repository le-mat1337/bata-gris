// Campaña local aislada. No despliega ni acepta destinos remotos.
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { localTestSettings } from './lib/local-test-settings.mjs'

process.env.QA_ISOLATED = '1'
const settings = localTestSettings()
const root = 'docs/ux/evidence/qa-integral-2026-09-23/local'
fs.mkdirSync(root, { recursive: true })
const stage = process.argv[2]
const base = 'http://127.0.0.1:3110'
const env = { ...process.env, PLAYWRIGHT_MODULE: '/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs' }
const results = []
function run(name, cmd, args, extra = {}) {
  const out = `${root}/${name}`
  fs.mkdirSync(out, { recursive: true })
  const started = new Date().toISOString()
  const r = spawnSync(cmd, args, { env: { ...env, ...extra }, encoding: 'utf8', timeout: 600000, maxBuffer: 12 * 1024 * 1024 })
  // Nunca publicar errores de transporte sin eliminar credenciales/cookies.
  const log = `${r.stdout || ''}\n${r.stderr || ''}`.replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[JWT OMITIDO]').replace(/^.*(?:cookie:|authorization:|set-cookie:).*$/gim, '[CABECERA OMITIDA]')
  fs.writeFileSync(`${out}/run.log`, log)
  results.push({ name, started, finished: new Date().toISOString(), exitCode: r.status, signal: r.signal, passed: r.status === 0 })
  fs.writeFileSync(`${root}/${stage}-results.json`, JSON.stringify(results, null, 2) + '\n')
  console.log(`${r.status === 0 ? 'PASS' : 'FAIL'} ${name}`)
}
if (stage === 'contracts') {
  for (const name of ['clinical-result','ux04b-contract','ux04b-schema-sync','clinical-validation-date','clinical-analysis-provider','continuity-contracts','ux03-contract','ux05-contract']) {
    const out = `${root}/${name}`
    run(name, 'node', [`scripts/check-${name}.mjs`], { UX04B_OUTPUT: out, UX03_OUTPUT: out, UX05_OUTPUT: out })
  }
  run('generate-sql-v2', 'node', ['scripts/check-clinical-result-sql.mjs'])
  run('generate-sql-context', 'node', ['scripts/check-continuity-sql.mjs'])
} else if (stage === 'sql') {
  for (const [name, file] of [['sql-v2','/tmp/continuidad-v2.sql'],['sql-context','/tmp/continuity-integration.sql']]) run(name, 'psql', [settings.DB_URL, '-v','ON_ERROR_STOP=1','-f',file])
  run('sql-v1', 'psql', [settings.DB_URL,'-v','ON_ERROR_STOP=1','-c','BEGIN','-f','scripts/check-ux04b-transaction.sql','-f','/tmp/ux04b-parity.sql','-c','ROLLBACK'])
} else if (stage === 'legacy') {
  for (const [name, prefix] of [['ux02','UX02'],['ux03','UX03'],['ux04a','UX04A'],['ux05','UX05'],['ux05-editor','UX05']]) run(name, 'node', [`scripts/check-${name}.mjs`], { [`${prefix}_BASE_URL`]: base, [`${prefix}_OUTPUT`]: `${root}/${name}` })
  for (const scenario of ['editor','alta','integral','servicios','cuentas','salida']) run(`ux06-${scenario}`, 'node', ['scripts/check-ux06.mjs'], { UX06_BASE_URL: base, UX06_OUTPUT: `${root}/ux06-${scenario}`, UX06_CASE: scenario })
} else if (stage === 'clinical') {
  for (const name of ['continuidad-browser','continuity-longitudinal']) run(name, 'node', [`scripts/check-${name}.mjs`], { CONTINUITY_OUTPUT: `${root}/${name}` })
} else if (stage === 'manifest') {
  const git = args => spawnSync('git', args, {encoding:'utf8'}).stdout.trim()
  const files = git(['ls-files','--cached','--others','--exclude-standard']).split('\n').filter(f => !f.startsWith('docs/ux/evidence/') && fs.existsSync(f) && fs.statSync(f).isFile())
  const hash = createHash('sha256')
  for (const f of [...new Set(files)].sort()) hash.update(path.normalize(f)).update('\0').update(fs.readFileSync(f)).update('\0')
  fs.writeFileSync(`${root}/manifest.json`, JSON.stringify({ head:git(['rev-parse','HEAD']), branch:git(['branch','--show-current']), sourceTreeSha256:hash.digest('hex'), recordedAt:new Date().toISOString(), base, database:'batagris-continuidad:55422', providers:'sin credenciales; fixtures', evidenceExcludedFromHash:true },null,2)+'\n')
} else throw new Error('Etapa esperada: contracts | sql | legacy | clinical | manifest')
if (results.some(r => !r.passed)) process.exitCode = 1
