import { medicalResultSchema, type MedicalResult } from "@/lib/schemas/medical-result"
import { carePlanComplete } from "@/lib/schemas/care-plan"
import type { ClinicalAnalysis } from "@/lib/schemas/clinical-analysis"
import type { SectionKey } from "@/lib/schemas/clinical-validation"
import { isResolved, type SectionReviewState } from "./review"

export const EVALUATION_GROUPS = [
  {
    id: "summary",
    label: "Resumen y hallazgos",
    keys: [
      "resumenClinico",
      "datosClinicosEstructurados",
      "preguntasFaltantes",
      "limitaciones",
      "disclaimer",
    ],
  },
  { id: "evaluation", label: "Evaluación y diagnósticos", keys: ["diagnosticosDiferenciales", "triage"] },
  { id: "conduct", label: "Conducta", keys: ["sugerenciasMedicas", "pautasAlarma"] },
  { id: "followup", label: "Seguimiento", keys: [] },
] as const
export type EvaluationGroup = (typeof EVALUATION_GROUPS)[number]["id"]
export type ReviewTarget = SectionKey | "followup"
export const EVALUATION_ORDER: SectionKey[] = EVALUATION_GROUPS.flatMap((g) => [...g.keys])
export const EVALUATION_LABELS: Record<ReviewTarget, string> = {
  resumenClinico: "Resumen clínico",
  datosClinicosEstructurados: "Datos y hallazgos",
  preguntasFaltantes: "Datos por completar",
  limitaciones: "Limitaciones",
  disclaimer: "Alcance de las sugerencias",
  diagnosticosDiferenciales: "Diagnósticos diferenciales",
  triage: "Clasificación y urgencia",
  sugerenciasMedicas: "Conducta e indicaciones",
  pautasAlarma: "Pautas de alarma",
  followup: "Seguimiento y derivación",
}
export const MEDICAL_SECTION_FIELDS: Partial<Record<SectionKey, (keyof MedicalResult)[]>> = {
  datosClinicosEstructurados: ["motivo", "antecedentes", "hallazgos", "observaciones"],
  diagnosticosDiferenciales: ["diagnosticos"],
  triage: ["triage"],
  sugerenciasMedicas: ["indicaciones"],
  pautasAlarma: ["pautasAlarma"],
}

/** Navigation hints only. The existing full request schema remains the authority for signature. */
export function medicalPendingTargets(
  result: MedicalResult | undefined,
  analysis: ClinicalAnalysis,
  sections: Record<SectionKey, SectionReviewState>,
): ReviewTarget[] {
  if (!result) return []
  const targets = new Set<ReviewTarget>()
  for (const [key, schema] of Object.entries(medicalResultSchema.shape)) {
    if (!schema.safeParse(result[key as keyof MedicalResult]).success) {
      const entry = Object.entries(MEDICAL_SECTION_FIELDS).find(([, fields]) =>
        fields.includes(key as keyof MedicalResult),
      )
      targets.add(entry ? (entry[0] as SectionKey) : "followup")
    }
  }
  if (result.carePlan && !carePlanComplete(result.carePlan)) targets.add("followup")
  if (
    result.triage.origen === "ia_aceptada" &&
    (sections.triage.action !== "accepted" ||
      result.triage.nivel !== analysis.analysis.triage.nivel ||
      result.triage.fundamento !== analysis.analysis.triage.fundamento)
  )
    targets.add("triage")
  if (new Set(result.diagnosticos.map((d) => d.id)).size !== result.diagnosticos.length)
    targets.add("diagnosticosDiferenciales")
  if (
    new Set(result.observaciones.map((o) => o.id)).size !== result.observaciones.length ||
    result.observaciones.some((o) =>
      o.evolucion === "nuevo"
        ? o.referenciaConsulta !== null || o.referenciaObservacion !== null
        : !o.referenciaConsulta || !o.referenciaObservacion,
    )
  )
    targets.add("datosClinicosEstructurados")
  return [...EVALUATION_ORDER, "followup" as const].filter((key) => targets.has(key))
}

export function nextReviewTarget(
  sections: Record<SectionKey, SectionReviewState>,
  medical: ReviewTarget[],
  active: ReviewTarget | null,
): ReviewTarget | undefined {
  const order: ReviewTarget[] = [...EVALUATION_ORDER, "followup"]
  const start = active ? order.indexOf(active) + 1 : 0
  return [...order.slice(start), ...order.slice(0, start)].find((key) =>
    key === "followup" ? medical.includes(key) : !isResolved(sections[key]) || medical.includes(key),
  )
}
