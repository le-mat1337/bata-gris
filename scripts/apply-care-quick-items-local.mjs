// Only the additive quick-items migration, local database, no reset or cloud destination.
import fs from "node:fs"
import { spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import assert from "node:assert/strict"
const db = "postgresql://postgres:postgres@127.0.0.1:55322/postgres",
  files = ["202610200003_care_quick_items.sql", "202610200004_care_access_requests.sql"]
const run = (sql) => {
  const r = spawnSync("psql", [db, "-X", "-At", "-v", "ON_ERROR_STOP=1"], { input: sql, encoding: "utf8" })
  assert.equal(r.status, 0, r.stderr)
  return r.stdout.trim()
}
assert.equal(run("select count(*) from supabase_migrations.schema_migrations where version='202610200002'"), "1", "QA stage A installation required")
assert.equal(run("select inet_server_port()"), "5432", "Unexpected database service")
for (const file of files) {
  const version = file.split("_")[0],
    sql = fs.readFileSync(`supabase/migrations/${file}`, "utf8"),
    hash = createHash("sha256").update(sql).digest("hex")
  const existing = run(`select encode(extensions.digest(array_to_string(statements,E'\\n'),'sha256'),'hex') from supabase_migrations.schema_migrations where version='${version}'`)
  if (existing) assert.equal(existing, hash, "Already applied migration differs: use a new additive migration")
  else run(`begin;\n${sql.replace(/^begin;$/m, "").replace(/^commit;$/m, "")}\ninsert into supabase_migrations.schema_migrations(version,name,statements) values('${version}','${file.slice(13, -4)}',array[$q$${sql}$q$]);\ncommit;`)
  console.log(file, existing ? "already applied" : "applied", hash)
}
