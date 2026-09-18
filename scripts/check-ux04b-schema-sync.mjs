// Comprueba que el contrato SQL cerrado conserva el Zod clínico, sin migrar nada.
import fs from "node:fs"
import ts from "typescript"
import vm from "node:vm"
import assert from "node:assert/strict"
import { createRequire } from "node:module"
const require = createRequire(import.meta.url), exports = {}
vm.runInNewContext(ts.transpileModule(fs.readFileSync("lib/schemas/clinical-analysis.ts","utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports,require})
function convert(z) {
  const d=z._def
  switch(d.typeName) {
    case "ZodObject": return {type:"object",props:Object.fromEntries(Object.entries(d.shape()).map(([k,v])=>[k,convert(v)]))}
    case "ZodString": return {type:"string",min:d.checks.find(c=>c.kind==="min")?.value||0}
    case "ZodEnum": return {enum:d.values}
    case "ZodLiteral": return {enum:[d.value]}
    case "ZodUnion": return {any:d.options.map(convert)}
    case "ZodDiscriminatedUnion": return {any:[...d.options.values()].map(convert)}
    case "ZodArray": return {type:"array",min:d.minLength?.value||0,item:convert(d.type)}
    case "ZodOptional": return {...convert(d.innerType),optional:true}
    case "ZodNullable": return {any:[convert(d.innerType),{type:"null"}]}
    default: throw Error("Schema no soportado; requiere revisión explícita")
  }
}
const sql=fs.readFileSync("supabase/migrations/202609180001_ux04b_partial_review.sql","utf8")
const stored=JSON.parse(sql.match(/select public\.ux04b_matches_contract\(v, '([^']+)'::jsonb\)/)[1])
assert.equal(JSON.stringify(stored),JSON.stringify(convert(exports.clinicalAnalysisSchema)))
console.log("Contrato SQL sincronizado con clinicalAnalysisSchema; sin cambios clínicos")
