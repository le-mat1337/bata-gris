import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import vm from "node:vm"
import { createRequire } from "node:module"
import { execFileSync } from "node:child_process"
import ts from "typescript"
import * as pdf from "@react-pdf/renderer"
const require = createRequire(import.meta.url)
function load(file) {
  file = path.resolve(file)
  const mod = { exports: {} }
  const code = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  }).outputText
  vm.runInThisContext(`(function(module,exports,require){${code}\n})`)(mod, mod.exports, (id) => {
    if (id === "@react-pdf/renderer") return pdf
    if (id.startsWith("@/") || id.startsWith(".")) {
      const source = id.startsWith("@/") ? id.slice(2) : path.resolve(path.dirname(file), id)
      return load(source + (fs.existsSync(source + ".ts") ? ".ts" : ".tsx"))
    }
    return require(id)
  })
  return mod.exports
}
const { renderFinalReportPdf } = load("lib/reports/final-report-renderer.tsx")
const { documentLabel, contactOwnerLabel } = load("lib/patients/presentation.ts")
const birth = new Date()
birth.setDate(birth.getDate() - 5)
const patient = {
  dni: "AB001239",
  document_type: "passport",
  document_country: "US",
  contact_owner: "responsible",
  responsible_name: "Ana ficticia",
  responsible_relationship: "Madre",
}
const data = {
  reportTitle: "Informe clínico validado — PRUEBA FICTICIA",
  consultationId: "prueba-ficticia",
  createdAt: new Date().toISOString(),
  validatedAt: new Date().toISOString(),
  doctor: { name: "Profesional ficticio", licenseNumber: "TEST", email: "test@example.invalid" },
  patient: {
    fullName: "Paciente ficticio",
    dni: patient.dni,
    documentLabel: documentLabel(patient),
    contactOwner: contactOwnerLabel(patient),
    apartment: "2 B",
    birthDate: birth.toLocaleDateString("sv-SE"),
    age: 0,
    gender: "unknown",
    nationality: "Argentina, Estados Unidos",
    address: "Calle ficticia",
    locality: "Tucumán",
    country: "Argentina",
    postalCode: "T4000ABC",
    phone: "+14155552671",
    email: null,
    coverage: null,
    coverageStatus: "with_coverage",
    complementaryStudies: null,
  },
  clinicalSummary: null,
  sections: [],
  validationNotes: null,
  followUp: null,
  metadata: { validationVersion: "TEST", promptVersion: "TEST", modelUsed: "TEST" },
}
console.log("Renderizando PDF ficticio")
const buffer = await renderFinalReportPdf(data)
console.log("PDF renderizado; comprobando texto")
fs.mkdirSync("docs/ux/evidence/patient-registration", { recursive: true })
fs.writeFileSync("docs/ux/evidence/patient-registration/informe-ficticio.pdf", buffer)
const text = execFileSync(
  "pdftotext",
  ["docs/ux/evidence/patient-registration/informe-ficticio.pdf", "-"],
  { encoding: "utf8", timeout: 10000 },
)
for (const expected of [
  "Pasaporte AB001239",
  "Estados Unidos",
  "Responsable: Ana ficticia (Madre)",
  "2B",
  "5 días",
  "Con cobertura",
])
  assert(text.includes(expected), expected)
assert(!text.includes("DNI"))
fs.mkdirSync("docs/ux/evidence/patient-registration", { recursive: true })
fs.writeFileSync("docs/ux/evidence/patient-registration/informe-ficticio.pdf", buffer)
console.log(
  "OK: PDF real: pasaporte sin rótulo DNI, país, responsable, departamento, nacionalidades, edad en días y cobertura sin nombre",
)
