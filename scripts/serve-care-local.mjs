// Dedicated local process, never loads remote keys or paid API credentials.
import fs from "node:fs"
import { spawn } from "node:child_process"
import assert from "node:assert/strict"
const settings = JSON.parse(fs.readFileSync("/tmp/batagris-supabase-status.json", "utf8"))
assert.equal(settings.API_URL, "http://127.0.0.1:55321")
const mode = process.argv[2] || "start"
assert(["build", "start"].includes(mode))
const env = {
  ...process.env,
  NEXT_PUBLIC_SUPABASE_URL: settings.API_URL,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: settings.ANON_KEY,
  SUPABASE_SERVICE_ROLE_KEY: settings.SERVICE_ROLE_KEY,
  OPENAI_API_KEY: "",
  WHO_ICD_CLIENT_ID: "",
  WHO_ICD_CLIENT_SECRET: "",
  BATAGRIS_ADMIN_EMAILS: "",
}
const child = spawn(
  mode === "build" ? "npm" : process.execPath,
  mode === "build" ? ["run", "build"] : [
    "node_modules/next/dist/bin/next",
    mode,
    ...(mode === "start" ? ["--hostname", "127.0.0.1", "--port", "3125"] : []),
  ],
  { stdio: "inherit", env },
)
child.on("exit", (code) => {
  process.exitCode = code ?? 1
})
