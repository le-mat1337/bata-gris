import { spawnSync } from "node:child_process"
import assert from "node:assert/strict"
const db = process.env.CARE_SQL_URL || "postgresql://postgres:postgres@127.0.0.1:55322/postgres"
const url = new URL(db)
assert(["127.0.0.1", "localhost"].includes(url.hostname) && url.port === "55322", "Only habitual local Postgres; never reset")
const run = spawnSync("psql", [db, "-X", "-v", "ON_ERROR_STOP=1", "-f", "supabase/tests/care_assistance.sql"], { stdio: "inherit" })
process.exitCode = run.status ?? 1
