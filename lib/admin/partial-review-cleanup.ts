import "server-only"
import { createAdminClient } from "@/lib/supabase/admin"

/** Solo tras requireAdmin(): metadatos operativos, nunca revisiones ni historias. */
export async function getPartialReviewCleanupHealth() {
  const { data, error } = await createAdminClient()
    .from("ux04b_cleanup_health")
    .select("last_attempt_at,last_success_at,last_error_code,scheduled")
    .maybeSingle()
  if (error || !data) return { healthy: false, message: "Limpieza automática no disponible o todavía no instalada." }
  if (!data.scheduled) return { healthy: false, message: "La limpieza automática no está programada. Requiere atención del responsable." }
  if (data.last_error_code) return { healthy: false, message: "Falló la última limpieza. El sistema reintenta cada cinco minutos; revisá el servicio si el aviso continúa." }
  if (!data.last_success_at || Date.now() - new Date(data.last_success_at).getTime() > 15 * 60 * 1000)
    return { healthy: false, message: "No se confirmó una limpieza en los últimos quince minutos. Revisá que el servicio esté activo." }
  return { healthy: true, message: "Limpieza automática funcionando. Se ejecuta cada cinco minutos y no requiere borrado manual." }
}
