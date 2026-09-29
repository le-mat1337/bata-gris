// Local only. Keeps credentials out of arguments, source control and console output.
import fs from "node:fs"
import { randomBytes } from "node:crypto"
import { execFileSync, spawn } from "node:child_process"
import { localTestSettings } from "./lib/local-test-settings.mjs"
if (fs.existsSync(".env.local")) process.loadEnvFile(".env.local")
const settings = localTestSettings()
const file = "/tmp/batagris-voice-worker.env", secret = randomBytes(32).toString("hex")
fs.writeFileSync(file, `VOICE_WORKER_SECRET=${secret}\nOPENAI_API_KEY=${process.env.OPENAI_API_KEY || ""}\n`, { mode: 0o600 })
fs.chmodSync(file, 0o600)
execFileSync("psql", [settings.DB_URL, "-X", "-v", "ON_ERROR_STOP=1"], {
  input: `insert into public.voice_worker_config(singleton,url,secret) values(true,'http://kong:8000/functions/v1/voice-worker','${secret}') on conflict(singleton) do update set url=excluded.url,secret=excluded.secret;`, stdio: ["pipe", "ignore", "pipe"],
})
console.log("Starting local voice worker; credentials stored privately in /tmp")
const child = spawn("supabase", ["functions", "serve", "voice-worker", "--env-file", file, "--no-verify-jwt"], { stdio: "inherit" })
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal))
child.on("exit", code => { process.exitCode = code ?? 0 })
