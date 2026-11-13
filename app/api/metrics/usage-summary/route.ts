import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { getCurrentDoctorUsageSummary } from "@/lib/metrics/queries"
import { apiError } from "@/lib/care/server"

/**
 * Métricas de uso AGREGADAS del médico autenticado (Sesión 14).
 *
 * Reglas:
 * - Sesión obligatoria; cliente con sesión (anon key + cookies + RLS), NUNCA
 *   service role. La RLS acota el agregado a las consultas/eventos propios: un
 *   médico jamás ve métricas de otro por esta vía.
 * - Devuelve SOLO agregados técnicos/estado: nada de PHI/PII ni contenido
 *   clínico (ni resumen, ni output IA, ni datos del paciente).
 * - Sin UI todavía: es la base para el dashboard del médico de una sesión futura.
 * - El panel admin (uso por profesional) NO se sirve por acá: requerirá una
 *   capa server-side detrás de requireAdmin() en otra sesión.
 */

export const dynamic = "force-dynamic"

export async function GET() {
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) {
      return apiError(401, "metrics.errors.unauthenticated")
    }

    const summary = await getCurrentDoctorUsageSummary(supabase)
    return NextResponse.json({ summary })
  } catch (error) {
    console.error("[api/metrics/usage-summary] GET failed", {
      name: error instanceof Error ? error.name : "unknown",
    })
    return apiError(500, "metrics.errors.internal")
  }
}
