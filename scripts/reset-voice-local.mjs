// Destructivo y explícito: borra solamente datos clínicos ficticios del Supabase local.
import fs from "node:fs"
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { createClient } from "@supabase/supabase-js"
import { localTestSettings } from "./lib/local-test-settings.mjs"
assert(process.argv.includes("--confirm-fictitious"), "Requiere --confirm-fictitious. Conserva cuentas; elimina pacientes/consultas locales.")
const settings = localTestSettings()
const client = createClient(settings.API_URL, settings.SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const paths = execFileSync("psql", [settings.DB_URL, "-X", "-At", "-v", "ON_ERROR_STOP=1"], { input: "select name from storage.objects where bucket_id='consultation-audio';", encoding: "utf8" }).trim().split("\n").filter(Boolean)
for (let i = 0; i < paths.length; i += 100) {
  const { error } = await client.storage.from("consultation-audio").remove(paths.slice(i, i + 100)); assert.ifError(error)
}
execFileSync("psql", [settings.DB_URL, "-X", "-v", "ON_ERROR_STOP=1", "-v", "voice_local_reset=true"], { input: fs.readFileSync("scripts/reset-voice-local.sql", "utf8"), stdio: ["pipe", "inherit", "inherit"] })
