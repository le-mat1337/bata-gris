/**
 * Smoke test de runtime del informe PDF (Sesión 10). NO es parte del build ni
 * de la app: verifica que buildFinalReportData + renderFinalReportPdf producen
 * un PDF válido, ejerciendo secciones aceptada/editada/rechazada. Correr con:
 *   npx tsx scripts/pdf-smoke.mts
 */
import { writeFileSync } from "node:fs"
import { buildFinalReportData } from "@/lib/reports/final-report-data"
import { renderFinalReportPdf } from "@/lib/reports/final-report-renderer"
import type { ClinicalValidation } from "@/lib/schemas/clinical-validation"

const validation: ClinicalValidation = {
  sourceAiMetadata: { promptVersion: "clinical-analysis.v2", modelUsed: "gpt-5.4-mini" },
  validationVersion: "clinical-validation.v1",
  validatedByDoctorAt: "2026-06-22T14:00:00.000Z",
  validationNotes: "Revisado y ajustado en consulta.",
  sections: [
    { sectionKey: "resumenClinico", label: "Resumen clínico", action: "accepted", original: "Paciente con dolor abdominal de 2 días.", final: "Paciente con dolor abdominal de 2 días." },
    { sectionKey: "datosClinicosEstructurados", label: "Datos clínicos estructurados", action: "edited", original: {}, final: "Motivo: dolor abdominal\nAlergias: no informado" },
    { sectionKey: "triage", label: "Triage orientativo", action: "accepted", original: "Nivel orientativo: bajo", final: "Nivel orientativo: bajo" },
    { sectionKey: "diagnosticosDiferenciales", label: "Diagnósticos diferenciales sugeridos", action: "accepted", original: "1. Gastroenteritis", final: "1. Gastroenteritis (probabilidad media)\n   Fundamento: cuadro compatible" },
    { sectionKey: "pautasAlarma", label: "Pautas de alarma", action: "accepted", original: "- Fiebre persistente", final: "- Fiebre persistente >48h\n- Dolor en aumento" },
    { sectionKey: "preguntasFaltantes", label: "Preguntas faltantes", action: "rejected", original: "x", final: null, note: "No aplica a este caso." },
    { sectionKey: "sugerenciasMedicas", label: "Sugerencias médicas a considerar", action: "accepted", original: "-", final: "- Considerar laboratorio según criterio médico" },
    { sectionKey: "limitaciones", label: "Limitaciones", action: "accepted", original: "-", final: "- Sin examen físico estructurado\n- Análisis basado solo en el resumen" },
    { sectionKey: "disclaimer", label: "Disclaimer", action: "accepted", original: "-", final: "Análisis orientativo; requiere validación médica obligatoria." },
  ],
}

const data = buildFinalReportData({
  consultationId: "11111111-2222-3333-4444-555555555555",
  createdAt: "2026-06-22T13:30:00.000Z",
  validatedAt: "2026-06-22T14:00:00.000Z",
  clinicalSummary: "Resumen clínico no literal de prueba.",
  validationNotes: "Revisado y ajustado en consulta.",
  validation,
  analysis: null, // fuerza el serializador genérico (fallback) sobre `final`
  doctor: { name: "Dra. Prueba", licenseNumber: "MN 12345", email: "prueba@batagris.com" },
  patient: { fullName: "Paciente Ficticio", dni: "30111222", age: 41, gender: "female", coverage: "OSDE" },
})

// Asserts de shape sin PDF.
const rejected = data.sections.find((s) => s.action === "rejected")
if (!rejected || rejected.content !== null) throw new Error("Sección rechazada debe tener content null")
if (rejected.rejectedReason !== "No aplica a este caso.") throw new Error("Motivo de rechazo no propagado")
if (data.sections.length !== 9) throw new Error(`Esperaba 9 secciones, hay ${data.sections.length}`)
if (data.reportTitle !== "Informe clínico validado") throw new Error("Título incorrecto")
const dx = data.sections.find((s) => s.key === "diagnosticosDiferenciales")
if (!dx || !dx.label.includes("impresión clínica validada")) throw new Error("Label de diferenciales no aclarado")

const pdf = await renderFinalReportPdf(data)
const header = pdf.subarray(0, 5).toString("latin1")
if (header !== "%PDF-") throw new Error(`No es un PDF (header=${header})`)
writeFileSync("/tmp/batagris-informe-smoke.pdf", pdf)

console.log("OK pdf-smoke:")
console.log("  secciones:", data.sections.length, "| rechazada sin contenido IA:", rejected.content === null)
console.log("  header:", header, "| bytes:", pdf.length)
console.log("  archivo: /tmp/batagris-informe-smoke.pdf")
