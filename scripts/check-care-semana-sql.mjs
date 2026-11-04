// SQL del check-in semanal (C2, ADR-038) con rollback, y comparación del puntaje SQL con el de lib/care/semana.ts en
// las 450 combinaciones de respuestas. Solo Postgres local. Uso: npm run test:care:semana:sql
import { spawnSync } from "node:child_process"
import assert from "node:assert/strict"
import { load } from "./lib/load-ts.mjs"
const db = process.env.CARE_SQL_URL || "postgresql://postgres:postgres@127.0.0.1:55322/postgres"
const url = new URL(db)
assert(["127.0.0.1", "localhost"].includes(url.hostname) && ["55322", "55722"].includes(url.port), "Solo Postgres local de pruebas")
const r = spawnSync("psql", [db, "-X", "-q", "-v", "ON_ERROR_STOP=1", "-f", "supabase/tests/care_weekly.sql"], { stdio: "inherit" })
if (r.status !== 0) process.exit(r.status ?? 1)
const s = load("lib/care/semana.ts")
const q = spawnSync("psql", [db, "-X", "-At", "-v", "ON_ERROR_STOP=1", "-c",
  "select concat_ws(':',su,ca,an,ti,ay,public.care_weekly_score(su::smallint,ca::smallint,an::smallint,ti::smallint,ay)) from generate_series(0,2) su, generate_series(1,5) ca, generate_series(1,5) an, generate_series(0,2) ti, unnest(array[true,false]) ay"], { encoding: "utf8" })
assert.equal(q.status, 0, q.stderr)
let checked = 0
for (const line of q.stdout.trim().split("\n")) {
  const [sueno, cansancio, animo, tiempo, ayuda, score] = line.split(":")
  const semana = { sueno: Number(sueno), cansancio: Number(cansancio), animo: Number(animo), tiempo: Number(tiempo), ayuda: ayuda === "t" }
  assert.equal(s.puntaje(semana), Number(score), `${line}: SQL y TypeScript difieren`)
  checked++
}
assert.equal(checked, 450)
console.log("check-care-semana-sql: ok (450 combinaciones comparadas entre SQL y TypeScript)")
