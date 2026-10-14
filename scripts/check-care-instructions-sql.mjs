import { spawnSync } from "node:child_process"
import assert from "node:assert/strict"
const db = process.env.CARE_SQL_URL || "postgresql://postgres:postgres@127.0.0.1:55322/postgres"
const url = new URL(db)
assert(
  ["127.0.0.1", "localhost"].includes(url.hostname) && ["55322", "55722"].includes(url.port),
  "Solo Postgres local de pruebas",
)
const r = spawnSync(
  "psql",
  [db, "-X", "-v", "ON_ERROR_STOP=1", "-f", "supabase/tests/care_instructions.sql"],
  { stdio: "inherit" },
)
process.exitCode = r.status ?? 1
