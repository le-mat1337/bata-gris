// Busca texto visible escrito directo en el código (ADR-042): texto JSX, atributos visibles y literales que
// parecen frases. Compara contra una línea base por archivo que solo puede bajar; al final debe quedar en 0.
// Uso:
//   node scripts/check-i18n-hardcoded.mjs                 compara contra la línea base
//   node scripts/check-i18n-hardcoded.mjs --list <ruta>   lista lo encontrado bajo <ruta> (archivo o carpeta)
//   node scripts/check-i18n-hardcoded.mjs --update        reescribe la línea base (solo si bajó)
//   node scripts/check-i18n-hardcoded.mjs --strict        falla con cualquier hallazgo
// Excepciones: comentario `i18n-ignore` en la línea o la anterior; `i18n-ignore-file: motivo` en el archivo.
import fs from "node:fs"
import path from "node:path"
import ts from "typescript"

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..")
const BASELINE = path.join(ROOT, "scripts", "i18n-hardcoded-baseline.json")
const DIRS = ["app", "components", "hooks", "lib"]
// Contenido por idioma (un archivo por idioma) y la propia infraestructura de i18n.
const SKIP = [/^lib\/i18n\//, /\.(es|en)\.tsx?$/, /\.d\.ts$/]

const VISIBLE_ATTRS = new Set([
  "aria-label", "aria-description", "aria-roledescription", "aria-valuetext", "title", "placeholder", "alt",
  "label", "description", "hint", "caption", "heading", "subtitle", "message", "tooltip", "legend",
  "confirmLabel", "cancelLabel", "emptyLabel", "actionLabel", "helper", "help", "detail", "text", "note",
])
const TECH_ATTRS = new Set([
  "className", "class", "style", "id", "key", "href", "src", "type", "name", "role", "rel", "target", "method",
  "action", "autoComplete", "inputMode", "pattern", "htmlFor", "form", "variant", "size", "tone", "color", "as",
  "mode", "align", "side", "lang", "dir", "accept", "capture", "enterKeyHint", "sizes", "media", "crossOrigin",
  "referrerPolicy", "loading", "decoding", "fetchPriority", "encType", "formAction", "value", "defaultValue",
  "screen", "area", "namespace", "icon", "kind", "state", "status", "layout", "position", "orientation",
])
const BRAND_ONLY = /^(?:La Bata Gris|Bata Gris|BataGris|batagris|labatagris\.com|info@labatagris\.com)$/
const KEY = /^[a-z][A-Za-z0-9]*(\.[A-Za-z0-9_]+)+$/
const SPANISH_CHARS = /[áéíóúñÁÉÍÓÚÑ¿¡]/
const SPANISH_WORDS =
  /\b(?:de|la|el|los|las|del|que|para|con|una|por|sin|tu|tus|no|se|en|al|es|lo|su|sus|más|ya|hay|si|o|y)\b/i
const TRANSLATE_CALLS = new Set(["t", "useTranslations", "getTranslations", "translator", "fullTranslator", "translateMessage", "apiError", "has", "rich", "markup", "raw"])

// Listas de clases de Tailwind y valores de cabeceras («private, no-store»): sin mayúsculas ni tildes y con la
// mitad o más de las piezas con guion, dos puntos o corchetes.
function technical(s) {
  if (/[A-ZÁÉÍÓÚÑ¿¡]/.test(s) || /[.!?]$/.test(s)) return false
  const tokens = s.split(/\s+/).filter(Boolean)
  return tokens.filter((t) => /[-:[\]/]/.test(t)).length * 2 >= tokens.length
}
function looksHuman(text) {
  const s = text.trim()
  if (!s || !/\p{L}/u.test(s) || BRAND_ONLY.test(s) || KEY.test(s) || technical(s)) return false
  if (/^(?:https?:|mailto:|tel:|\/|#|\.|@\/)/.test(s)) return false
  if (SPANISH_CHARS.test(s)) return true
  const words = s.split(/\s+/).filter((w) => /\p{L}{2,}/u.test(w))
  if (words.length >= 2 && SPANISH_WORDS.test(s)) return true
  // Frase en inglés heredada (componentes de shadcn): mayúscula inicial y al menos dos palabras.
  return words.length >= 2 && /^[A-Z][a-z]+(?: [A-Za-z]+)+[.!?]?$/.test(s)
}

function walkFiles(dir, out = []) {
  for (const entry of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const rel = path.join(dir, entry.name)
    if (entry.isDirectory()) walkFiles(rel, out)
    else if (/\.(ts|tsx)$/.test(entry.name) && !SKIP.some((re) => re.test(rel))) out.push(rel)
  }
  return out
}

function scan(rel) {
  const text = fs.readFileSync(path.join(ROOT, rel), "utf8")
  if (/i18n-ignore-file:/.test(text.slice(0, 2000))) return []
  const lines = text.split("\n")
  const source = ts.createSourceFile(rel, text, ts.ScriptTarget.Latest, true, rel.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const found = []
  const ignored = (node) => {
    const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line
    return /i18n-ignore/.test(lines[line] || "") || /i18n-ignore/.test(lines[line - 1] || "")
  }
  const report = (node, value) => {
    if (ignored(node)) return
    const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1
    found.push({ line, text: value.trim().replace(/\s+/g, " ").slice(0, 90) })
  }
  const inTechnicalContext = (node) => {
    const p = node.parent
    if (!p) return false
    if (ts.isImportDeclaration(p) || ts.isExportDeclaration(p) || ts.isExternalModuleReference(p)) return true
    if (ts.isLiteralTypeNode(p)) return true
    if ((ts.isPropertyAssignment(p) || ts.isPropertyDeclaration(p) || ts.isMethodDeclaration(p)) && p.name === node) return true
    if (ts.isElementAccessExpression(p) && p.argumentExpression === node) return true
    if (ts.isCaseClause(p)) return true
    if (ts.isBinaryExpression(p) && [ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken].includes(p.operatorToken.kind)) return true
    if (ts.isCallExpression(p)) {
      const callee = p.expression
      const name = ts.isIdentifier(callee) ? callee.text : ts.isPropertyAccessExpression(callee) ? callee.name.text : ""
      if (TRANSLATE_CALLS.has(name)) return true
      if (ts.isPropertyAccessExpression(callee) && ts.isIdentifier(callee.expression) && callee.expression.text === "console") return true
      if (["cn", "cva", "clsx", "twMerge", "require", "fetch", "querySelector", "querySelectorAll", "getElementById", "matchMedia", "addEventListener", "removeEventListener", "startsWith", "endsWith", "includes", "replace", "split", "test", "match", "get", "set", "delete", "getAll", "append"].includes(name)) return true
    }
    if (ts.isNewExpression(p) && ts.isIdentifier(p.expression) && ["RegExp", "URL"].includes(p.expression.text)) return true
    return false
  }
  const visit = (node) => {
    if (ts.isJsxText(node)) {
      const value = node.getText(source)
      if (looksHumanJsx(value)) report(node, value)
    } else if (ts.isJsxAttribute(node) && node.initializer) {
      const name = node.name.getText(source)
      const init = ts.isJsxExpression(node.initializer) ? node.initializer.expression : node.initializer
      if (init && (ts.isStringLiteral(init) || ts.isNoSubstitutionTemplateLiteral(init))) {
        if (!TECH_ATTRS.has(name) && !name.startsWith("data-") && !(name.startsWith("aria-") && !VISIBLE_ATTRS.has(name)) && (VISIBLE_ATTRS.has(name) ? /\p{L}{2,}/u.test(init.text) && !KEY.test(init.text) && !BRAND_ONLY.test(init.text.trim()) : looksHuman(init.text)))
          report(init, init.text)
        return
      }
    } else if ((ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) && !ts.isJsxAttribute(node.parent)) {
      if (!inTechnicalContext(node) && looksHuman(node.text)) report(node, node.text)
    } else if (ts.isTemplateExpression(node)) {
      const parts = [node.head.text, ...node.templateSpans.map((s) => s.literal.text)].join(" {} ")
      if (!inTechnicalContext(node) && looksHuman(parts)) report(node, parts)
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return found
}
function looksHumanJsx(raw) {
  const s = raw.replace(/\s+/g, " ").trim()
  return Boolean(s) && /\p{L}{2,}/u.test(s) && !BRAND_ONLY.test(s)
}

const args = process.argv.slice(2)
const files = DIRS.flatMap((d) => walkFiles(d)).sort()
const results = Object.fromEntries(files.map((f) => [f, scan(f)]).filter(([, r]) => r.length))
const counts = Object.fromEntries(Object.entries(results).map(([f, r]) => [f, r.length]))
const total = Object.values(counts).reduce((a, b) => a + b, 0)

if (args[0] === "--list") {
  const prefix = (args[1] || "").replace(/^\.\//, "")
  for (const [file, rows] of Object.entries(results).filter(([f]) => f.startsWith(prefix)))
    for (const r of rows) console.log(`${file}:${r.line}  ${r.text}`)
  const sub = Object.entries(counts).filter(([f]) => f.startsWith(prefix)).reduce((a, [, n]) => a + n, 0)
  console.log(`\n${sub} hallazgo(s) bajo «${prefix || "."}».`)
  process.exit(0)
}
const baseline = fs.existsSync(BASELINE) ? JSON.parse(fs.readFileSync(BASELINE, "utf8")) : {}
if (args.includes("--update")) {
  const grew = Object.entries(counts).filter(([f, n]) => n > (baseline[f] ?? (Object.keys(baseline).length ? 0 : Infinity)))
  if (grew.length && !args.includes("--force")) {
    console.error(`La línea base no puede subir:\n${grew.map(([f, n]) => `  ${f}: ${baseline[f] ?? 0} → ${n}`).join("\n")}`)
    process.exit(1)
  }
  fs.writeFileSync(BASELINE, JSON.stringify(counts, null, 2) + "\n")
  console.log(`Línea base: ${total} hallazgo(s) en ${Object.keys(counts).length} archivo(s).`)
  process.exit(0)
}
const problems = args.includes("--strict")
  ? Object.entries(counts).map(([f, n]) => `${f}: ${n}`)
  : Object.entries(counts).filter(([f, n]) => n > (baseline[f] ?? 0)).map(([f, n]) => `${f}: ${baseline[f] ?? 0} → ${n}`)
if (problems.length) {
  console.error(`✗ Texto escrito en el código (usar messages/*):\n  ${problems.join("\n  ")}`)
  process.exit(1)
}
console.log(`✓ i18n: ${total} hallazgo(s) pendientes en ${Object.keys(counts).length} archivo(s), ninguno nuevo.`)
