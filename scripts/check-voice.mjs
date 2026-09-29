import assert from "node:assert/strict"
import fs from "node:fs"
import vm from "node:vm"
import { load } from "./lib/load-ts.mjs"
const { emptyDocument, documentSchema, commandSchema, TRIAGE, documentSections } = load("lib/voice/contracts.ts")
const { wav, validWav, SAMPLE_RATE } = load("lib/voice/audio.ts")
const { validatedGeneration, containsPosology } = load("lib/voice/processor.ts")
const { quickIdentitySchema, quickPatient } = load("lib/voice/identity.ts")
const identity = { firstName: "Paciente", lastName: "Ficticio", noLastName: false, dni: "30123456", documentType: "dni", documentCountry: "AR", birthDate: "2000-01-01" }
for (const gender of ["female", "male", "non_binary", "other", "unknown"]) {
  assert.equal(quickPatient(quickIdentitySchema.parse({ ...identity, gender })).gender, gender)
}
assert.equal(quickPatient(quickIdentitySchema.parse(identity)).gender, "unknown")
for (const gender of ["", "invalid", null, 1]) assert(!quickIdentitySchema.safeParse({ ...identity, gender }).success)
const empty = emptyDocument()
assert.equal(empty.triage.level, null)
for (let level = 1; level <= 5; level++) assert(documentSchema.safeParse({ ...empty, triage: { ...empty.triage, level } }).success)
assert(!documentSchema.safeParse({ ...empty, triage: { ...empty.triage, level: 6 } }).success)
assert.deepEqual(Object.values(TRIAGE).map(x => x.color), ["Rojo", "Naranja", "Amarillo", "Verde", "Azul"])
assert(!commandSchema.safeParse({ kind: "finalize", version: 0, operationId: crypto.randomUUID(), reviewed: false }).success)
assert(commandSchema.safeParse({ kind: "cancel_context", version: 0, operationId: crypto.randomUUID() }).success)
assert(!commandSchema.safeParse({ kind: "cancel_context", version: 0, operationId: crypto.randomUUID(), selected: [] }).success, "cancel cannot accept caller-supplied historical references")
assert(containsPosology("500 mg cada 8 horas")); assert(containsPosology("por 5 días")); assert(!containsPosology("Opción a considerar tras evaluar alergias"))
const ref = { url: "https://www.nice.org.uk/guidance/test", title: "Referencia ficticia de prueba" }
const generated = { ...empty, diagnoses: [{ name: "Hipótesis", status: "confirmado", basis: "Prueba" }], medicationOptions: [{ name: "Fármaco ficticio", rationale: "Prueba", references: [ref] }] }
function response(doc, annotations = []) { return { status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(doc), annotations }] }] } }
assert.equal(validatedGeneration(response(generated)).medicationOptions.length, 0, "generated URLs are not evidence")
const validated = validatedGeneration(response(generated, [{ type: "url_citation", ...ref }]))
assert.equal(validated.medicationOptions.length, 1)
assert.equal(validated.diagnoses[0].status, "provisional", "AI cannot confirm diagnoses")
generated.medicationOptions[0].name = "Fármaco 500 mg"
assert.equal(validatedGeneration(response(generated, [{ type: "url_citation", ...ref }])).medicationOptions.length, 0)
assert.throws(() => validatedGeneration({ status: "incomplete", output: [] }))
assert.throws(() => validatedGeneration({ status: "completed", output: [{ type: "message", content: [{ type: "refusal" }] }] }))
assert(documentSections(empty).find(([label]) => label === "Prioridad orientativa")[1].includes("Información insuficiente"))

if (process.argv.includes("--contracts-only")) {
  console.log("Voice contracts: five priorities, explicit confirmation, citations, posology filter and refusals OK")
  process.exit(0)
}
// Drive the actual worklet for 60 minutes of synthetic audio, without a wall-clock wait.
let Processor, samples = 0, chunks = 0
const messages = []
class Base { constructor() { this.port = { onmessage: null, postMessage: value => { if (value.samples) { samples += value.samples.length; chunks++; assert(validWav(wav(value.samples), value.samples.length)); assert(wav(value.samples).byteLength <= 480044) } else messages.push(value) } } } }
vm.runInNewContext(fs.readFileSync("public/voice-capture.js", "utf8"), { AudioWorkletProcessor: Base, sampleRate: SAMPLE_RATE, Int16Array, Math, registerProcessor: (_name, p) => { Processor = p } })
const worklet = new Processor(), input = [new Float32Array(128).fill(0.05)]
for (let i = 0; i < SAMPLE_RATE * 3600 / 128; i++) worklet.process([input])
worklet.port.onmessage({ data: "stop" })
assert.equal(samples, SAMPLE_RATE * 3600); assert.equal(chunks, 240); assert(messages.some(x => x.stopped))
const before = samples
for (let i = 0; i < 100; i++) worklet.process([input])
assert.equal(samples, before, "stopped microphone does not capture")
worklet.port.onmessage({ data: "resume" }); worklet.process([input]); worklet.port.onmessage({ data: "pause" })
assert.equal(samples, before + 128, "pause flushes the final partial segment")
const damaged = wav(new Int16Array(16000)); new DataView(damaged).setUint32(24, 48000, true)
assert(!validWav(damaged, 16000), "reject incorrect sample rate")
console.log("Voice unit checks: contracts, five priorities, citations, no generated doses, refusals and 60-minute worklet capture OK")
