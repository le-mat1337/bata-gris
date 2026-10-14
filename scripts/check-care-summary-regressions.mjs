// All integration scripts used here independently reject remote destinations.
import fs from "node:fs"
import { spawnSync } from "node:child_process"
import assert from "node:assert/strict"
const local = JSON.parse(
  fs.readFileSync("/tmp/batagris-supabase-status.json", "utf8"),
)
assert.equal(local.API_URL, "http://127.0.0.1:55321")
const root = "docs/cuidador/evidence/cu-04",
  logs = `${root}/logs`
fs.mkdirSync(logs, { recursive: true })
const jobs = [
  ["contracts-cu04", process.execPath, ["scripts/check-care-summaries.mjs"]],
  [
    "generated-cu04",
    process.execPath,
    ["scripts/generate-care-summary-contracts.mjs", "--check"],
  ],
  ["sql-cu04", process.execPath, ["scripts/check-care-summaries-sql.mjs"]],
  [
    "migrations-cu04",
    process.execPath,
    ["scripts/check-care-summary-migrations.mjs"],
  ],
  ["contracts", process.execPath, ["scripts/check-care-follow-up.mjs"]],
  [
    "generated-cu03",
    process.execPath,
    ["scripts/generate-care-follow-up-contracts.mjs", "--check"],
  ],
  ["sql-cu03", process.execPath, ["scripts/check-care-follow-up-sql.mjs"]],
  ["contracts-cu01", process.execPath, ["scripts/check-care-access.mjs"]],
  ["contracts-cu02", process.execPath, ["scripts/check-care-instructions.mjs"]],
  [
    "generated-cu02",
    process.execPath,
    ["scripts/generate-care-instruction-contracts.mjs", "--check"],
  ],
  ["sql-cu02", process.execPath, ["scripts/check-care-instructions-sql.mjs"]],
  [
    "sql-cu01",
    "psql",
    [
      "postgresql://postgres:postgres@127.0.0.1:55322/postgres",
      "-X",
      "-v",
      "ON_ERROR_STOP=1",
      "-f",
      "supabase/tests/care_access.sql",
    ],
  ],
  ["voice", "npm", ["run", "test:voice"]],
  [
    "voice-generated",
    process.execPath,
    ["scripts/generate-voice-contracts.mjs", "--check"],
  ],
  [
    "voice-sql",
    "psql",
    [
      "postgresql://postgres:postgres@127.0.0.1:55322/postgres",
      "-X",
      "-v",
      "ON_ERROR_STOP=1",
      "-f",
      "supabase/tests/voice_consultation.sql",
    ],
  ],
  ["hospitals", process.execPath, ["scripts/check-hospitals.mjs"]],
  [
    "cu02-browser",
    process.execPath,
    ["scripts/check-care-instructions-browser.mjs"],
    `${root}/regression/cu-02`,
  ],
  [
    "cu01-browser",
    process.execPath,
    ["scripts/check-care-access-browser.mjs"],
    `${root}/regression/cu-01`,
  ],
  [
    "cu01-medical",
    process.execPath,
    ["scripts/check-care-access-regression.mjs"],
    `${root}/regression/cu-01`,
  ],
  [
    "cu03-browser",
    process.execPath,
    ["scripts/check-care-follow-up-browser.mjs"],
    `${root}/regression/cu-03`,
  ],
  [
    "cu03-visual",
    process.execPath,
    ["scripts/check-care-follow-up-visual.mjs"],
    `${root}/regression/cu-03`,
  ],
  ["calendar", process.execPath, ["scripts/check-calendar-browser.mjs"]],
]
const results = []
for (const [name, cmd, args, out] of jobs) {
  const fd = fs.openSync(`${logs}/${name}.log`, "w")
  const start = new Date().toISOString()
  const run = spawnSync(cmd, args, {
    stdio: ["ignore", fd, fd],
    env: {
      ...process.env,
      CARE_EVIDENCE_OUT: out || `${root}/regression`,
      OPENAI_API_KEY: "",
      WHO_ICD_CLIENT_ID: "",
      WHO_ICD_CLIENT_SECRET: "",
    },
  })
  fs.closeSync(fd)
  results.push({
    name,
    start,
    exit: run.status,
    error: run.error?.message || null,
  })
  fs.writeFileSync(
    `${root}/regressions.json`,
    JSON.stringify(results, null, 2) + "\n",
  )
  console.log(name, run.status === 0 ? "PASS" : "FAIL")
}
process.exitCode = results.some((r) => r.exit !== 0) ? 1 : 0
