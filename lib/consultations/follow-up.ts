/**
 * Helpers puros del seguimiento clínico (Sesión 13).
 *
 * Sin dependencias de UI ni de Supabase: se usan en el server (API/PDF), en la
 * UI y en el schema Zod del endpoint. No loguean nada.
 *
 * Reglas innegociables (docs/AI_GUARDRAILS.md):
 * - La interconsulta es una sugerencia ORIENTATIVA por score; la decisión es
 *   siempre del médico. El score sale del `ai_output` validado, NUNCA del cliente.
 * - `ai_output` es inmutable: acá solo se LEE para derivar el score.
 */

import { clinicalAnalysisSchema } from "@/lib/schemas/clinical-analysis"

/** Umbral de score de triage a partir del cual se sugiere interconsulta/derivación. */
export const INTERCONSULTATION_SCORE_THRESHOLD = 3

/** Decisión médica final sobre la interconsulta/derivación. */
export const INTERCONSULTATION_DECISIONS = ["pending", "accepted", "dismissed", "not_applicable"] as const
export type InterconsultationDecision = (typeof INTERCONSULTATION_DECISIONS)[number]

/** Score de triage del análisis IA (el schema lo restringe a 1..4). */
export type TriageScore = 1 | 2 | 3 | 4

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/

/**
 * Parseo estricto de una fecha `YYYY-MM-DD` a un Date UTC a medianoche. Rechaza
 * formatos distintos y fechas calendario inválidas (p. ej. `2021-02-30`).
 * Devuelve null si no es válida.
 */
export function parseIsoDate(value: string): Date | null {
  if (typeof value !== "string" || !ISO_DATE_RE.test(value.trim())) return null
  const [year, month, day] = value.trim().split("-").map((n) => Number.parseInt(n, 10))
  const date = new Date(Date.UTC(year, month - 1, day))
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return null
  }
  return date
}

/**
 * Fecha de próxima consulta válida: formato real y NO anterior a hoy (UTC).
 * Permite hoy. Espeja la lógica de `isValidBirthDate` (que valida "no futura"),
 * en sentido inverso (ver lib/consultations/patient.ts).
 */
export function isValidFollowUpDate(value: string, now: Date = new Date()): boolean {
  const date = parseIsoDate(value)
  if (!date) return false
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
  return date.getTime() >= today.getTime()
}

/** ¿El score amerita SUGERIR (no decidir) interconsulta? score >= umbral. */
export function shouldSuggestInterconsultation(score: number | null | undefined): boolean {
  return typeof score === "number" && score >= INTERCONSULTATION_SCORE_THRESHOLD
}

/**
 * Extrae `triage.scoreNumerico` del `ai_output` validado con el schema estricto.
 * Devuelve null si el output no valida o no hay score: en ese caso NO se sugiere
 * interconsulta automáticamente. Nunca confía en un score del cliente.
 */
export function extractTriageScore(aiOutput: unknown): TriageScore | null {
  const parsed = clinicalAnalysisSchema.safeParse(aiOutput)
  if (!parsed.success) return null
  return parsed.data.analysis.triage.scoreNumerico
}

/** Metadata de sugerencia de interconsulta a persistir (NO es decisión médica). */
export interface InterconsultationSuggestion {
  interconsultation_suggested_by_score: boolean
  interconsultation_score: TriageScore | null
  interconsultation_threshold: number
  /** Solo metadata: `pending` si hay sugerencia, `not_applicable` si no. */
  interconsultation_decision: Extract<InterconsultationDecision, "pending" | "not_applicable">
}

/**
 * Calcula la metadata de sugerencia a partir del score del análisis recién
 * generado. score >= umbral ⇒ sugerencia pendiente de decisión médica; en caso
 * contrario ⇒ no aplica. Esto NO es una decisión médica: solo deja la sugerencia
 * orientativa lista para que el médico decida.
 */
export function computeInterconsultationSuggestion(score: TriageScore | null): InterconsultationSuggestion {
  const suggested = shouldSuggestInterconsultation(score)
  return {
    interconsultation_suggested_by_score: suggested,
    interconsultation_score: score,
    interconsultation_threshold: INTERCONSULTATION_SCORE_THRESHOLD,
    interconsultation_decision: suggested ? "pending" : "not_applicable",
  }
}
