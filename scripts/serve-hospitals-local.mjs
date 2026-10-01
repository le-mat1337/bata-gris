// Dedicated local test process; never reads remote Supabase credentials.
import fs from "node:fs"
import next from "next"
import http from "node:http"
const settings = JSON.parse(fs.readFileSync("/tmp/batagris-supabase-status.json", "utf8"))
if (settings.API_URL !== "http://127.0.0.1:55321") throw Error("Local Supabase required")
process.env.NEXT_PUBLIC_SUPABASE_URL = settings.API_URL
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = settings.ANON_KEY
process.env.SUPABASE_SERVICE_ROLE_KEY = settings.SERVICE_ROLE_KEY
process.env.OPENAI_API_KEY = "disabled-hospital-tests"
const app = next({ dev: false, dir: process.cwd(), hostname: "127.0.0.1", port: 3125 })
await app.prepare()
http
  .createServer(app.getRequestHandler())
  .listen(3125, "127.0.0.1", () => console.log("Hospital test server: http://127.0.0.1:3125"))
