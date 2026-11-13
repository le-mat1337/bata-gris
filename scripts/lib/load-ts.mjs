import fs from "node:fs"
import path from "node:path"
import ts from "typescript"
import Module, { createRequire } from "node:module"
const require = createRequire(import.meta.url),
  cache = new Map()
// Modules may be .ts or .tsx (react-pdf documents); try both before giving up.
// A folder import (@/messages) resolves to its index.ts, as the bundler does.
const resolveTs = (base) =>
  fs.existsSync(base + ".ts") || (!fs.existsSync(base + ".tsx") && !fs.existsSync(path.join(base, "index.ts")))
    ? base + ".ts"
    : fs.existsSync(base + ".tsx")
      ? base + ".tsx"
      : path.join(base, "index.ts")
export function load(file) {
  file = path.resolve(file)
  if (cache.has(file)) return cache.get(file)
  const mod = new Module(file)
  mod.paths = Module._nodeModulePaths(process.cwd())
  mod.require = (id) =>
    id.endsWith(".json") && (id.startsWith("@/") || id.startsWith("."))
      ? JSON.parse(fs.readFileSync(id.startsWith("@/") ? path.resolve(id.replace("@/", "")) : path.resolve(path.dirname(file), id), "utf8"))
      : id.startsWith("@/")
      ? load(resolveTs(id.replace("@/", "")))
      : id.startsWith(".")
        ? load(id.endsWith(".ts") ? path.resolve(path.dirname(file), id) : resolveTs(path.resolve(path.dirname(file), id)))
        : require(id)
  mod._compile(
    ts.transpileModule(fs.readFileSync(file, "utf8"), {
      fileName: file,
      compilerOptions: {
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText,
    file,
  )
  cache.set(file, mod.exports)
  return mod.exports
}
export function contract(z) {
  const d = z._def
  switch (d.typeName) {
    case "ZodEffects":
      return contract(d.schema)
    case "ZodBoolean":
      return { type: "boolean" }
    case "ZodNumber":
      return {
        type: "number",
        integer: d.checks.some((c) => c.kind === "int"),
        ...(d.checks.some((c) => c.kind === "min")
          ? {
              min: d.checks.find((c) => c.kind === "min").value,
              minExclusive: d.checks.find((c) => c.kind === "min").inclusive === false,
            }
          : {}),
      }
    case "ZodObject":
      return {
        type: "object",
        props: Object.fromEntries(Object.entries(d.shape()).map(([k, v]) => [k, contract(v)])),
      }
    case "ZodString":
      return {
        type: "string",
        min: d.checks.find((c) => c.kind === "min")?.value || 0,
        ...(d.checks.some((c) => c.kind === "max")
          ? { max: d.checks.find((c) => c.kind === "max").value }
          : {}),
        ...(d.checks.some((c) => c.kind === "trim") ? { trim: true } : {}),
        ...(d.checks.some((c) => c.kind === "uuid") ? { uuid: true } : {}),
        ...(d.checks.some((c) => c.kind === "regex")
          ? { pattern: d.checks.find((c) => c.kind === "regex").regex.source }
          : {}),
        ...(d.checks.some((c) => c.kind === "email") ? { email: true } : {}),
        ...(d.checks.some((c) => c.kind === "datetime") ? { datetime: true } : {}),
      }
    case "ZodEnum":
      return { enum: d.values }
    case "ZodLiteral":
      return { enum: [d.value] }
    case "ZodUnion":
      return { any: d.options.map(contract) }
    case "ZodDiscriminatedUnion":
      return { any: [...d.options.values()].map(contract) }
    case "ZodArray":
      return {
        type: "array",
        min: d.minLength?.value || 0,
        ...(d.maxLength ? { max: d.maxLength.value } : {}),
        item: contract(d.type),
      }
    case "ZodOptional":
      return { ...contract(d.innerType), optional: true }
    case "ZodNullable":
      return { any: [contract(d.innerType), { type: "null" }] }
    default:
      throw new Error(`Unsupported contract ${d.typeName}`)
  }
}
