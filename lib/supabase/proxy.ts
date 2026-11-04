import { createServerClient } from "@supabase/ssr"
import { NextResponse, type NextRequest } from "next/server"
import { loginDestination } from "@/lib/care/destination"
import { careNoticeReturn } from "@/lib/care/contracts"

/**
 * Refresca la sesión de Supabase en cada request (patrón oficial de
 * @supabase/ssr para App Router) y aplica las redirecciones de auth:
 *
 * - sin sesión y ruta privada → /login
 * - sin sesión y ruta /api/* → 401 JSON (las API no redirigen a HTML;
 *   además cada handler vuelve a chequear sesión por su cuenta)
 * - con sesión visitando /login o la landing de / → su panel (loginDestination)
 *
 * La identidad SIEMPRE sale de las cookies de sesión; acá nunca se usa
 * el service role ni se confía en parámetros del cliente.
 */
export async function updateSession(request: NextRequest) {
  // Exact static resources; the worker route authenticates its own dedicated credential.
  if (["/care-sw.js", "/care.webmanifest", "/medico.webmanifest", "/robots.txt", "/sitemap.xml", "/api/care/reminder-worker"].includes(request.nextUrl.pathname)) return NextResponse.next({ request })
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
    error: authError,
  } = await supabase.auth.getUser()

  const path = request.nextUrl.pathname
  // /invite/<token> y /reset-password/<token> son públicos: el médico aún no
  // tiene sesión (o la perdió). La validez del token se chequea server-side.
  const isPublic =
    path.startsWith("/login") ||
    path.startsWith("/auth") ||
    path.startsWith("/invite") ||
    path.startsWith("/reset-password") ||
    path === "/privacidad" ||
    // Landing pública (fase B, ADR-036). Igualdad exacta: el resto sigue privado.
    path === "/"

  if (!user && !isPublic) {
    if (authError && (!authError.status || authError.status >= 500)) {
      return NextResponse.json(
        { error: "No pudimos comprobar la sesión. Reintentá." },
        { status: 503, headers: { "Cache-Control": "private, no-store" } },
      )
    }
    if (path.startsWith("/api/admin/care"))
      return NextResponse.json(
        { error: "No disponible" },
        { status: 404, headers: { "Cache-Control": "private, no-store" } },
      )
    if (path.startsWith("/api")) {
      return NextResponse.json({ error: "No autenticado" }, { status: 401 })
    }
    const url = request.nextUrl.clone()
    url.pathname = "/login"
    const notice = careNoticeReturn(path)
    url.search = notice ? `?care=1&next=${encodeURIComponent(notice)}` : path.startsWith("/cuidado") ? "?care=1" : ""
    return NextResponse.redirect(url)
  }

  if (user && (path.startsWith("/login") || path === "/")) {
    const url = request.nextUrl.clone()
    try {
      url.pathname = await loginDestination(
        supabase,
        user,
        request.nextUrl.searchParams.get("next"),
      )
    } catch (e) {
      // Sin datos de la persona: qué consulta falló y por qué (lib/care/destination.ts).
      console.error("[proxy] no se pudo elegir el panel", JSON.stringify((e as Error).cause ?? (e as Error).message))
      return new NextResponse("No pudimos comprobar tu cuenta. Reintentá.", {
        status: 503,
        headers: { "Cache-Control": "private, no-store" },
      })
    }
    url.search = ""
    const response = NextResponse.redirect(url)
    supabaseResponse.cookies.getAll().forEach((cookie) => response.cookies.set(cookie))
    response.headers.set("Cache-Control", "private, no-store")
    return response
  }

  // Devolver SIEMPRE supabaseResponse (con sus cookies) para mantener
  // sincronizada la sesión entre browser y server.
  return supabaseResponse
}
