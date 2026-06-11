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
  // /api/* sin sesión redirige a /login (defensa mínima hasta que la Sesión 4
  // reescriba los handlers con chequeo de sesión propio).
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
}
