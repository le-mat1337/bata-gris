// SQL de la escala de sobrecarga (CU-10) con rollback, y comparación de los cortes SQL con los del JSON
// (lib/care/content/zarit_scoring.json) para todo el rango 0–88 de ambos perfiles.
import { spawnSync } from "node:child_process"
import assert from "node:assert/strict"
import { load } from "./lib/load-ts.mjs"
const db = process.env.CARE_SQL_URL || "postgresql://postgres:postgres@127.0.0.1:55322/postgres"
const url = new URL(db)
assert(["127.0.0.1", "localhost"].includes(url.hostname) && ["55322", "55722"].includes(url.port), "Solo Postgres local de pruebas")
const r = spawnSync("psql", [db, "-X", "-q", "-v", "ON_ERROR_STOP=1", "-f", "supabase/tests/care_burden.sql"], { stdio: "inherit" })
if (r.status !== 0) process.exit(r.status ?? 1)
const z = load("lib/care/zarit.ts")
const q = spawnSync("psql", [db, "-X", "-At", "-v", "ON_ERROR_STOP=1", "-c", "select p||':'||n||':'||public.care_burden_level(n,p) from unnest(array['es_martin_1996','zarit_original']) p, generate_series(0,88) n"], { encoding: "utf8" })
assert.equal(q.status, 0, q.stderr)
let checked = 0
for (const line of q.stdout.trim().split("\n")) {
  const [perfil, n, nivel] = line.split(":")
  const respuestas = Array.from({ length: 22 }, (_, i) => Math.max(0, Math.min(4, Number(n) - i * 4)))
  assert.equal(z.calcularZarit(respuestas, perfil).nivel, nivel, `${perfil} ${n}: SQL y JSON difieren`)
  checked++
}
assert.equal(checked, 178)
console.log("check-care-zarit-sql: ok (178 puntajes comparados entre SQL y JSON)")
