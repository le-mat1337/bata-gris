// Comprueba que el contrato SQL cerrado conserva el Zod clínico, sin migrar nada.
import fs from "node:fs"
import ts from "typescript"
import vm from "node:vm"
import assert from "node:assert/strict"
import { createRequire } from "node:module"
const require = createRequire(import.meta.url), exports = {}
vm.runInNewContext(ts.transpileModule(fs.readFileSync("lib/schemas/clinical-analysis.ts","utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports,require})
import { contract as convert } from './lib/load-ts.mjs'
// Inspeccionar la última definición efectiva, incluyendo migraciones aditivas.
const sql = fs.readdirSync("supabase/migrations").filter(name => name.endsWith(".sql")).sort()
  .map(name => fs.readFileSync(`supabase/migrations/${name}`, "utf8")).join("\n")
const definitions = [...sql.matchAll(/create(?: or replace)? function public\.ux04b_analysis_valid\(v jsonb\)[\s\S]*?\$\$;/g)]
assert(definitions.length > 0)
const stored=JSON.parse(definitions.at(-1)[0].match(/select public\.ux04b_matches_contract\(v, '([^']+)'::jsonb\)/)[1])
assert.equal(JSON.stringify(stored),JSON.stringify(convert(exports.clinicalAnalysisSchema)))
console.log("Contrato SQL sincronizado con clinicalAnalysisSchema; sin cambios clínicos")
