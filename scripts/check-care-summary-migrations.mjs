import fs from "node:fs"
import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { spawnSync } from "node:child_process"
const db =
  process.env.CARE_SQL_URL ||
  "postgresql://postgres:postgres@127.0.0.1:55322/postgres"
assert(
  ["localhost", "127.0.0.1"].includes(new URL(db).hostname) &&
    new URL(db).port === "55322",
  "Only usual local DB",
)
const files = [
  "202610140005_care_summaries.sql",
  "202610140006_care_summary_contracts.sql",
  "202610140007_care_summary_provenance.sql",
]
const expected = files.map((file) => ({
  file,
  version: file.split("_")[0],
  sha256: createHash("sha256")
    .update(fs.readFileSync("supabase/migrations/" + file))
    .digest("hex"),
}))
const sql =
  "select coalesce(jsonb_agg(jsonb_build_object('version',version,'sha256',encode(extensions.digest(array_to_string(statements,E'\\n'),'sha256'),'hex')) order by version),'[]') from supabase_migrations.schema_migrations where version in ('202610140005','202610140006','202610140007');"
const result = spawnSync(
  "psql",
  [db, "-X", "-At", "-v", "ON_ERROR_STOP=1", "-c", sql],
  {
    encoding: "utf8",
  },
)
assert.equal(result.status, 0, result.stderr)
const actual = JSON.parse(result.stdout.trim())
assert.deepEqual(
  actual,
  expected.map(({ version, sha256 }) => ({ version, sha256 })),
)
fs.writeFileSync(
  "docs/cuidador/evidence/cu-04/migrations.json",
  JSON.stringify(
    {
      checkedAt: new Date().toISOString(),
      environment: "Supabase habitual local batagris",
      api: "http://127.0.0.1:55321",
      postgres: "127.0.0.1:55322",
      reset: false,
      remoteApplied: false,
      files: expected,
      historyMatches: true,
    },
    null,
    2,
  ) + "\n",
)
console.log("CU-04 local migration history matches final files: PASS")
