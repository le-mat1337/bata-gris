import { guidedReviewSchema, type GuidedReview, type GuidedItem } from "@/lib/schemas/guided-review"
import type { ClinicalAnalysis } from "@/lib/schemas/clinical-analysis"
import type { SectionKey } from "@/lib/schemas/clinical-validation"
import { FIELD_LABELS, VITAL_LABELS } from "./section-text"

export const DECISION_LABELS = {
  keep: "Mantener",
  exclude: "Excluir",
  pending: "Pendiente",
  answered: "Respondida",
  clarified: "Aclarada durante la consulta",
  not_applicable: "No corresponde",
}
export function sourceItem(text: string, source: number | null): GuidedItem {
  return {
    id: source === null ? crypto.randomUUID() : `source-${source}`,
    source,
    text,
    decision: "keep",
    reason: "",
  }
}
export function initialGuided(key: SectionKey, a: ClinicalAnalysis): GuidedReview {
  const o = a.analysis
  switch (key) {
    case "resumenClinico":
      return { sectionKey: key, text: o.resumenClinico }
    case "datosClinicosEstructurados":
      return { sectionKey: key, data: structuredClone(a.structuredData) }
    case "triage":
      return {
        sectionKey: key,
        level: o.triage.nivel,
        fundamento: o.triage.fundamento,
        alerts: o.triage.redFlags.map(sourceItem),
      }
    case "diagnosticosDiferenciales":
      return {
        sectionKey: key,
        items: o.diagnosticosDiferenciales.map((d, i) => ({
          ...sourceItem(d.nombre, i),
          probability: d.probabilidad,
          fundamento: d.fundamento,
          favor: [...d.evidenciaAFavor],
          contra: [...d.evidenciaEnContra],
        })),
      }
    case "disclaimer":
      return { sectionKey: key, observation: "" }
    case "preguntasFaltantes":
      return { sectionKey: key, items: o[key].map((t, i) => ({ ...sourceItem(t, i), decision: "pending" })) }
    default:
      return { sectionKey: key, items: o[key].map(sourceItem) }
  }
}
export function guidedRows(g: GuidedReview): GuidedItem[] {
  return "items" in g ? g.items : "alerts" in g ? g.alerts : []
}
export function guidedReferencesValid(g: GuidedReview, a: ClinicalAnalysis): boolean {
  const rows = guidedRows(g),
    original = guidedRows(initialGuided(g.sectionKey, a))
  return (
    new Set(rows.map((r) => r.id)).size === rows.length &&
    original.every((o) => rows.filter((r) => r.source === o.source).length === 1) &&
    rows.every((r) =>
      r.source === null
        ? /^[0-9a-f-]{36}$/.test(r.id)
        : r.source < original.length && r.id === `source-${r.source}`,
    )
  )
}
export function guidedIssue(g: GuidedReview): string | null {
  if (!guidedReviewSchema.safeParse(g).success) return "Revisá los campos de esta sección."
  if (g.sectionKey === "resumenClinico" && g.fragment) return "Aplicá o cancelá la corrección del fragmento."
  if (g.sectionKey === "resumenClinico" && !g.text.trim()) return "El resumen no puede quedar vacío."
  if (g.sectionKey === "triage" && !g.fundamento.trim()) return "Completá el fundamento de la clasificación."
  if (g.sectionKey === "datosClinicosEstructurados") {
    for (const [key, field] of Object.entries(g.data)) {
      if (key === "datosContextuales" || !("estado" in field) || field.estado !== "informado") continue
      const v = field.valor
      if (
        typeof v === "string"
          ? !v.trim()
          : Array.isArray(v)
            ? !v.length || v.some((t) => !t.trim())
            : !Object.values(v).some((t) => t?.trim())
      )
        return "Completá los datos marcados como informados."
    }
  }
  const allowed =
    g.sectionKey === "preguntasFaltantes"
      ? ["pending", "answered", "not_applicable"]
      : g.sectionKey === "limitaciones"
        ? ["keep", "clarified", "not_applicable"]
        : ["keep", "exclude"]
  for (const row of guidedRows(g)) {
    if (!allowed.includes(row.decision) || !row.text.trim())
      return "Completá el texto y la decisión de cada elemento."
    if (!["keep", "pending"].includes(row.decision) && !row.reason.trim())
      return "Completá la respuesta o el motivo de los elementos modificados."
  }
  if (
    g.sectionKey === "diagnosticosDiferenciales" &&
    g.items.some(
      (r) =>
        r.decision !== "exclude" &&
        (!r.probability || !r.fundamento.trim() || [...r.favor, ...r.contra].some((t) => !t.trim())),
    )
  )
    return "Completá el fundamento y las evidencias agregadas."
  return null
}
export function allExcluded(g: GuidedReview) {
  return "items" in g && g.items.length > 0 && g.items.every((r) => r.decision === "exclude")
}
export function fieldText(field: { estado: string; valor?: unknown }): string {
  if (field.estado !== "informado")
    return field.estado === "negado_explicitamente" ? "Negado explícitamente" : "No informado"
  if (Array.isArray(field.valor)) return field.valor.join("; ")
  if (typeof field.valor === "object" && field.valor)
    return Object.entries(VITAL_LABELS)
      .filter(([k]) => (field.valor as Record<string, string>)[k])
      .map(([k, label]) => `${label}: ${(field.valor as Record<string, string>)[k]}`)
      .join("; ")
  return String(field.valor ?? "")
}
export function guidedText(g: GuidedReview, a: ClinicalAnalysis): string {
  return renderGuidedText(g, a).trim()
}
function renderGuidedText(g: GuidedReview, a: ClinicalAnalysis): string {
  switch (g.sectionKey) {
    case "resumenClinico":
      return g.text.trim()
    case "disclaimer":
      return (
        a.analysis.disclaimer +
        (g.observation.trim() ? `\nObservación del médico: ${g.observation.trim()}` : "")
      )
    case "datosClinicosEstructurados":
      return [
        ...Object.entries(FIELD_LABELS).map(
          ([k, label]) => `${label}: ${fieldText(g.data[k as keyof typeof FIELD_LABELS])}`,
        ),
        `Signos vitales: ${fieldText(g.data.signosVitales)}`,
        `Edad mencionada: ${g.data.datosContextuales.edadMencionada || "No informada"}`,
        `Género mencionado: ${g.data.datosContextuales.generoMencionado || "No informado"}`,
        `Embarazo: ${fieldText({ estado: g.data.datosContextuales.embarazoMencionado, valor: "Mencionado en la consulta" })}`,
      ].join("\n")
    case "triage":
      return `Clasificación revisada: ${g.level} (${["bajo", "moderado", "alto", "emergencia"].indexOf(g.level) + 1}/4)\nFundamento: ${g.fundamento}\n${g.alerts.map(rowText).join("\n")}`.trim()
    case "diagnosticosDiferenciales":
      return (
        g.items
          .map(
            (r) =>
              `${rowText(r)}${r.decision === "exclude" ? "" : `\nProbabilidad: ${r.probability}\nFundamento: ${r.fundamento}\nA favor: ${r.favor.join("; ")}\nEn contra: ${r.contra.join("; ")}`}`,
          )
          .join("\n\n") || "Sin hipótesis diferenciales añadidas por el médico."
      )
    default:
      return g.items.map(rowText).join("\n") || "Sin elementos propuestos; revisado por el médico."
  }
}
function rowText(r: GuidedItem): string {
  return `${r.text}${r.decision === "keep" ? "" : ` — ${DECISION_LABELS[r.decision]}${r.reason ? `: ${r.reason}` : ""}`}${r.source === null ? " (Añadido por el médico)" : ""}`
}
