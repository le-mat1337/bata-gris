import { NextResponse, type NextRequest } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { destinoTrasIngreso } from "@/lib/care/destination"
import { unbindBrowser } from "@/lib/care/reminder-server"

/**
 * Vuelta de «Continuar con Google» (ADR-034). Cambia el código por la sesión y sigue igual que el
 * ingreso con contraseña: desvincula los avisos del navegador y va al destino de la cuenta. Un mail
 * de Google sin invitación vuelve a /login con una explicación; nunca se crea una cuenta.
 */
const NOT_INVITED = "Esa cuenta de Google no tiene invitación. Entrá con el mail al que te invitaron o pedile una invitación a administración."
const FAILED = "No pudimos ingresar con Google. Reintentá o ingresá con tu contraseña."
const DEVICE = "No pudimos comprobar los avisos de este navegador. Reintentá con conexión."

function back(request: NextRequest, care: boolean, message: string) {
  const url = new URL(`/login?${care ? "care=1&modo=ingresar&" : ""}error=${encodeURIComponent(message)}`, request.url)
  return NextResponse.redirect(url, { status: 303, headers: { "Cache-Control": "private, no-store" } })
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams
  const care = params.get("care") === "1"
  const code = params.get("code")
  if (!code) {
    const reason = `${params.get("error_code") ?? ""} ${params.get("error_description") ?? ""}`
    return back(request, care, /signup_disabled|signups not allowed/i.test(reason) ? NOT_INVITED : FAILED)
  }
  const supabase = await createClient()
  const { data, error } = await supabase.auth.exchangeCodeForSession(code)
  if (error || !data.user) return back(request, care, /signup|not allowed/i.test(error?.message ?? "") ? NOT_INVITED : FAILED)
  try {
    await unbindBrowser(data.user.id)
  } catch {
    await supabase.auth.signOut({ scope: "local" })
    return back(request, care, DEVICE)
  }
  // Con la sesión ya abierta, si no se puede elegir el panel se vuelve a /login, donde el proxy lo elige de nuevo.
  const destination = await destinoTrasIngreso(supabase, data.user, params.get("next"), care ? "/login?care=1" : "/login")
  return new NextResponse(null, { status: 303, headers: { Location: destination, "Cache-Control": "private, no-store" } })
}
