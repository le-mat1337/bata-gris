import { createServerClient } from "@supabase/ssr"
import { NextResponse, type NextRequest } from "next/server"

/**
 * Refresca la sesión de Supabase en cada request (patrón oficial de
 * @supabase/ssr para App Router) y aplica las redirecciones de auth:
 *
 * - sin sesión y ruta privada → /login
 * - sin sesión y ruta /api/* → 401 JSON (las API no redirigen a HTML;
 *   además cada handler vuelve a chequear sesión por su cuenta)
 * - con sesión visitando /login → /
 *
 * La identidad SIEMPRE sale de las cookies de sesión; acá nunca se usa
 * el service role ni se confía en parámetros del cliente.
 */
export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options),
          )
        },
      },
    },
  )

  // IMPORTANTE: no ejecutar lógica entre createServerClient y auth.getUser():
  // puede provocar deslogueos aleatorios (ver docs de @supabase/ssr).
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const path = request.nextUrl.pathname
  // /invite/<token> y /reset-password/<token> son públicos: el médico aún no
  // tiene sesión (o la perdió). La validez del token se chequea server-side.
  const isPublic =
    path.startsWith("/login") ||
    path.startsWith("/auth") ||
    path.startsWith("/invite") ||
    path.startsWith("/reset-password")

  if (!user && !isPublic) {
    if (path.startsWith("/api")) {
      return NextResponse.json({ error: "No autenticado" }, { status: 401 })
    }
    const url = request.nextUrl.clone()
    url.pathname = "/login"
    url.search = ""
    return NextResponse.redirect(url)
  }

  if (user && path.startsWith("/login")) {
    const url = request.nextUrl.clone()
    url.pathname = "/"
    url.search = ""
    return NextResponse.redirect(url)
  }

  // Devolver SIEMPRE supabaseResponse (con sus cookies) para mantener
  // sincronizada la sesión entre browser y server.
  return supabaseResponse
}
