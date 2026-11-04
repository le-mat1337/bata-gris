import { NextResponse, type NextRequest } from "next/server"
import type { EmailOtpType } from "@supabase/supabase-js"
import { createClient } from "@/lib/supabase/server"
import { destinoTrasIngreso } from "@/lib/care/destination"

/**
 * Destino del link de confirmación de email de Supabase Auth
 * (si el proyecto tiene confirmación activada). Verifica el token y
 * redirige a completar el perfil médico.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url)
  const tokenHash = searchParams.get("token_hash")
  const type = searchParams.get("type") as EmailOtpType | null

  if (tokenHash && type) {
    const supabase = await createClient()
    const { data, error } = await supabase.auth.verifyOtp({
      type,
      token_hash: tokenHash,
    })
    if (!error && data.user) {
      return new NextResponse(null, {
        status: 303,
        headers: {
          Location: await destinoTrasIngreso(supabase, data.user, searchParams.get("next"), "/login"),
          "Cache-Control": "private, no-store",
        },
      })
    }
  }

  return NextResponse.redirect(
    new URL(
      "/login?error=" + encodeURIComponent("No se pudo confirmar el email. Intentá de nuevo."),
      request.url,
    ),
  )
}
