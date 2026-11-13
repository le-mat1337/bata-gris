import type { createClient } from "@/lib/supabase/server"
import {
  DEFAULT_DASHBOARD_METRICS,
  normalizeEnabledMetrics,
  type DashboardMetricKey,
} from "@/lib/dashboard/metrics"

/**
 * Lectura/escritura de las preferencias visuales del dashboard del médico
 * (Sesión 16) — SERVER-SIDE.
 *
 * Reglas (ver docs/SECURITY_AND_PRIVACY.md):
 * - Cliente de SESIÓN (anon key + cookies + RLS). NUNCA service role.
 * - El `doctor_id` SIEMPRE sale de `auth.getUser()`; jamás del cliente.
 * - Las preferencias son configuración visual: no contienen datos clínicos.
 * - Lectura tolerante: ante error/fila ausente/JSON corrupto, devuelve los
 *   defaults y loguea solo el código (no rompe la home).
 */

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>

interface PreferencesRow {
  enabled_metrics: unknown
}

/**
 * Devuelve las métricas habilitadas del médico autenticado. Si no hay sesión,
 * no hay fila, o el valor guardado es inválido, devuelve los defaults. El
 * resultado siempre está normalizado contra el dominio cerrado.
 */
export async function getDoctorDashboardPreferences(
  supabase: SupabaseServerClient,
  options: { throwOnError?: boolean } = {},
): Promise<DashboardMetricKey[]> {
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return [...DEFAULT_DASHBOARD_METRICS]

  const { data, error } = await supabase
    .from("doctor_dashboard_preferences")
    .select("enabled_metrics")
    .eq("doctor_id", user.id)
    .maybeSingle()

  if (error) {
    console.error("[dashboard/preferences] read failed", { code: error.code })
    // i18n-ignore: error interno; la ruta responde un texto genérico traducido
    if (options.throwOnError) throw new Error("No se pudieron cargar las preferencias")
    return [...DEFAULT_DASHBOARD_METRICS]
  }

  const row = data as PreferencesRow | null
  if (!row) return [...DEFAULT_DASHBOARD_METRICS]

  // Una fila existente con array vacío es una elección legítima del médico
  // (ocultar todas las métricas): se respeta, no se reemplaza por defaults.
  if (Array.isArray(row.enabled_metrics)) {
    return normalizeEnabledMetrics(row.enabled_metrics)
  }

  // Valor corrupto/no-array: fallback seguro.
  return [...DEFAULT_DASHBOARD_METRICS]
}

/**
 * Persiste (upsert) las métricas habilitadas del médico autenticado. Normaliza
 * la entrada antes de guardar (descarta inválidas, dedupe, tope). Deriva el
 * `doctor_id` de la sesión y se apoya en RLS (insert/update propios). Lanza si
 * no hay sesión o si la escritura falla, para que el caller responda un error
 * genérico.
 */
export async function upsertDoctorDashboardPreferences(
  supabase: SupabaseServerClient,
  enabledMetrics: DashboardMetricKey[],
): Promise<DashboardMetricKey[]> {
  const {
    data: { user },
  } = await supabase.auth.getUser()
  // i18n-ignore: error interno; la ruta responde un texto genérico traducido
  if (!user) throw new Error("No autenticado")

  const normalized = normalizeEnabledMetrics(enabledMetrics)

  const { error } = await supabase.from("doctor_dashboard_preferences").upsert(
    {
      doctor_id: user.id,
      enabled_metrics: normalized,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "doctor_id" },
  )

  if (error) {
    console.error("[dashboard/preferences] upsert failed", { code: error.code })
    // i18n-ignore: error interno; la ruta responde un texto genérico traducido
    throw new Error("No se pudieron guardar las preferencias")
  }

  return normalized
}
