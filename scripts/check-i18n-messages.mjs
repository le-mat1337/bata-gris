// Controla los mensajes de messages/{es-AR,en-US} (ADR-042):
// - mismas claves en los dos idiomas, sin valores vacíos;
// - ICU válido, mismos argumentos y tipos (salvo `variant`, que solo existe en español: vos/tú);
// - todo plural y select tiene `other`;
// - el inglés no repite el español (salvo la lista permitida) ni deja restos en español;
// - reglas de la landing: «plataforma»/«platform», nunca «app».
// Uso: node scripts/check-i18n-messages.mjs [--report]
import fs from "node:fs"
import path from "node:path"
import { parse, TYPE } from "@formatjs/icu-messageformat-parser"

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..")
const DIR = path.join(ROOT, "messages")
const SOURCE = "es-AR"
const TARGET = "en-US"
// Listas permitidas por espacio de nombres (messages/allowlist/<ns>.json), para que los tramos no choquen.
const allow = { identical: [], spanishInEnglish: [] }
for (const file of fs.readdirSync(path.join(DIR, "allowlist")).filter((f) => f.endsWith(".json"))) {
  const list = JSON.parse(fs.readFileSync(path.join(DIR, "allowlist", file), "utf8"))
  allow.identical.push(...(list.identical || []))
  allow.spanishInEnglish.push(...(list.spanishInEnglish || []))
}
const failures = []
const fail = (message) => failures.push(message)

function flatten(value, prefix, out) {
  if (typeof value === "string") out.set(prefix, value)
  else if (value && typeof value === "object" && !Array.isArray(value))
    for (const [k, v] of Object.entries(value)) {
      if (k.includes(".")) fail(`${prefix}.${k}: una clave no puede tener punto (next-intl lo usa para anidar)`)
      flatten(v, prefix ? `${prefix}.${k}` : k, out)
    }
  else fail(`${prefix}: valor ${Array.isArray(value) ? "lista" : typeof value} (solo textos u objetos)`)
  return out
}
function load(locale) {
  const out = new Map()
  for (const file of fs.readdirSync(path.join(DIR, locale)).filter((f) => f.endsWith(".json")).sort()) {
    const ns = file.replace(/\.json$/, "")
    flatten(JSON.parse(fs.readFileSync(path.join(DIR, locale, file), "utf8")), ns, out)
  }
  return out
}

// Argumentos de un mensaje: nombre → tipo; y si todos los plural/select traen `other`.
function argsOf(key, text) {
  let ast
  try {
    ast = parse(text, { ignoreTag: false, requiresOtherClause: true })
  } catch (e) {
    fail(`${key}: ICU inválido (${e.message})`)
    return null
  }
  const args = new Map()
  const walk = (nodes) => {
    for (const n of nodes) {
      if (n.type === TYPE.argument) args.set(n.value, "argument")
      else if (n.type === TYPE.number) args.set(n.value, "number")
      else if (n.type === TYPE.date || n.type === TYPE.time) args.set(n.value, "date")
      else if (n.type === TYPE.select || n.type === TYPE.plural) {
        args.set(n.value, n.type === TYPE.select ? "select" : "plural")
        for (const option of Object.values(n.options)) walk(option.value)
      } else if (n.type === TYPE.tag) {
        args.set(`<${n.value}>`, "tag")
        walk(n.children)
      }
    }
  }
  walk(ast)
  return args
}

// Restos en español dentro de un texto en inglés: tildes, signos de apertura, voseo y palabras frecuentes.
const BRAND = /\b(?:La Bata Gris|Bata Gris|BataGris)\b/g
const SPANISH_CHARS = /[áéíóúñÁÉÍÓÚÑ¿¡]/
const SPANISH_WORDS =
  /\b(?:el|los|las|del|que|para|con|una|unos|por|pero|porque|cuando|también|está|están|sos|vos|tenés|podés|querés|hacé|revisá|confirmá|guardá|ingresá|elegí|después|antes|ahora|hoy|mañana|ayer|todavía|ningún|ninguna|nuestro|nuestra|ustedes|persona|paciente|médico|consulta|cuidado|turno|gasto)\b/i
function leftovers(text) {
  const bare = text.replace(BRAND, "").replace(/\{[^{}]*\}/g, " ")
  return SPANISH_CHARS.test(bare) || SPANISH_WORDS.test(bare)
}

const es = load(SOURCE)
const en = load(TARGET)
for (const key of es.keys()) if (!en.has(key)) fail(`${key}: falta en ${TARGET}`)
for (const key of en.keys()) if (!es.has(key)) fail(`${key}: sobra en ${TARGET} (no existe en ${SOURCE})`)

for (const [key, source] of es) {
  if (!source.trim()) fail(`${key}: vacío en ${SOURCE}`)
  const target = en.get(key)
  if (target === undefined) continue
  if (!target.trim()) fail(`${key}: vacío en ${TARGET}`)
  const a = argsOf(`${SOURCE} ${key}`, source)
  const b = argsOf(`${TARGET} ${key}`, target)
  if (a && b) {
    a.delete("variant")
    if (b.has("variant")) fail(`${key}: \`variant\` (vos/tú) solo existe en español`)
    for (const [name, type] of a)
      if (b.get(name) !== type) fail(`${key}: argumento ${name} (${type}) distinto o ausente en ${TARGET}`)
    for (const [name] of b) if (!a.has(name)) fail(`${key}: argumento ${name} solo en ${TARGET}`)
  }
  if (target === source && /\p{L}{2,}/u.test(source) && !allow.identical.includes(key))
    fail(`${key}: igual al español («${source.slice(0, 60)}»); traducir o sumar a messages/allowlist.json`)
  if (leftovers(target) && !allow.spanishInEnglish.includes(key))
    fail(`${key}: parece español en ${TARGET} («${target.slice(0, 80)}»)`)
  if (key.startsWith("web.") && /\bapps?\b/i.test(target)) fail(`${key}: la landing dice «platform», nunca «app»`)
}

// Mismo texto en español traducido distinto según la clave. Algunos casos dependen del contexto (etiqueta corta
// frente a título, «Mañana» como «Morning» o «Tomorrow»); el resto conviene unificarlos. Se informa, no falla.
const variants = new Map()
for (const [key, source] of es) {
  if (!en.has(key)) continue
  if (!variants.has(source)) variants.set(source, new Map())
  const byEnglish = variants.get(source)
  byEnglish.set(en.get(key), [...(byEnglish.get(en.get(key)) || []), key])
}
const inconsistent = [...variants].filter(([, byEnglish]) => byEnglish.size > 1)
if (process.argv.includes("--consistency"))
  for (const [source, byEnglish] of inconsistent) {
    console.log(`ES «${source}»`)
    for (const [english, keys] of byEnglish) console.log(`   EN «${english}» ← ${keys.join(", ")}`)
  }

if (process.argv.includes("--report")) {
  const byNs = {}
  for (const key of es.keys()) byNs[key.split(".")[0]] = (byNs[key.split(".")[0]] || 0) + 1
  console.log(JSON.stringify({ messages: es.size, byNamespace: byNs }, null, 2))
}
if (failures.length) {
  console.error(failures.map((f) => `✗ ${f}`).join("\n"))
  console.error(`\n${failures.length} problema(s) en ${es.size} mensajes.`)
  process.exit(1)
}
console.log(`✓ i18n: ${es.size} mensajes con par en inglés, ICU y argumentos coherentes.`)
console.log(`  (${inconsistent.length} textos en español con más de una traducción según el contexto; --consistency los lista)`)
