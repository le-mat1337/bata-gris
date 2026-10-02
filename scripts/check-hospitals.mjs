// Local-only, rollback-only regression suite. Works before and after local installation.
import fs from "node:fs"
import path from "node:path"
import { execFileSync } from "node:child_process"
const db = "postgresql://postgres:postgres@127.0.0.1:55322/postgres"
const installed = new Set(
  execFileSync("psql", [db, "-Atc", "select version from supabase_migrations.schema_migrations"], {
    encoding: "utf8",
  })
    .trim()
    .split("\n"),
)
const migrations = fs
  .readdirSync("supabase/migrations")
  .filter((f) => /^(2026093000|202610010001_)/.test(f) && !installed.has(f.split("_")[0]))
  .sort()
const sql =
  "begin;\n" +
  migrations
    .map((f) =>
      fs
        .readFileSync(path.join("supabase/migrations", f), "utf8")
        .replace(/\bbegin;\s*/, "")
        .replace(/commit;\s*$/, ""),
    )
    .join("\n") +
  "\n" +
  fs.readFileSync("scripts/check-hospitals.sql", "utf8") +
  "\n" + fs.readFileSync("scripts/check-weekly-hours.sql", "utf8") +
  "\nrollback;\n"
execFileSync("psql", [db, "-q", "-v", "ON_ERROR_STOP=1"], {
  input: sql,
  stdio: ["pipe", "pipe", "inherit"],
})
console.log(
  "Hospitales: migración, aislamiento, roles, historial, reservas, versiones, sobreturnos y atención OK (rollback).",
)
