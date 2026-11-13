import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { apiError } from "@/lib/care/server"
import { updateDashboardPreferencesSchema } from "@/lib/dashboard/metrics"
import { getDoctorDashboardPreferences, upsertDoctorDashboardPreferences } from "@/lib/dashboard/preferences"

/**
 * Preferencias visuales del dashboard del médico autenticado (Sesión 16).
 *
 * Reglas:
 * - Sesión obligatoria; cliente con sesión (anon key + cookies + RLS), NUNCA
 *   service role. El `doctor_id` se deriva de la sesión: el cliente nunca lo manda.
 * - Payload `.strict()`: solo `enabledMetrics` con claves del dominio cerrado,
 *   sin duplicados y con tope. Cualquier clave extra ⇒ 400.
 * - No maneja PHI/PII ni contenido clínico: las preferencias son solo claves de
 *   visualización. No se loguea el payload.
 */

export const dynamic = "force-dynamic"

export async function GET() {
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) {
      return apiError(401, "staffShell.dashboard.errors.notAuthenticated")
    }

    const enabledMetrics = await getDoctorDashboardPreferences(supabase, { throwOnError: true })
    return NextResponse.json({ enabledMetrics })
  } catch (error) {
    console.error("[api/dashboard/preferences] GET failed", {
      name: error instanceof Error ? error.name : "unknown",
    })
    return apiError(500, "staffShell.dashboard.errors.internal")
  }
}

export async function PATCH(request: Request) {
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) {
      return apiError(401, "staffShell.dashboard.errors.notAuthenticated")
    }

    let body: unknown
    try {
      body = await request.json()
    } catch {
      return apiError(400, "staffShell.dashboard.errors.invalidJson")
    }

    const parsed = updateDashboardPreferencesSchema.safeParse(body)
    if (!parsed.success) {
      return apiError(400, "staffShell.dashboard.errors.invalidPreferences")
    }

    const enabledMetrics = await upsertDoctorDashboardPreferences(supabase, parsed.data.enabledMetrics)
    return NextResponse.json({ enabledMetrics })
  } catch (error) {
    console.error("[api/dashboard/preferences] PATCH failed", {
      name: error instanceof Error ? error.name : "unknown",
    })
    return apiError(500, "staffShell.dashboard.errors.internal")
  }
}
