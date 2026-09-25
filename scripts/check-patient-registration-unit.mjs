import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import vm from "node:vm"
import { createRequire } from "node:module"
import ts from "typescript"
const require = createRequire(import.meta.url)
const cache = new Map()
function load(file) {
  file = path.resolve(file)
  if (cache.has(file)) return cache.get(file)
  const mod = { exports: {} }
  cache.set(file, mod.exports)
  const code = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText
  vm.runInThisContext(`(function(module,exports,require){${code}\n})`)(mod, mod.exports, (id) =>
    id.startsWith("@/")
      ? load(id.slice(2) + ".ts")
      : id.startsWith(".")
        ? load(path.resolve(path.dirname(file), id) + ".ts")
        : require(id),
  )
  return mod.exports
}
const {
  registrationSchema: schema,
  registrationPayload: payload,
  initialRegistration: initial,
  registrationRow: row,
  normalizeDocument,
} = load("lib/patients/registration.ts")
const { patientAge } = load("lib/patients/directory.ts")
const valid = {
  ...initial,
  firstName: "  李   Ana-María ",
  lastName: "O’Connor",
  documentUnknown: true,
  birthDateUnknown: true,
  noContact: true,
  coverageStatus: "unknown",
}
assert.equal(schema.parse(valid).firstName, "李 Ana-María")
assert.equal(schema.safeParse({ ...valid, lastName: "", noLastName: true }).success, true)
assert.equal(schema.safeParse({ ...valid, lastName: "" }).success, false)
for (const input of [
  { ...valid, birthDateUnknown: false, birthDate: "2999-12-01" },
  { ...valid, birthDateUnknown: false, birthDate: "2025-02-29" },
  { ...valid, gender: "invalid" },
  { ...valid, nationalities: ["XX"] },
  { ...valid, phone: "+14155552671" },
  { ...valid, documentUnknown: false, dni: "00000012", documentCountry: "XX" },
  { ...valid, coverageStatus: "with_coverage" },
])
  assert.equal(schema.safeParse(input).success, false)
const memory = {
  ...valid,
  dni: "28.450.123",
  birthDate: "1983-03-12",
  phone: "11 5555-0142",
  email: "bad",
  lastName: "Recuperable",
  noLastName: true,
  coverage: "OSDE",
}
const send = payload(memory)
assert(schema.safeParse(send).success)
assert.equal(send.dni, "")
assert.equal(send.birthDate, "")
assert.equal(send.email, "")
assert.equal(send.lastName, "")
assert.equal(send.coverage, "")
assert.equal(memory.dni, "28.450.123")
assert.equal(normalizeDocument("00.012-345"), "00012345")
for (const [country, number, expected] of [
  ["AR", "11 5555-0142", "+541155550142"],
  ["US", "(415) 555-2671", "+14155552671"],
  ["ES", "612 34 56 78", "+34612345678"],
]) {
  const p = schema.parse({ ...valid, noContact: false, phoneCountry: country, phone: number })
  assert.equal(row(p).phone, expected)
  assert.equal(schema.safeParse({ ...p, email: "mal" }).success, false)
}
assert.equal(
  schema.safeParse({ ...valid, noContact: false, phoneCountry: "US", phone: "+34612345678" })
    .success,
  false,
)
assert.equal(
  schema.safeParse({
    ...valid,
    noContact: false,
    email: "a@example.test",
    contactOwner: "responsible",
  }).success,
  false,
)
assert.equal(
  schema.safeParse({
    ...valid,
    noContact: false,
    email: " a@example.test ",
    contactOwner: "responsible",
    responsibleName: "Ana",
    responsibleRelationship: "Madre",
  }).success,
  true,
)
assert.equal(schema.safeParse({ ...valid, country: "AR", postalCode: "T4000ABC" }).success, true)
assert.equal(schema.safeParse({ ...valid, country: "CA", postalCode: "K1A 0B1" }).success, true)
assert.equal(schema.safeParse({ ...valid, country: "AR", postalCode: "incorrecto" }).success, false)
assert.equal(patientAge({ birth_date: "2026-09-20", age: null }, "2026-09-25"), "5 días")
assert.equal(patientAge({ birth_date: "2026-01-20", age: null }, "2026-09-25"), "8 meses")
assert.equal(patientAge({ birth_date: "2024-09-25", age: null }, "2026-09-25"), "2 años")
console.log(
  "OK: schema compartido, Unicode, excepciones coherentes y recuperables, fechas, menores, catálogo, teléfono internacional, responsable, email y códigos postales",
)
