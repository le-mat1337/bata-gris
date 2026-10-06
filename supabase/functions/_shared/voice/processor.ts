import { documentSchema, type ConsultationDocument } from "./contracts.ts"
import { MODEL, PROMPT_VERSION, TRANSCRIPTION_MODEL, resolveAnalysisProfile, type AnalysisMetadata } from "./prompt.ts"
import { validWav } from "./audio.ts"
import { zodResponseFormat } from "openai/helpers/zod"

const officialDomains = ["nice.org.uk", "who.int", "cdc.gov", "fda.gov", "medlineplus.gov", "argentina.gob.ar", "aemps.gob.es", "nhs.uk"]
export function officialReference(url: string): boolean {
  try { const u = new URL(url); return u.protocol === "https:" && !u.username && !u.password && officialDomains.some(d => u.hostname === d || u.hostname.endsWith(`.${d}`)) } catch { return false }
}
// Defense in depth: suggestions cannot smuggle a generated prescription into these fields.
export function containsPosology(value: string): boolean {
  return /\b\d+(?:[.,]\d+)?\s*(?:mg|mcg|µg|g|ml|ui|comprimidos?|tabletas?|gotas?|cápsulas?)\b|\bcada\s+\d+|\b(?:vía|via)\s+(?:oral|intravenosa|intramuscular|subcutánea|tópica)|\bpor\s+\d+\s+(?:días|dias|semanas)|\b\d+\s+veces\s+(?:al|por)\s+día/i.test(value)
}
type ResponseOutput = { type: string; content?: { type: string; text?: string; annotations?: { type: string; url?: string; title?: string }[] }[] }
export function validatedGeneration(body: { status: string; output: ResponseOutput[] }): ConsultationDocument {
  if (body.status !== "completed") throw Error("incomplete_response")
  const content = body.output.filter(x => x.type === "message").flatMap(x => x.content ?? [])
  if (content.some(x => x.type === "refusal")) throw Error("provider_refusal")
  const d = documentSchema.parse(JSON.parse(content.filter(x => x.type === "output_text").map(x => x.text ?? "").join("")))
  const citations = new Set(content.flatMap(x => x.annotations ?? []).filter(x => x.type === "url_citation" && x.url && officialReference(x.url)).map(x => x.url!))
  // The authoritative URLs come from the provider's search annotations, not generated JSON.
  const originalCount = d.medicationOptions.length
  d.medicationOptions = d.medicationOptions.filter(option => option.references.length > 0 && option.references.every(r => citations.has(r.url)) && !containsPosology(`${option.name} ${option.rationale}`))
  if (originalCount !== d.medicationOptions.length) d.limitations.push("Se omitieron opciones farmacológicas sin referencias comprobables o con posología generada.")
  d.diagnoses = d.diagnoses.map(x => ({ ...x, status: "provisional" }))
  return documentSchema.parse(d)
}
async function provider(path: string, key: string, body: FormData | object, timeout: number) {
  const form = body instanceof FormData
  const response = await fetch(`https://api.openai.com/v1/${path}`, { method: "POST", headers: { Authorization: `Bearer ${key}`, ...(form ? {} : { "Content-Type": "application/json" }) }, body: form ? body : JSON.stringify(body), signal: AbortSignal.timeout(timeout) })
  if (!response.ok) throw Error(`provider_${response.status}`)
  return response.json()
}
export async function transcribe(buffer: ArrayBuffer, samples: number, hash: string, key: string): Promise<string> {
  if (!validWav(buffer, samples)) throw Error("invalid_audio")
  const digest = [...new Uint8Array(await crypto.subtle.digest("SHA-256", buffer))].map(x => x.toString(16).padStart(2, "0")).join("")
  if (digest !== hash) throw Error("audio_hash_mismatch")
  // Silent segments must not become hallucinated clinical text.
  const view = new DataView(buffer); let energy = 0
  for (let i = 44; i < buffer.byteLength; i += 2) energy += (view.getInt16(i, true) / 32768) ** 2
  if (Math.sqrt(energy / samples) < 0.0001) return ""
  const form = new FormData()
  form.set("file", new Blob([buffer], { type: "audio/wav" }), "segment.wav")
  form.set("model", TRANSCRIPTION_MODEL); form.set("language", "es")
  form.set("prompt", "Consulta médica en español rioplatense. Transcribí solo lo audible, sin completar frases cortadas ni inventar contenido en silencios. Conservá negaciones, números y unidades.")
  const response = await provider("audio/transcriptions", key, form, 80000)
  if (typeof response.text !== "string" || response.text.length > 12000) throw Error("invalid_transcript")
  return response.text
}
export async function generate(input: unknown, key: string, metadata: AnalysisMetadata = { model: MODEL, prompt_version: PROMPT_VERSION }): Promise<ConsultationDocument> {
  const profile = resolveAnalysisProfile(metadata)
  if (input && typeof input === "object" && "missingAudio" in input && input.missingAudio) throw Error("missing_audio")
  const response = await provider("responses", key, {
    model: profile.model, store: false, instructions: profile.instructions, input: JSON.stringify(input),
    reasoning: { effort: profile.effort }, max_output_tokens: 10000,
    tools: [{ type: "web_search", filters: { allowed_domains: officialDomains } }],
    text: { format: { type: "json_schema", name: "consultation", strict: true, schema: zodResponseFormat(documentSchema, "consultation").json_schema.schema } },
  }, 110000)
  return validatedGeneration(response)
}
