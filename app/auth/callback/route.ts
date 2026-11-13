import { NextResponse, type NextRequest } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { destinoTrasIngreso } from "@/lib/care/destination"
import { unbindBrowser } from "@/lib/care/reminder-server"
import { initAccountLocale } from "@/lib/auth/account-locale"
import type { LoginErrorCode } from "@/lib/auth/login-notice"

/**
 * Vuelta de «Continuar con Google» (ADR-034). Cambia el código por la sesión y sigue igual que el
 * ingreso con contraseña: desvincula los avisos del navegador y va al destino de la cuenta. Un mail
 * de Google sin invitación vuelve a /login con una explicación; nunca se crea una cuenta. El motivo
 * viaja como código (lib/auth/login-notice.ts) y la página de ingreso lo traduce (ADR-042).
 */
function back(request: NextRequest, care: boolean, code: LoginErrorCode) {
  const url = new URL(`/login?${care ? "care=1&modo=ingresar&" : ""}error=${code}`, request.url)
  return NextResponse.redirect(url, { status: 303, headers: { "Cache-Control": "private, no-store" } })
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams
  const care = params.get("care") === "1"
  const code = params.get("code")
  if (!code) {
    const reason = `${params.get("error_code") ?? ""} ${params.get("error_description") ?? ""}`
    return back(request, care, /signup_disabled|signups not allowed/i.test(reason) ? "not_invited" : "google_failed")
  }
  const supabase = await createClient()
  const { data, error } = await supabase.auth.exchangeCodeForSession(code)
  // Texto en inglés de GoTrue (proveedor): se compara tal cual.
  if (error || !data.user) return back(request, care, /signup|not allowed/i.test(error?.message ?? "") ? "not_invited" : "google_failed")
  try {
    await unbindBrowser(data.user.id)
  } catch {
    await supabase.auth.signOut({ scope: "local" })
    return back(request, care, "device")
  }
  // Primer ingreso con Google: la cuenta toma el idioma con que llegó, si todavía no eligió uno (ADR-042).
  await initAccountLocale(data.user.id)
  // Con la sesión ya abierta, si no se puede elegir el panel se vuelve a /login, donde el proxy lo elige de nuevo.
  const destination = await destinoTrasIngreso(supabase, data.user, params.get("next"), care ? "/login?care=1" : "/login")
  return new NextResponse(null, { status: 303, headers: { Location: destination, "Cache-Control": "private, no-store" } })
}
