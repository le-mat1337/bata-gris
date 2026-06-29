import type { createClient } from "@/lib/supabase/server"
import {
  MAX_RECORDING_SECONDS,
  usageEventMetadataSchema,
  type UsageEventMetadata,
  type UsageEventType,
} from "@/lib/metrics/types"

/**
 * Registro de eventos de uso (Sesión 14) — SERVER-SIDE únicamente.
 *
 * Reglas:
 * - Se usa con el cliente de sesión del médico (anon key + RLS). La RLS de
 *   `consultation_usage_events` garantiza que solo se inserten eventos propios
 *   y nunca para consultas ajenas. NUNCA service role.
 * - La metadata se SANITIZA contra `usageEventMetadataSchema` (`.strict()`):
 *   cualquier clave no permitida ⇒ se descarta la metadata entera (evento con
 *   metadata vacía) y se loguea solo el motivo, nunca el payload. Así jamás se
 *   filtra PHI/PII por un caller descuidado.
 * - `durationSeconds` se valida defensivamente (clamp a [0, 8 h]).
 * - TOLERANTE A FALLOS: si el registro falla, NO rompe el flujo clínico
 *   principal. Devuelve un booleano y loguea solo el código de error.
 */

/** Cliente Supabase de sesión (server-side, ligado a RLS). */
type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>

interface RecordUsageEventInput {
  doctorId: string
  consultationId?: string | null
  eventType: UsageEventType
  durationSeconds?: number | null
  metadata?: UsageEventMetadata
}

/** Normaliza la duración técnica a un entero en [0, MAX] o null. */
function sanitizeDuration(value: number | null | undefined): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null
  const floored = Math.floor(value)
  if (floored < 0) return 0
  if (floored > MAX_RECORDING_SECONDS) return MAX_RECORDING_SECONDS
  return floored
}

/**
 * Inserta un evento de uso. Best-effort: nunca lanza. Devuelve `true` si se
 * registró, `false` si hubo error (que se loguea sin payload clínico).
 */
export async function recordUsageEvent(
  supabase: SupabaseServerClient,
  input: RecordUsageEventInput,
): Promise<boolean> {
  try {
    // Sanitización de metadata: si no valida, se descarta entera (no se filtra
    // nada) y se sigue registrando el evento con metadata vacía.
    let metadata: UsageEventMetadata = {}
    if (input.metadata) {
      const parsed = usageEventMetadataSchema.safeParse(input.metadata)
      if (parsed.success) {
        metadata = parsed.data
      } else {
        console.error("[metrics/usage-events] metadata rechazada (no permitida); se registra sin metadata", {
          eventType: input.eventType,
        })
      }
    }

    const { error } = await supabase.from("consultation_usage_events").insert({
      doctor_id: input.doctorId,
      consultation_id: input.consultationId ?? null,
      event_type: input.eventType,
      duration_seconds: sanitizeDuration(input.durationSeconds),
      metadata,
    })
    if (error) {
      console.error("[metrics/usage-events] insert failed", { code: error.code, eventType: input.eventType })
      return false
    }
    return true
  } catch (error) {
    console.error("[metrics/usage-events] unexpected failure", {
      name: error instanceof Error ? error.name : "unknown",
      eventType: input.eventType,
    })
    return false
  }
}
