// CU-10 y CU-11 (feedback de la CEO): solo las migraciones aditivas de estas entregas, base local, sin reset ni Cloud.
import fs from "node:fs"
import { spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import assert from "node:assert/strict"
const db = "postgresql://postgres:postgres@127.0.0.1:55322/postgres",
  files = process.argv.slice(2).length ? process.argv.slice(2) : ["202610260001_care_member_invitations.sql", "202610260002_care_burden.sql", "202610260003_care_personal_circles.sql"]
const run = (sql) => {
  const r = spawnSync("psql", [db, "-X", "-At", "-v", "ON_ERROR_STOP=1"], { input: sql, encoding: "utf8" })
  assert.equal(r.status, 0, r.stderr)
  return r.stdout.trim()
}
assert.equal(run("select count(*) from supabase_migrations.schema_migrations where version='202610210001'"), "1", "Requiere la etapa D de QA instalada")
assert.equal(run("select inet_server_port()"), "5432", "Servicio de base inesperado")
for (const file of files) {
  if (!fs.existsSync(`supabase/migrations/${file}`)) {
    console.log(file, "todavía no existe; se omite")
    continue
  }
  const version = file.split("_")[0],
    sql = fs.readFileSync(`supabase/migrations/${file}`, "utf8"),
    hash = createHash("sha256").update(sql).digest("hex")
  const existing = run(`select encode(extensions.digest(array_to_string(statements,E'\\n'),'sha256'),'hex') from supabase_migrations.schema_migrations where version='${version}'`)
  if (existing) assert.equal(existing, hash, "La migración aplicada difiere: usar una nueva migración aditiva")
  else run(`begin;\n${sql.replace(/^begin;$/m, "").replace(/^commit;$/m, "")}\ninsert into supabase_migrations.schema_migrations(version,name,statements) values('${version}','${file.slice(13, -4)}',array[$migration$${sql}$migration$]);\ncommit;`)
  console.log(file, existing ? "ya aplicada" : "aplicada", hash)
}
