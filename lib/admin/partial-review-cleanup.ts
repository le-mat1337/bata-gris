import "server-only"
import { createAdminClient } from "@/lib/supabase/admin"

/** Estado de la limpieza automática; la pantalla lo traduce con admin.cleanup.<código> (ADR-042). */
export type CleanupCode = "unavailable" | "unscheduled" | "failed" | "stale" | "ok"

/** Solo tras requireAdmin(): metadatos operativos, nunca revisiones ni historias. */
export async function getPartialReviewCleanupHealth(): Promise<{ healthy: boolean; code: CleanupCode }> {
  const { data, error } = await createAdminClient()
    .from("ux04b_cleanup_health")
    .select("last_attempt_at,last_success_at,last_error_code,scheduled")
    .maybeSingle()
  if (error || !data) return { healthy: false, code: "unavailable" }
  if (!data.scheduled) return { healthy: false, code: "unscheduled" }
  if (data.last_error_code) return { healthy: false, code: "failed" }
  if (!data.last_success_at || Date.now() - new Date(data.last_success_at).getTime() > 15 * 60 * 1000)
    return { healthy: false, code: "stale" }
  return { healthy: true, code: "ok" }
}
