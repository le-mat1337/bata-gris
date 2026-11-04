// C3 (ADR-039): reserva de asistencia para gastos y turnos dictados, con rollback, sobre la cuidadora y el círculo
// ficticios locales (fixtures-locales.mjs). Solo Postgres local. Uso: npm run test:care:voz:sql
import fs from "node:fs"
import { spawnSync, execFileSync } from "node:child_process"
import assert from "node:assert/strict"
const db = process.env.CARE_SQL_URL || "postgresql://postgres:postgres@127.0.0.1:55322/postgres"
const url = new URL(db)
assert(["127.0.0.1", "localhost"].includes(url.hostname) && url.port === "55322", "Solo Postgres local de pruebas")
const FIXTURES = "/tmp/fidelidad-fixtures.json"
if (!fs.existsSync(FIXTURES)) execFileSync("node", ["docs/cuidador/evidence/fidelidad-ui/herramientas/fixtures-locales.mjs"], { stdio: "inherit" })
const f = JSON.parse(fs.readFileSync(FIXTURES, "utf8"))
const r = spawnSync("psql", [db, "-X", "-q", "-v", "ON_ERROR_STOP=1", "-v", `actor=${f.accounts.camila.id}`, "-v", `circle=${f.circleAlex}`, "-f", "supabase/tests/care_assist_voz.sql"], { stdio: "inherit" })
assert.equal(r.status, 0, "care_assist_voz.sql falló")
console.log("check-care-voz-sql: ok (gastos y turnos se estructuran; foto y novedades no)")
