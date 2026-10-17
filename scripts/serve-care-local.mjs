// Dedicated local process, never loads remote keys or paid API credentials.
import fs from "node:fs"
import { spawn } from "node:child_process"
import assert from "node:assert/strict"
import path from "node:path"
const settings = JSON.parse(fs.readFileSync("/tmp/batagris-supabase-status.json", "utf8"))
assert.equal(settings.API_URL, "http://127.0.0.1:55321")
const mode = process.argv[2] || "start"
assert(["build", "start"].includes(mode))
const port = process.argv.find(a => a.startsWith("--port="))?.slice(7) || "3125"
assert(["3125", "3126"].includes(port), "Only dedicated local care ports")
const env = {
  ...process.env,
  NEXT_PUBLIC_SUPABASE_URL: settings.API_URL,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: settings.ANON_KEY,
  SUPABASE_SERVICE_ROLE_KEY: settings.SERVICE_ROLE_KEY,
  OPENAI_API_KEY: "",
  CARE_OPENAI_API_KEY: "",
  CARE_ASSIST_ENABLED: "0",
  CARE_ASSIST_TEST_MODE: "0",
  CARE_PUSH_ENABLED: "0",
  CARE_PUSH_PUBLIC_KEY: "",
  CARE_PUSH_PRIVATE_KEY: "",
  CARE_PUSH_SUBJECT: "",
  CARE_PUSH_WORKER_SECRET: "",
  CARE_PUSH_TEST_MODE: "0",
  WHO_ICD_CLIENT_ID: "",
  WHO_ICD_CLIENT_SECRET: "",
  BATAGRIS_ADMIN_EMAILS: "",
}
// Only this explicit test invocation installs a network-blocking provider double.
// Never accepts a caller's key or NODE_OPTIONS. Ordinary build/start stays disabled.
env.NODE_OPTIONS = ""
if (process.argv.includes("--push-fixture")) {
  assert.equal(mode, "start")
  assert(!process.argv.includes("--assist-fixture"))
  const push=JSON.parse(fs.readFileSync("/tmp/cu06-push-config.json","utf8"))
  Object.assign(env,{CARE_PUSH_ENABLED:"1",CARE_PUSH_PUBLIC_KEY:push.publicKey,CARE_PUSH_PRIVATE_KEY:push.privateKey,CARE_PUSH_SUBJECT:"mailto:cu06@example.invalid",CARE_PUSH_WORKER_SECRET:push.workerSecret,CARE_PUSH_TEST_MODE:"1"})
  env.NODE_OPTIONS=`--import=${path.resolve("scripts/fixtures/care-push-transport.mjs")}`
}
if (process.argv.includes("--assist-fixture")) {
  assert.equal(mode, "start")
  env.CARE_OPENAI_API_KEY = "cu05-local-double-not-a-key"
  env.CARE_ASSIST_ENABLED = "1"
  env.CARE_ASSIST_TEST_MODE = "1"
  env.NODE_OPTIONS = `--import=${path.resolve("scripts/fixtures/care-assist-provider.mjs")}`
}
const child = spawn(
  mode === "build" ? "npm" : process.execPath,
  mode === "build" ? ["run", "build"] : [
    "node_modules/next/dist/bin/next",
    mode,
    ...(mode === "start" ? ["--hostname", "127.0.0.1", "--port", port] : []),
  ],
  { stdio: "inherit", env },
)
child.on("exit", (code) => {
  process.exitCode = code ?? 1
})
