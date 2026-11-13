// Utilidades reales, sin navegador/DB. La suite integrada prueba la ordenación SQL.
import assert from "node:assert/strict"
import fs from "node:fs"
import vm from "node:vm"
import ts from "typescript"
import { createTranslator } from "use-intl/core"
function load(file, imports = {}) {
  const mod = { exports: {} }
  vm.runInNewContext(
    ts.transpileModule(fs.readFileSync(file, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText,
    {
      module: mod,
      exports: mod.exports,
      require: (id) => imports[id],
      Date,
      Intl,
    },
  )
  return mod.exports
}
const patient = load("lib/consultations/patient.ts")
// Traductores reales de messages/*/patients.json (ADR-042): español por defecto, inglés pasado explícitamente.
const translator = (locale, file) =>
  createTranslator({ locale, messages: { patients: JSON.parse(fs.readFileSync(file, "utf8")) }, namespace: "patients" })
const es = translator("es-AR", "messages/es-AR/patients.json")
const en = translator("en-US", "messages/en-US/patients.json")
const { patientAge, patientCoverage, initials } = load(
  "lib/patients/directory.ts",
  { "@/lib/consultations/patient": patient, "./text": { spanishText: () => ({ t: es, locale: "es-AR" }) } },
)
const day = "2026-09-24"
for (const [birth, age, expected] of [
  ["1983-03-12", null, "43 años"],
  ["2024-09-24", null, "2 años"],
  ["2024-09-25", null, "23 meses"],
  ["2026-01-24", null, "8 meses"],
  ["2026-08-24", null, "1 mes"],
  ["2026-09-15", null, "9 días"],
  ["2026-09-23", null, "1 día"],
  ["2026-09-24", null, "0 días"],
  ["2026-09-25", 99, "No informada"],
  ["2026-02-30", 99, "No informada"],
  ["fecha inválida", null, "No informada"],
  ["1800-01-01", null, "No informada"],
  [null, 43, "43 años (registrada)"],
  [null, null, "No informada"],
  [null, -1, "No informada"],
])
  assert.equal(patientAge({ birth_date: birth, age }, day), expected)
assert.equal(
  patientCoverage({ coverage: null, coverage_status: null }),
  "No informada",
)
assert.equal(
  patientCoverage({ coverage: null, coverage_status: "unknown" }),
  "No informada",
)
assert.equal(
  patientCoverage({ coverage: null, coverage_status: "without_coverage" }),
  "Sin cobertura",
)
assert.equal(
  patientCoverage({ coverage: null, coverage_status: "with_coverage" }),
  "Con cobertura · sin nombre",
)
assert.equal(
  patientCoverage({ coverage: " OSDE ", coverage_status: null }),
  "OSDE",
)
// Inglés: plurales ICU y «Not recorded» (ADR-042).
for (const [birth, age, expected] of [
  ["1983-03-12", null, "43 years"],
  ["2026-08-24", null, "1 month"],
  ["2026-09-23", null, "1 day"],
  ["2026-09-24", null, "0 days"],
  [null, 1, "1 year (on file)"],
  [null, 43, "43 years (on file)"],
  [null, null, "Not recorded"],
])
  assert.equal(patientAge({ birth_date: birth, age }, day, en), expected)
assert.equal(patientCoverage({ coverage: null, coverage_status: "with_coverage" }, en), "Has coverage · no plan name")
assert.equal(patientCoverage({ coverage: null, coverage_status: "without_coverage" }, en), "No coverage")
assert.equal(initials(" María Alejandra Fernández "), "MF")
assert.equal(initials(null), "—")
console.log(
  "OK: edades años/meses/días, calendario/fechas inválidas/futuras, legacy explícita, cobertura conocida/desconocida, iniciales",
)
