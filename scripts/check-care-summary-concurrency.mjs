// Two real PostgreSQL transactions + ordinary authenticated RPCs; local fixtures only.
import fs from "node:fs"
import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { randomUUID } from "node:crypto"
import { createClient } from "@supabase/supabase-js"
import { load } from "./lib/load-ts.mjs"
const settings = JSON.parse(
  fs.readFileSync("/tmp/batagris-supabase-status.json"),
)
assert.equal(settings.API_URL, "http://127.0.0.1:55321")
const f = JSON.parse(fs.readFileSync("/tmp/cu04-fixtures.json"))
const client = createClient(settings.API_URL, settings.ANON_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
})
assert.ifError((await client.auth.signInWithPassword(f.accounts.owner)).error)
const { emptyNews } = load("lib/care/news.ts")
const ids = [randomUUID(), randomUUID()]
const commands = ids.map((newsId) => ({
  operationId: randomUUID(),
  newsId,
  expectedVersion: 0,
  action: "create",
  reason: null,
  content: { ...emptyNews(), text: "Atomic fixture " + newsId },
}))
const quote = (s) => "'" + s.replaceAll("'", "''") + "'"
function transaction(sql) {
  const child = spawn(
    "psql",
    [
      "postgresql://postgres:postgres@127.0.0.1:55322/postgres",
      "-X",
      "-At",
      "-v",
      "ON_ERROR_STOP=1",
    ],
    { stdio: ["pipe", "pipe", "pipe"] },
  )
  let output = "",
    errors = ""
  let mark
  const locked = new Promise((resolve) => (mark = resolve))
  child.stdout.on("data", (b) => {
    output += b
    if (output.includes("LOCKED")) mark()
  })
  child.stderr.on("data", (b) => (errors += b))
  const done = new Promise((resolve, reject) =>
    child.on("exit", (code) =>
      code === 0 ? resolve() : reject(Error(errors)),
    ),
  )
  child.stdin.end(sql)
  return { locked, done }
}
const run = transaction(
  `begin; select set_config('request.jwt.claim.sub',${quote(f.accounts.owner.id)},true); select public.care_news_command(${quote(f.circleA)},${quote(JSON.stringify(commands[0]))}::jsonb);select 'LOCKED';select pg_sleep(1);select public.care_news_command(${quote(f.circleA)},${quote(JSON.stringify(commands[1]))}::jsonb);commit;`,
)
await run.locked
const preview = randomUUID(),
  response = await client.rpc("care_summary_command", {
    p_circle: f.circleA,
    p_command: {
      action: "preview",
      operationId: randomUUID(),
      id: preview,
      period: {
        preset: "seven",
        from: null,
        to: null,
        zone: "UTC",
        olderQuestions: true,
      },
    },
  })
await run.done
assert.ifError(response.error)
assert.equal(response.data.status, 200)
const doc = await client.rpc("care_summary_read", {
  p_circle: f.circleA,
  p_id: preview,
  p_preview: true,
})
assert.ifError(doc.error)
assert(
  ids.every((id) => doc.data.document.news.some((n) => n.id === id)),
  "Complete state after both corrections, no mixing pages",
)
const out = "docs/cuidador/evidence/cu-04/concurrency.json"
fs.writeFileSync(
  out,
  JSON.stringify(
    {
      checkedAt: new Date().toISOString(),
      passed: [
        "Concurrent generation waits for circle transaction and captures both writes",
        "No public clock override; real local Auth/RPC/Postgres",
      ],
      injected: [
        "One-second PostgreSQL transaction pause, no provider simulation",
      ],
    },
    null,
    2,
  ) + "\n",
)
console.log("CU-04 consistent concurrent snapshot: PASS")
