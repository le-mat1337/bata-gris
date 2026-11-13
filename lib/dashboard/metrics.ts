import { z } from "zod"
import type { MessageKey } from "@/lib/i18n/server"

/**
 * Dominio cerrado de métricas configurables del dashboard del médico (Sesión 16).
 *
 * Principio (ver docs/SECURITY_AND_PRIVACY.md): todas las métricas son AGREGADAS
 * y NO clínicas. Una "métrica" acá es solo una clave de visualización: define qué
 * card/gráfico se muestra en la home del médico. No hay lugar para contenido
 * clínico ni PII: lo que no está en `DASHBOARD_METRIC_KEYS`, no existe para el
 * dashboard. Las preferencias persistidas se validan contra este dominio con Zod.
 *
 * PENDIENTE (fuera de alcance de Sesión 16): "pathology_distribution"
 * (distribución por patologías). Requiere leer diagnósticos orientativos y
 * normalizarlos (CIE-10/terminología clínica) sin convertirlos en diagnósticos
 * cerrados — una decisión clínica/terminológica que merece su propia sesión. NO
 * agregar la clave acá hasta resolver ese diseño.
 */

/** Claves de métricas que el médico puede habilitar/deshabilitar en su dashboard. */
export const DASHBOARD_METRIC_KEYS = [
  "total_consultations",
  "validated_consultations",
  "recording_hours",
  "average_recording_duration",
  "pdf_downloads",
  "input_mode_distribution",
  "daily_activity",
  "status_distribution",
  "gender_distribution",
  "age_distribution",
  "last_activity",
] as const

export type DashboardMetricKey = (typeof DASHBOARD_METRIC_KEYS)[number]

/** Set para validación O(1) de claves permitidas. */
const METRIC_KEY_SET = new Set<string>(DASHBOARD_METRIC_KEYS)

/** Type guard: ¿es una clave de métrica válida del dominio cerrado? */
export function isDashboardMetricKey(value: unknown): value is DashboardMetricKey {
  return typeof value === "string" && METRIC_KEY_SET.has(value)
}

/**
 * Métricas habilitadas por defecto (cuando el médico no guardó preferencias).
 * Un subconjunto razonable: lo esencial visible sin saturar. El médico puede
 * activar el resto (género/edad/promedio/PDFs) desde la configuración.
 */
export const DEFAULT_DASHBOARD_METRICS: DashboardMetricKey[] = [
  "total_consultations",
  "validated_consultations",
  "recording_hours",
  "input_mode_distribution",
  "daily_activity",
  "status_distribution",
  "last_activity",
]

/** Tope defensivo de métricas seleccionables (espeja la validación de preferencias). */
export const MAX_ENABLED_METRICS = 12

/** Forma de presentación de la métrica en la UI. */
export type DashboardMetricKind = "card" | "chart"

/** Metadata de presentación de cada métrica (clave del texto + tipo de widget). */
export interface DashboardMetricMeta {
  key: DashboardMetricKey
  /** Clave de messages/* (ADR-042): la pantalla la traduce con su idioma. */
  label: MessageKey
  kind: DashboardMetricKind
}

/**
 * Catálogo presentacional: orden canónico + clave del texto + tipo de widget.
 * La UI itera este catálogo para ofrecer los checkboxes y para renderizar cards
 * y gráficos en un orden estable.
 */
export const DASHBOARD_METRIC_CATALOG: DashboardMetricMeta[] = [
  { key: "total_consultations", label: "staffShell.dashboard.metrics.totalConsultations", kind: "card" },
  { key: "validated_consultations", label: "staffShell.dashboard.metrics.validatedConsultations", kind: "card" },
  { key: "recording_hours", label: "staffShell.dashboard.metrics.recordingHours", kind: "card" },
  { key: "average_recording_duration", label: "staffShell.dashboard.metrics.averageRecordingDuration", kind: "card" },
  { key: "pdf_downloads", label: "staffShell.dashboard.metrics.pdfDownloads", kind: "card" },
  { key: "last_activity", label: "staffShell.dashboard.metrics.lastActivity", kind: "card" },
  { key: "daily_activity", label: "staffShell.dashboard.metrics.dailyActivity", kind: "chart" },
  { key: "input_mode_distribution", label: "staffShell.dashboard.metrics.inputModeDistribution", kind: "chart" },
  { key: "status_distribution", label: "staffShell.dashboard.metrics.statusDistribution", kind: "chart" },
  { key: "gender_distribution", label: "staffShell.dashboard.metrics.genderDistribution", kind: "chart" },
  { key: "age_distribution", label: "staffShell.dashboard.metrics.ageDistribution", kind: "chart" },
]

/**
 * Normaliza una lista arbitraria de claves a preferencias válidas:
 * - descarta lo que no sea clave del dominio cerrado,
 * - elimina duplicados conservando el primer orden de aparición,
 * - recorta a `MAX_ENABLED_METRICS`.
 * No lanza: pensado para tolerar filas legacy/corruptas devolviendo lo válido.
 */
export function normalizeEnabledMetrics(values: readonly unknown[]): DashboardMetricKey[] {
  const seen = new Set<DashboardMetricKey>()
  for (const value of values) {
    if (isDashboardMetricKey(value)) {
      seen.add(value)
    }
    if (seen.size >= MAX_ENABLED_METRICS) break
  }
  return [...seen]
}

/**
 * Schema Zod del payload de actualización de preferencias (contrato API).
 * `.strict()`: cualquier clave extra ⇒ rechazo total. Las claves se validan
 * contra el dominio cerrado, sin duplicados y con tope. Un array vacío es válido
 * (el médico puede ocultar todas las métricas).
 */
export const updateDashboardPreferencesSchema = z
  .object({
    enabledMetrics: z
      .array(z.enum(DASHBOARD_METRIC_KEYS))
      .max(MAX_ENABLED_METRICS)
      .refine((arr) => new Set(arr).size === arr.length, {
        // i18n-ignore: detalle técnico; la ruta responde staffShell.dashboard.errors.invalidPreferences
        message: "enabledMetrics no admite duplicados",
      }),
  })
  .strict()

export type UpdateDashboardPreferencesPayload = z.infer<typeof updateDashboardPreferencesSchema>
