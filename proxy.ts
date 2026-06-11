import type { NextRequest } from "next/server"
import { updateSession } from "@/lib/supabase/proxy"

/**
 * Proxy de Next.js 16 (ex middleware.ts): refresca la sesión Supabase y
 * protege las rutas privadas. Ver lib/supabase/proxy.ts.
 */
export async function proxy(request: NextRequest) {
  return await updateSession(request)
}

export const config = {
  // Todo salvo estáticos e imágenes. Las API routes también pasan por acá:
  // /api/* sin sesión responde 401 JSON (sin redirect HTML); los handlers
  // de /api/consultations vuelven a chequear sesión y perfil por su cuenta.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
}
