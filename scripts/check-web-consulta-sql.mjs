// SQL de las consultas de la landing (fase B, ADR-036): validación, topes, retención y acceso. Base local, rollback.
// Requiere la migración aplicada: node scripts/apply-care-feedback-local.mjs 202611030001_web_consultas.sql
import { spawnSync } from "node:child_process"
import assert from "node:assert/strict"
const db = process.env.CARE_SQL_URL || "postgresql://postgres:postgres@127.0.0.1:55322/postgres"
const url = new URL(db)
assert(["127.0.0.1", "localhost"].includes(url.hostname) && ["55322", "55722"].includes(url.port), "Solo Postgres local de pruebas")
const r = spawnSync("psql", [db, "-X", "-q", "-v", "ON_ERROR_STOP=1", "-f", "supabase/tests/web_consultas.sql"], { encoding: "utf8" })
if (r.status !== 0) {
  console.error(r.stderr.trim())
  process.exit(r.status ?? 1)
}
console.log("check-web-consulta-sql: ok (validación, tope por IP y global, retención de 12 meses, acceso de administración)")
