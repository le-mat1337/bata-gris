// Local production host; no remote credentials or provider calls.
import next from "next"
import http from "node:http"
import { localTestSettings } from "./lib/local-test-settings.mjs"
const settings = localTestSettings()
process.env.NEXT_PUBLIC_SUPABASE_URL = settings.API_URL
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = settings.ANON_KEY
process.env.SUPABASE_SERVICE_ROLE_KEY = settings.SERVICE_ROLE_KEY
process.env.OPENAI_API_KEY = "local-visual-fixtures"
const port = Number(process.env.VISUAL_PORT || 3121)
const app = next({ dev: false, hostname: "127.0.0.1", port })
await app.prepare()
http.createServer(app.getRequestHandler()).listen(port, "127.0.0.1", () => console.log(`Visual test host: ${port}`))
