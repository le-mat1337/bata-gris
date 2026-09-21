// Contrato del transporte de análisis. OpenAI simulado; sin red ni casos clínicos reales.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import Module, { createRequire } from 'node:module'
import ts from 'typescript'
import { generateObject } from 'ai'
import { createOpenAI } from '@ai-sdk/openai'
import { fixture } from './fixtures/ux04b.mjs'
const dependency = createRequire(import.meta.url)
function load(path, mocks = {}) {
  const mod = new Module(path)
  mod.paths = Module._nodeModulePaths(process.cwd())
  mod.require = id => id in mocks ? mocks[id] : dependency(id)
  mod._compile(ts.transpileModule(fs.readFileSync(path, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, path)
  return mod.exports
}
const clinical = load('lib/schemas/clinical-analysis.ts')
const provider = load('lib/schemas/clinical-analysis-provider.ts', { './clinical-analysis': clinical })
const wire = structuredClone({ structuredData: fixture.structuredData, analysis: fixture.analysis })
wire.structuredData.signosVitales = { estado: 'informado', valor: {
  temperatura: '37,8 °C referida ayer', frecuenciaCardiaca: null, presionArterial: null, saturacionOxigeno: null,
} }
wire.analysis.diagnosticosDiferenciales[0].cie10 = null
let sent
const model = createOpenAI({ apiKey: 'fixture-no-network', fetch: async (_url, options) => {
  sent = JSON.parse(options.body)
  return new Response(JSON.stringify({
    id: 'fixture', object: 'chat.completion', created: 0, model: 'gpt-5.4-mini',
    choices: [{ index: 0, message: { role: 'assistant', content: JSON.stringify(wire) }, finish_reason: 'stop' }],
    usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
  }), { headers: { 'Content-Type': 'application/json' } })
} })('gpt-5.4-mini', { structuredOutputs: true })
const generated = await generateObject({ model, schema: provider.clinicalAnalysisProviderSchema, prompt: 'Fixture' })
assert.equal(sent.response_format.type, 'json_schema')
assert.equal(sent.response_format.json_schema.strict, true)
function checkRequired(node) {
  if (!node || typeof node !== 'object') return
  if (node.type === 'object') {
    assert.equal(node.additionalProperties, false)
    assert.deepEqual([...(node.required ?? [])].sort(), Object.keys(node.properties).sort())
  }
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) value.forEach(checkRequired)
    else checkRequired(value)
  }
}
checkRequired(sent.response_format.json_schema.schema)
const normalized = provider.normalizeClinicalAnalysisGeneration(generated.object)
assert.deepEqual(normalized.structuredData.signosVitales.valor, { temperatura: '37,8 °C referida ayer' })
assert.equal('cie10' in normalized.analysis.diagnosticosDiferenciales[0], false)
assert.deepEqual(normalized.structuredData.alergias, { estado: 'no_informado' })
assert(clinical.clinicalAnalysisGenerationSchema.safeParse(normalized).success)
for (const invalid of [false, 'true', null]) {
  const bad = structuredClone(wire)
  bad.analysis.triage.esOrientativo = invalid
  assert.equal(provider.clinicalAnalysisProviderSchema.safeParse(bad).success, false)
}
const extra = structuredClone(wire)
extra.analysis.prescripcion = 'Campo no permitido'
assert.equal(provider.clinicalAnalysisProviderSchema.safeParse(extra).success, false)
console.log('OK: Structured Outputs estricto, propiedades requeridas, null sin inventar datos y contrato clínico preservado')

// Un fallo explícito anterior a persistir habilita otro intento manual;
// un 502 genérico o una desconexión nunca reenvían una generación incierta.
const previousFetch = globalThis.fetch
try {
  for (const scenario of ['generation-failed', 'generic-502', 'network-lost']) {
    let posts = 0
    globalThis.fetch = async () => {
      posts++
      if (scenario === 'network-lost') throw new TypeError('Fixture desconectado')
      return new Response(JSON.stringify({ error: 'Fixture', ...(scenario === 'generation-failed'
        ? { code: 'ANALYSIS_GENERATION_FAILED' } : {}) }), { status: 502 })
    }
    const { useConsultationTransition } = load('hooks/use-consultation-transition.ts', {
      react: { useRef: value => ({ current: value }), useState: value => [value, () => {}] },
      '@/lib/consultations/reconcile': { readConsultation: async () => ({ status: 'summarized' }) },
    })
    // Harness aislado con useRef/useState simulados; no ejecuta un render de React.
    // eslint-disable-next-line react-hooks/rules-of-hooks
    const transition = useConsultationTransition({
      id: 'fixture', from: 'summarized', completed: ['ai_generated', 'validated'],
      onCompleted: () => assert.fail('No debe anunciar éxito'), generation: true,
    })
    await transition.run('/api/clinical-analysis', 'POST', { consultationId: 'fixture' })
    await transition.run('/api/clinical-analysis', 'POST', { consultationId: 'fixture' })
    assert.equal(posts, scenario === 'generation-failed' ? 2 : 1)
  }
} finally { globalThis.fetch = previousFetch }
console.log('OK: reintento manual solo para fallo explícito; 502 genérico y desconexión conservan incertidumbre')
