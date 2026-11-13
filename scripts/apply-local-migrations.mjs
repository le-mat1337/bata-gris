// Aplica migraciones aditivas a la base LOCAL (55322), una por una y en una transacción, registrándolas como lo
// hace la CLI. Nunca toca Cloud ni hace reset. Si una versión ya está registrada con otro contenido, se detiene.
// Uso: node scripts/apply-local-migrations.mjs 202611130001_account_locale.sql [más archivos…]
import fs from "node:fs"
import { spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import assert from "node:assert/strict"

const db = process.env.LOCAL_DB_URL || "postgresql://postgres:postgres@127.0.0.1:55322/postgres"
assert.match(db, /@(127\.0\.0\.1|localhost):\d+\//, "Solo base local")
const run = (sql) => {
  const r = spawnSync("psql", [db, "-X", "-At", "-v", "ON_ERROR_STOP=1"], { input: sql, encoding: "utf8" })
  assert.equal(r.status, 0, r.stderr)
  return r.stdout.trim()
}
const files = process.argv.slice(2)
assert.ok(files.length, "Indicar al menos un archivo de supabase/migrations")
const tag = "$" + "mig" + "$"
for (const file of files) {
  const version = file.split("_")[0]
  const sql = fs.readFileSync(`supabase/migrations/${file}`, "utf8")
  const hash = createHash("sha256").update(sql).digest("hex")
  const existing = run(
    `select encode(extensions.digest(array_to_string(statements,E'\\n'),'sha256'),'hex') from supabase_migrations.schema_migrations where version='${version}'`,
  )
  if (existing) {
    assert.equal(existing, hash, `${file} ya está aplicada con otro contenido: usar una migración aditiva nueva`)
    console.log(`= ${file} (ya aplicada)`)
    continue
  }
  const body = sql.replace(/^begin;$/m, "").replace(/^commit;$/m, "")
  const name = file.slice(version.length + 1, -4)
  run(
    `begin;\n${body}\ninsert into supabase_migrations.schema_migrations(version,name,statements) values('${version}','${name}',array[${tag}${sql}${tag}]);\ncommit;`,
  )
  console.log(`+ ${file}`)
}
