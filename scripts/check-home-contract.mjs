// Contratos con DB simulada: no sustituyen la prueba integrada de RLS.
import assert from "node:assert/strict"
import fs from "node:fs"
import vm from "node:vm"
import ts from "typescript"
import { z } from "zod"
import { createTranslator } from "use-intl/core"
function load(path, imports = {}) {
  const holder = { exports: {} }
  vm.runInNewContext(
    ts.transpileModule(fs.readFileSync(path, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText,
    {
      module: holder,
      exports: holder.exports,
      require: (id) => imports[id],
      Date,
      Intl,
    },
  )
  return holder.exports
}
// lib/home/dates.ts formatea con el idioma explícito (ADR-042): se le pasan los módulos de i18n que importa.
const dates = load("lib/home/dates.ts", {
  "@/lib/i18n/config": load("lib/i18n/config.ts"),
  "@/lib/i18n/format": load("lib/i18n/format.ts"),
})
// Traductor real de staffShell en español: el texto esperado es el de siempre.
const es = createTranslator({
  locale: "es-AR",
  messages: { staffShell: JSON.parse(fs.readFileSync("messages/es-AR/staffShell.json", "utf8")) },
  namespace: "staffShell",
})
assert.equal(
  dates.homeDay(
    new Date("2026-09-25T02:59:59Z"),
    "America/Argentina/Buenos_Aires",
  ),
  "2026-09-24",
)
assert.equal(
  dates.homeDay(
    new Date("2026-09-25T03:00:00Z"),
    "America/Argentina/Buenos_Aires",
  ),
  "2026-09-25",
)
assert.equal(
  dates.consultationDate(
    "2026-09-24T02:00:00Z",
    "2026-09-24",
    "America/Argentina/Buenos_Aires",
    es,
    "es-AR",
  ),
  "Ayer",
)
assert.match(dates.calendarLabel("2026-09-24", false, "es-AR"), /24/)
assert.equal(
  dates.consultationHref("same-id", "draft"),
  "/consultations/same-id",
)
assert.equal(
  dates.consultationHref("same-id", "ai_generated"),
  "/consultations/same-id#resultado",
)

// Un mismo instante cae en días diferentes según el dispositivo.
const instant = new Date("2026-09-24T23:30:00Z")
for (const [zone, expected] of [
  ["Europe/Madrid", "2026-09-25"],
  ["America/Los_Angeles", "2026-09-24"],
  ["Pacific/Kiritimati", "2026-09-25"],
  ["Pacific/Honolulu", "2026-09-24"],
]) {
  assert.equal(dates.homeDay(instant, zone), expected)
}
assert.equal(
  dates.homeDay(new Date("2026-09-24T18:30:00Z"), "Asia/Kolkata"),
  "2026-09-25",
)
assert.equal(
  dates.consultationDate(
    "2026-03-08T09:59:00Z",
    "2026-03-08",
    "America/Los_Angeles",
    es,
    "es-AR",
  ),
  "Hoy, 01:59",
)
assert.equal(
  dates.consultationDate(
    "2026-03-08T10:00:00Z",
    "2026-03-08",
    "America/Los_Angeles",
    es,
    "es-AR",
  ),
  "Hoy, 03:00",
)
assert.equal(dates.isValidTimeZone("Inventada/Zona"), false)
assert.equal(dates.isCalendarDay("2026-02-30"), false)
assert.equal(dates.isCalendarDay("2028-02-29"), true)

let calls = [],
  failure = false,
  authenticated = true
const chain = new Proxy(
  {},
  {
    get: (_, method) =>
      method === "then"
        ? (resolve) =>
            resolve({
              data: Array.from({ length: 6 }, (_, i) => ({
                id: String(i),
                follow_up_date: "2026-09-25",
              })),
              count: 137,
              error: failure ? {} : null,
            })
        : (...args) => {
            calls.push([method, ...args])
            return chain
          },
  },
)
const { POST } = load("app/api/home/route.ts", {
  zod: { z },
  "@/lib/home/dates": dates,
  "@/lib/patients/server": {
    getAuthenticatedDoctor: async () => ({
      doctorId: authenticated ? "session-doctor" : null,
      response: { status: 401 },
      supabase: {
        from: (...args) => {
          calls.push(["from", ...args])
          return chain
        },
      },
    }),
    privateJson: (body, status = 200) => ({ body, status }),
  },
  // Los errores salen como clave traducida en el borde (ADR-042); acá basta el estado.
  "@/lib/care/server": { apiError: async (status, key) => ({ body: { error: key }, status }) },
})
async function request(body) {
  calls = []
  return POST({
    json: async () => ({
      day: "2026-09-24",
      timeZone: "Europe/Madrid",
      ...body,
    }),
  })
}
let r = await request({ block: "pending" })
assert.equal(r.body.total, 137)
assert.equal(r.body.rows.length, 5)
assert(
  calls.some(
    (c) => c[0] === "eq" && c[1] === "doctor_id" && c[2] === "session-doctor",
  ),
)
assert.deepEqual(Array.from(calls.find((c) => c[0] === "in")[2]), [
  "draft",
  "summarized",
  "ai_generated",
  "transcribed",
])
assert(
  calls.some(
    (c) =>
      c[0] === "order" && c[1] === "created_at" && c[2].ascending === false,
  ),
)
await request({ block: "recent" })
assert(
  calls.some((c) => c[0] === "eq" && c[1] === "status" && c[2] === "validated"),
)
assert(calls.some((c) => c[0] === "order" && c[1] === "validated_at"))
r = await request({ block: "future" })
assert.equal(r.body.rows.length, 2)
assert(r.body.next)
assert(
  calls.some(
    (c) => c[0] === "eq" && c[1] === "follow_up_required" && c[2] === true,
  ),
)
assert(calls.some((c) => c[0] === "gt" && c[1] === "follow_up_date"))
assert(!calls.some((c) => c[0] === "eq" && c[1] === "status"))
await request({ block: "today" })
assert(calls.some((c) => c[0] === "eq" && c[1] === "follow_up_date"))
assert.equal(
  (await request({ block: "pending", doctorId: "foreign" })).status,
  400,
)
assert.equal(
  (await request({ block: "today", cursor: { date: "bad", id: "bad" } }))
    .status,
  400,
)
// El filtro coincide con el día comunicado por el dispositivo, no con el servidor.
for (const day of ["2026-09-24", "2026-09-25"]) {
  const result = await request({ block: "today", day })
  assert.equal(result.body.today, day)
  assert(
    calls.some(
      (c) => c[0] === "eq" && c[1] === "follow_up_date" && c[2] === day,
    ),
  )
  await request({ block: "future", day })
  assert(
    calls.some(
      (c) => c[0] === "gt" && c[1] === "follow_up_date" && c[2] === day,
    ),
  )
}
assert.equal((await request({ block: "today", day: "2026-02-30" })).status, 400)
assert.equal(
  (await request({ block: "today", timeZone: "Inventada/Zona" })).status,
  400,
)
assert.equal(
  (await request({ block: "today", timeZone: undefined })).status,
  400,
)
failure = true
assert.equal((await request({ block: "pending" })).status, 500)
authenticated = false
assert.equal((await request({ block: "pending" })).status, 401)
assert.equal(calls.length, 0)
console.log(
  "OK: día del dispositivo, fechas calendario, enlaces por ID, muestras/conteos, filtros, autorización y errores (DB simulada)",
)
