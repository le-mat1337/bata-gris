// Interactive local demo, with the real locally configured voice worker.
import fs from "node:fs"
import assert from "node:assert/strict"
import next from "next"
import http from "node:http"
import { localTestSettings } from "./lib/local-test-settings.mjs"
if (fs.existsSync(".env.local")) process.loadEnvFile(".env.local")
const settings = localTestSettings()
assert.equal(settings.API_URL, "http://127.0.0.1:55321")
process.env.NEXT_PUBLIC_SUPABASE_URL = settings.API_URL
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = settings.ANON_KEY
process.env.SUPABASE_SERVICE_ROLE_KEY = settings.SERVICE_ROLE_KEY
const app = next({ dev: false, dir: process.cwd(), hostname: "127.0.0.1", port: 3125 })
await app.prepare()
http
  .createServer(app.getRequestHandler())
  .listen(3125, "127.0.0.1", () => console.log("Hospital Demo: http://localhost:3125"))
