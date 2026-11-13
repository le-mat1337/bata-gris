import { z } from "zod"
import { voiceDocumentText, type VoiceLanguage } from "./i18n.ts"

export const VOICE_VERSION = "voice.v1"
export const TRIAGE = {
  1: { label: "Inmediata", color: "Rojo", className: "border-red-300 bg-red-50 text-red-900", reference: "Inmediato" },
  2: { label: "Muy urgente", color: "Naranja", className: "border-orange-300 bg-orange-50 text-orange-900", reference: "10 minutos" },
  3: { label: "Urgente", color: "Amarillo", className: "border-yellow-400 bg-yellow-50 text-yellow-950", reference: "60 minutos" },
  4: { label: "Menos urgente", color: "Verde", className: "border-green-300 bg-green-50 text-green-900", reference: "120 minutos" },
  5: { label: "No urgente", color: "Azul", className: "border-blue-300 bg-blue-50 text-blue-900", reference: "240 minutos" },
} as const
export type Priority = keyof typeof TRIAGE
const text = z.string().max(12000)
const line = z.string().max(2000)
export const referenceSchema = z.object({ title: z.string().max(300), url: z.string().regex(/^https:\/\//).max(2000) }).strict()
export const documentSchema = z.object({
  reason: line,
  summary: text,
  findings: text,
  diagnoses: z.array(z.object({ name: line, status: z.enum(["provisional", "confirmado", "descartado"]), basis: line }).strict()).max(20),
  recommendations: text,
  doctorTreatment: text,
  medicationOptions: z.array(z.object({ name: line, rationale: line, references: z.array(referenceSchema).max(5) }).strict()).max(10),
  alarms: text,
  followUp: text,
  triage: z.object({ level: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]).nullable(), rationale: line, missing: z.array(line).max(20) }).strict(),
  limitations: z.array(line).max(20),
}).strict()
export type ConsultationDocument = z.infer<typeof documentSchema>
// Same document as SQL voice_empty() for Spanish. ADR-042: an English consultation gets its default rationale in English.
export const emptyDocument = (language: VoiceLanguage = "es"): ConsultationDocument => ({ reason: "", summary: "", findings: "", diagnoses: [], recommendations: "", doctorTreatment: "", medicationOptions: [], alarms: "", followUp: "", triage: { level: null, rationale: voiceDocumentText(language).insufficientInformation, missing: [] }, limitations: [] })
export const sourceReferenceSchema = z.object({ id: z.string().uuid(), revision: z.number().int().positive() }).strict()
export type SourceReference = z.infer<typeof sourceReferenceSchema>
const token = { operationId: z.string().uuid(), version: z.number().int().nonnegative() }
export const commandSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("context"), ...token, selected: z.array(sourceReferenceSchema) }).strict(),
  z.object({ kind: z.literal("cancel_context"), ...token }).strict(),
  z.object({ kind: z.literal("save"), ...token, document: documentSchema }).strict(),
  z.object({ kind: z.literal("generate"), ...token, segmentCount: z.number().int().min(0).max(1000) }).strict(),
  z.object({ kind: z.literal("finalize"), ...token, reviewed: z.literal(true) }).strict(),
  z.object({ kind: z.literal("amend"), ...token }).strict(),
  z.object({ kind: z.literal("capture"), ...token, consent: z.literal(true), captureId: z.string().uuid() }).strict(),
  z.object({ kind: z.literal("retry"), ...token }).strict(),
  z.object({ kind: z.literal("recover"), ...token }).strict(),
])
export const segmentSchema = z.object({ captureId: z.string().uuid(), index: z.number().int().min(0).max(999), samples: z.number().int().min(1).max(240000), sha256: z.string().regex(/^[a-f0-9]{64}$/) }).strict()
export type Command = z.infer<typeof commandSchema>
export type Source = { doctor?: { name: string; license_number: string | null }; id: string; date: string; revision: number; document: ConsultationDocument }
export type Snapshot = { generation: number; document: ConsultationDocument; sources: Source[]; confirmedAt: string; aiState: string; patient: { full_name: string; dni: string | null; birth_date: string | null }; doctor: { name: string; license_number: string | null }; revision: number }
export type VoiceState = {
  consultation_id: string; version: number; document: ConsultationDocument;
  sources: Source[]; available_sources: Source[]; selected_sources: SourceReference[]; ai_state: "idle" | "queued" | "processing" | "completed" | "failed";
  ai_output: ConsultationDocument | null; capture_id: string | null; capture_expires_at: string | null;
  generation: number; final: Snapshot | null; error_code: string | null;
  capture_sealed: boolean;
  segments: { index: number; samples: number; state: string }[];
  revisions: Snapshot[];
}
export function documentSections(d: ConsultationDocument): [string, string][] {
  const triage = d.triage.level ? `${d.triage.level} · ${TRIAGE[d.triage.level].color} · ${TRIAGE[d.triage.level].label}` : "Información insuficiente"
  return [
    ["Motivo de consulta", d.reason], ["Resumen clínico", d.summary], ["Hallazgos", d.findings],
    ["Diagnósticos", d.diagnoses.map(x => `${x.name} (${x.status === "provisional" ? "presuntivo" : x.status})${x.basis ? ` — ${x.basis}` : ""}`).join("\n")],
    ["Recomendaciones sugeridas", d.recommendations], ["Tratamiento indicado por el médico", d.doctorTreatment],
    ["Opciones farmacológicas sin posología", d.medicationOptions.map(x => `${x.name}: ${x.rationale}\n${x.references.map(r => `${r.title}: ${r.url}`).join("\n")}`).join("\n\n")],
    ["Pautas de alarma", d.alarms], ["Seguimiento", d.followUp],
    ["Prioridad orientativa", `${triage}\n${d.triage.rationale}${d.triage.missing.length ? `\nDatos faltantes: ${d.triage.missing.join("; ")}` : ""}`],
    ["Limitaciones", d.limitations.join("\n")],
  ]
}
export function fingerprint(value: unknown): string {
  return JSON.stringify(value, (_key, v) => v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b))) : v)
}

export function sameSources(a: SourceReference[], b: SourceReference[]): boolean {
  const keys = (items: SourceReference[]) => items.map(s => `${s.id}:${s.revision}`).sort()
  return JSON.stringify(keys(a)) === JSON.stringify(keys(b))
}
