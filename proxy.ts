import type { NextRequest } from "next/server"
import { updateSession } from "@/lib/supabase/proxy"

/**
 * Proxy de Next.js 16 (ex middleware.ts): refresca la sesión Supabase y
 * protege las rutas privadas. Ver lib/supabase/proxy.ts.
 */
export async function proxy(request: NextRequest) {
  const response = await updateSession(request)
  if (
    /^\/(cuidado|admin\/cuidado|api\/(admin\/)?care|invite\/care|reset-password\/care)(\/|$)/.test(
      request.nextUrl.pathname,
    ) ||
    /^\/(api\/)?patients\/[^/]+\/care-summaries$/.test(request.nextUrl.pathname) ||
    /^\/(api\/)?consultations\/[^/]+\/care-deliveries$/.test(request.nextUrl.pathname) ||
    request.nextUrl.pathname === "/login"
  ) {
    response.headers.set("Cache-Control", "private, no-store")
    response.headers.set("Referrer-Policy", "no-referrer")
    response.headers.set("X-Robots-Tag", "noindex, nofollow")
  }
  // También cubre el 401 que termina en el proxy, antes de los handlers UX-04B.
  if (/^\/api\/consultations\/[^/]+\/(review|validate)$/.test(request.nextUrl.pathname))
    response.headers.set("Cache-Control", "private, no-store")
  return response
}

export const config = {
  // Todo salvo estáticos e imágenes. Las API routes también pasan por acá:
  // /api/* sin sesión responde 401 JSON (sin redirect HTML); los handlers
  // de /api/consultations vuelven a chequear sesión y perfil por su cuenta.
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ttf|woff2)$).*)",
  ],
}
