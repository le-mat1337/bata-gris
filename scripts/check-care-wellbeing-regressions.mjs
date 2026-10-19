// All integration scripts used here independently reject remote destinations.
import fs from "node:fs"
import { spawnSync } from "node:child_process"
import assert from "node:assert/strict"
const local = JSON.parse(
  fs.readFileSync("/tmp/batagris-supabase-status.json", "utf8"),
)
assert.equal(local.API_URL, "http://127.0.0.1:55321")
const root = "docs/cuidador/evidence/cu-09",
  logs = `${root}/logs`
fs.mkdirSync(logs, { recursive: true })
const jobs = [
  ["cu09-generated",process.execPath,["scripts/generate-care-wellbeing-contracts.mjs","--check"]],
  ["cu08-generated",process.execPath,["scripts/generate-care-coordination-contracts.mjs","--check"]],
  ["cu08-sql","psql",["postgresql://postgres:postgres@127.0.0.1:55322/postgres","-X","-v","ON_ERROR_STOP=1","-f","supabase/tests/care_coordination.sql"]],
  ["cu07-generated",process.execPath,["scripts/generate-care-delivery-contracts.mjs","--check"]],
  ["cu06-unit",process.execPath,["scripts/check-care-reminders.mjs"]],
  ["cu06-generated",process.execPath,["scripts/generate-care-reminder-contracts.mjs","--check"]],
  ["cu06-sql","psql",["postgresql://postgres:postgres@127.0.0.1:55322/postgres","-X","-v","ON_ERROR_STOP=1","-f","supabase/tests/care_reminders.sql"]],
  ["cu05-unit",process.execPath,["scripts/check-care-assistance.mjs"],`${root}/regression/cu-05-unit`],
  ["cu05-generated",process.execPath,["scripts/generate-care-assistance-contracts.mjs","--check"]],
  ["cu05-sql",process.execPath,["scripts/check-care-assistance-sql.mjs"]],
  ["contracts-cu04", process.execPath, ["scripts/check-care-summaries.mjs"]],
  [
    "generated-cu04",
    process.execPath,
    ["scripts/generate-care-summary-contracts.mjs", "--check"],
  ],
  ["sql-cu04", process.execPath, ["scripts/check-care-summaries-sql.mjs"]],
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
  ["voice-profiles", "npm", ["run", "test:voice:profiles"]],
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
  ["cu04-browser", process.execPath,["scripts/check-care-summaries-browser.mjs"],`${root}/regression/cu-04`],
]
const results = []
for (const [name, cmd, args, out] of jobs) {
  const only=process.argv.find(a=>a.startsWith("--only="))?.slice(7).split(",")
  if(only && !only.includes(name)) continue
  if (process.argv.includes("--unit") && (name.includes("browser") || name.includes("visual") || name === "cu01-medical" || name === "calendar")) continue
  if (process.argv.includes("--browser") && !(name.includes("browser") || name.includes("visual") || name === "cu01-medical" || name === "calendar")) continue
  const fd = fs.openSync(`${logs}/${name}.log`, "w")
  const start = new Date().toISOString()
  const run = spawnSync(cmd, args, {
    stdio: ["ignore", fd, fd],
    env: {
      ...process.env,
      CARE_EVIDENCE_OUT: out || `${root}/regression/${name}`,
      CARE_ASSIST_FIXTURES_OUT:`${root}/regression/cu-05-fixtures`,
      CARE_PUSH_ENABLED:"0",
      CARE_PUSH_PRIVATE_KEY:"",
      CARE_PUSH_WORKER_SECRET:"",
      OPENAI_API_KEY: "",
      CARE_OPENAI_API_KEY: "",
      CARE_ASSIST_ENABLED: "0",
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
    `${root}/regressions${process.argv.includes("--unit") ? "-unit" : process.argv.some(a=>a.startsWith("--only=")) ? "-repeat" : "-browser"}.json`,
    JSON.stringify(results, null, 2) + "\n",
  )
  console.log(name, run.status === 0 ? "PASS" : "FAIL")
}
process.exitCode = results.some((r) => r.exit !== 0) ? 1 : 0
