// Pruebas de fallo con cliente DB simulado; no equivalen a caída de Supabase.
import fs from "node:fs"
import assert from "node:assert/strict"
import vm from "node:vm"
import ts from "typescript"
const directory = process.env.UX05_OUTPUT || "docs/ux/evidence/ux-05"
const output = directory + "/contrato.json"
const results = []
function moduleFrom(path, imports) {
  const compiled = ts.transpileModule(fs.readFileSync(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const holder = { exports: {} }
  vm.runInNewContext(compiled, {
    module: holder,
    exports: holder.exports,
    require: (id) => {
      if (id === "server-only") return {}
      if (!(id in imports)) throw new Error("Import inesperado")
      return imports[id]
    },
    console: { error() {} },
    Date,
    Map,
    Error,
  })
  return holder.exports
}
const { readMetricRows } = moduleFrom("lib/metrics/read-rows.ts", {})
const { getDoctorUsageSummary, getDoctorUsageDailySeries } = moduleFrom("lib/metrics/queries.ts", {
  "./read-rows": { readMetricRows },
})
function fake({ failAt = -1, pdfError = false } = {}) {
  let page = 0
  const meta = Array.from({ length: 1001 }, (_, i) => ({
    id: String(i).padStart(6, "0"),
    status: i % 2 ? "validated" : "draft",
    input_mode: "mixed",
    recording_duration_seconds: 10,
    last_activity_at: "2026-09-16T10:00:00Z",
    created_at: "2026-09-16T10:00:00Z",
  }))
  return {
    from(table) {
      if (table === "consultation_usage_events")
        return {
          select() {
            return {
              eq() {
                return Promise.resolve({ count: 7, error: pdfError ? { code: "SIMULADO" } : null })
              },
            }
          },
        }
      const q = {
        select() {
          return q
        },
        order() {
          return q
        },
        limit() {
          return q
        },
        gt() {
          return q
        },
        gte() {
          return q
        },
        then(resolve, reject) {
          const i = page++
          return Promise.resolve(
            i === failAt
              ? { data: null, error: { code: "SIMULADO" } }
              : { data: meta.slice(i * 500, (i + 1) * 500), error: null },
          ).then(resolve, reject)
        },
      }
      return q
    },
  }
}
const summary = await getDoctorUsageSummary(fake())
assert.equal(summary.totalConsultations, 1001)
assert.equal(summary.validatedConsultations, 500)
assert.equal(summary.averageRecordingDurationSeconds, 10)
assert.equal(summary.pdfDownloads, 7)
assert.equal(summary.audioInputConsultations, 1001)
assert.equal(summary.manualInputConsultations, 1001)
results.push(
  "Agregación server-side recorre 1001 filas sin truncar; denominadores, mixtas y descargas conservados (DB simulada)",
)
await assert.rejects(getDoctorUsageSummary(fake({ failAt: 0 })))
await assert.rejects(getDoctorUsageSummary(fake({ failAt: 1 })))
await assert.rejects(getDoctorUsageSummary(fake({ pdfError: true })))
await assert.rejects(getDoctorUsageDailySeries(fake({ failAt: 0 })))
results.push(
  "Fallos en primera/segunda página, descargas o serie diaria lanzan error; nunca cero ni agregado parcial (DB simulada)",
)
const { getDoctorDashboardPreferences } = moduleFrom("lib/dashboard/preferences.ts", {
  "@/lib/dashboard/metrics": {
    DEFAULT_DASHBOARD_METRICS: ["total_consultations"],
    normalizeEnabledMetrics: (value) => value,
  },
})
const prefFake = (data, error) => ({
  auth: { getUser: async () => ({ data: { user: { id: "ficticio" } } }) },
  from() {
    return {
      select() {
        return {
          eq() {
            return { maybeSingle: async () => ({ data, error }) }
          },
        }
      },
    }
  },
})
await assert.rejects(
  getDoctorDashboardPreferences(prefFake(null, { code: "SIMULADO" }), { throwOnError: true }),
)
assert.equal(
  (await getDoctorDashboardPreferences(prefFake({ enabled_metrics: [] }, null), { throwOnError: true }))
    .length,
  0,
)
results.push(
  "Error de preferencias no sustituye por defaults en lectura estricta; elección vacía sigue siendo válida (DB simulada)",
)
fs.mkdirSync(directory, { recursive: true })
fs.writeFileSync(output, JSON.stringify(results, null, 2) + "\n")
console.log(`${results.length} grupos de contrato UX-05 correctos`)
