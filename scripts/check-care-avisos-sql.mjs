// SQL de los avisos de la cuenta (C2b, ADR-041) con rollback: preferencias, generación con reloj controlado, reserva,
// autorización, cierre, motivos, permisos y retención. Solo Postgres local. Uso: npm run test:care:avisos:sql
import { spawnSync } from "node:child_process"
import assert from "node:assert/strict"
const db = process.env.CARE_SQL_URL || "postgresql://postgres:postgres@127.0.0.1:55322/postgres"
const url = new URL(db)
assert(["127.0.0.1", "localhost"].includes(url.hostname) && ["55322", "55722"].includes(url.port), "Solo Postgres local de pruebas")
const r = spawnSync("psql", [db, "-X", "-q", "-v", "ON_ERROR_STOP=1", "-f", "supabase/tests/care_notices.sql"], { stdio: "inherit" })
if (r.status !== 0) process.exit(r.status ?? 1)
console.log("check-care-avisos-sql: ok")
