import { documentSchema, type ConsultationDocument } from "./contracts.ts"
import { MODEL, PROMPT_VERSION, TRANSCRIPTION_MODEL, TRANSCRIPTION_PROMPT_VERSION, resolveAnalysisProfile, resolveTranscriptionProfile, type AnalysisMetadata } from "./prompt.ts"
import { voiceDocumentText, type VoiceLanguage } from "./i18n.ts"
import { validWav } from "./audio.ts"
import { zodResponseFormat } from "openai/helpers/zod"

const officialDomains = ["nice.org.uk", "who.int", "cdc.gov", "fda.gov", "medlineplus.gov", "argentina.gob.ar", "aemps.gob.es", "nhs.uk"]
export function officialReference(url: string): boolean {
  try { const u = new URL(url); return u.protocol === "https:" && !u.username && !u.password && officialDomains.some(d => u.hostname === d || u.hostname.endsWith(`.${d}`)) } catch { return false }
}
// Defense in depth: suggestions cannot smuggle a generated prescription into these fields. Spanish and English
// patterns apply to every consultation, whatever its language (ADR-042). Deliberately conservative, like the
// original Spanish filter: a number with a unit (also a lab value such as "1.2 mg/dL") or a "for 3 days" that
// describes symptoms also removes the option, and the document says that options were omitted.
const spanishPosology = /\b\d+(?:[.,]\d+)?\s*(?:mg|mcg|µg|g|ml|ui|comprimidos?|tabletas?|gotas?|cápsulas?)\b|\bcada\s+\d+|\b(?:vía|via)\s+(?:oral|intravenosa|intramuscular|subcutánea|tópica)|\bpor\s+\d+\s+(?:días|dias|semanas)|\b\d+\s+veces\s+(?:al|por)\s+día/i
const range = "\\d+(?:[.,]\\d+)?(?:\\s*(?:-|–|to)\\s*\\d+(?:[.,]\\d+)?)?"
const words = "one|two|three|four|five|six|seven|eight|ten|twelve|fourteen"
const englishPosology = new RegExp([
  // Amounts with a unit or dose form: 500 mg, 10 mL, 40 IU, 2 units, 1-2 tablets, one tablet, half a tablet, 2 puffs.
  `(?:\\b${range}\\s*|\\b(?:${words}|half(?:\\s+an?)?|a\\s+half)\\s+)(?:mg|mcg|µg|ug|g|ml|cc|iu|units?|meq|mmol|tablets?|tabs?|capsules?|caps?|drops?|puffs?|sprays?|patch(?:es)?|ampoules?|ampules?|vials?|sachets?|suppositor(?:y|ies)|lozenges?|teaspoons?|tsp|tablespoons?|tbsp)\\b`,
  // Frequencies: every 8 hours, every other day, q8h, q 4-6 h, q.d., BID, t.i.d., PRN, QHS, 3 times a day, twice daily.
  `\\bevery\\s+(?:\\d+|other\\s+day|(?:two|three|four|six|eight|twelve|twenty[- ]four)\\s+hours?)`,
  `\\bq\\.?\\s?\\d+(?:\\s?(?:-|–|to)\\s?\\d+)?\\s?(?:h|hrs?|hours?)\\b`,
  `\\bq\\.?(?:d|h|hs|od|am|pm|wk)\\b`,
  `\\b(?:bid|tid|qid|prn|qhs|qod)\\b`,
  `\\b(?:b\\.i\\.d|t\\.i\\.d|q\\.i\\.d|p\\.r\\.n|q\\.h\\.s)\\b`,
  `\\b(?:\\d+|${words})\\s+times\\s+(?:a|per|each)\\s+day\\b`,
  `\\b(?:\\d+|${words})\\s+times\\s+daily\\b`,
  `\\b(?:once|twice|thrice)\\s+(?:a\\s+day|daily|per\\s+day|nightly|a\\s+week|weekly)\\b`,
  // Routes: PO, IM, SC, SQ, SL, IV (but not the Roman numeral in "stage IV" or "clase IV"), by mouth, orally.
  `\\b(?:po|im|sc|sq|sl)\\b`,
  `(?<!\\b(?:stage|class|grade|type|phase|level|nerve|factor|nyha|gold|estadio|clase|grado|tipo|fase|nivel|funcional|par)\\s+)\\biv\\b`,
  `\\b(?:by\\s+mouth|per\\s+os|orally|intravenously|intramuscularly|subcutaneously|sublingually|topically|rectally|transdermally)\\b`,
  `\\b(?:oral|intravenous|intramuscular|subcutaneous|sublingual|topical|rectal)\\s+route\\b`,
  // Durations: for 7 days, for 7-10 days, for two weeks, for a week, x 7 days, × 10 days, a 5-day course.
  `\\bfor\\s+(?:${range}|a|${words})\\s+(?:days?|weeks?)\\b`,
  `(?:\\bx|×)\\s*\\d+\\s*(?:days?|weeks?|d)\\b`,
  `\\b${range}[- ]?(?:days?|weeks?)\\s+(?:course|regimen|supply)\\b`,
].join("|"), "i")
export function containsPosology(value: string): boolean {
  return spanishPosology.test(value) || englishPosology.test(value)
}
type ResponseOutput = { type: string; content?: { type: string; text?: string; annotations?: { type: string; url?: string; title?: string }[] }[] }
export function validatedGeneration(body: { status: string; output: ResponseOutput[] }, language: VoiceLanguage = "es"): ConsultationDocument {
  if (body.status !== "completed") throw Error("incomplete_response")
  const content = body.output.filter(x => x.type === "message").flatMap(x => x.content ?? [])
  if (content.some(x => x.type === "refusal")) throw Error("provider_refusal")
  const d = documentSchema.parse(JSON.parse(content.filter(x => x.type === "output_text").map(x => x.text ?? "").join("")))
  const citations = new Set(content.flatMap(x => x.annotations ?? []).filter(x => x.type === "url_citation" && x.url && officialReference(x.url)).map(x => x.url!))
  // The authoritative URLs come from the provider's search annotations, not generated JSON.
  const originalCount = d.medicationOptions.length
  d.medicationOptions = d.medicationOptions.filter(option => option.references.length > 0 && option.references.every(r => citations.has(r.url)) && !containsPosology(`${option.name} ${option.rationale}`))
  if (originalCount !== d.medicationOptions.length) d.limitations.push(voiceDocumentText(language).omittedMedicationOptions)
  d.diagnoses = d.diagnoses.map(x => ({ ...x, status: "provisional" }))
  return documentSchema.parse(d)
}
async function provider(path: string, key: string, body: FormData | object, timeout: number) {
  const form = body instanceof FormData
  const response = await fetch(`https://api.openai.com/v1/${path}`, { method: "POST", headers: { Authorization: `Bearer ${key}`, ...(form ? {} : { "Content-Type": "application/json" }) }, body: form ? body : JSON.stringify(body), signal: AbortSignal.timeout(timeout) })
  if (!response.ok) throw Error(`provider_${response.status}`)
  return response.json()
}
export async function transcribe(buffer: ArrayBuffer, samples: number, hash: string, key: string, metadata: AnalysisMetadata = { model: TRANSCRIPTION_MODEL, prompt_version: TRANSCRIPTION_PROMPT_VERSION }): Promise<string> {
  const profile = resolveTranscriptionProfile(metadata)
  if (!validWav(buffer, samples)) throw Error("invalid_audio")
  const digest = [...new Uint8Array(await crypto.subtle.digest("SHA-256", buffer))].map(x => x.toString(16).padStart(2, "0")).join("")
  if (digest !== hash) throw Error("audio_hash_mismatch")
  // Silent segments must not become hallucinated clinical text.
  const view = new DataView(buffer); let energy = 0
  for (let i = 44; i < buffer.byteLength; i += 2) energy += (view.getInt16(i, true) / 32768) ** 2
  if (Math.sqrt(energy / samples) < 0.0001) return ""
  const form = new FormData()
  form.set("file", new Blob([buffer], { type: "audio/wav" }), "segment.wav")
  form.set("model", profile.model); form.set("language", profile.language)
  form.set("prompt", profile.prompt)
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
  return validatedGeneration(response, profile.language)
}
