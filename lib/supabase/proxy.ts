import { createServerClient } from "@supabase/ssr"
import { NextResponse, type NextRequest } from "next/server"
import { loginDestination } from "@/lib/care/destination"
import { careNoticeReturn } from "@/lib/care/contracts"
import {
  LOCALE_COOKIE,
  LOCALE_COOKIE_MAX_AGE,
  LOCALE_HEADER,
  LOCALE_PARAM,
  resolveLocale,
  toLocale,
  type AppLocale,
} from "@/lib/i18n/config"
import { proxyCopy } from "@/lib/i18n/proxy-copy"

// Sin sesión y sin idioma elegido, decide el navegador (pedido del usuario, 16/11/2026), también en la landing.
// Encendido en Vercel; apagado en local para que las pruebas en español no dependan del navegador de la máquina.
// I18N_ACCEPT_LANGUAGE=1 o =0 lo fuerza. Los buscadores no mandan Accept-Language: siguen viendo el español.
const NEGOTIATE =
  process.env.I18N_ACCEPT_LANGUAGE === "1" || (process.env.I18N_ACCEPT_LANGUAGE !== "0" && process.env.VERCEL === "1")

// La cabecera interna la fija siempre el proxy; la que mande el cliente se descarta.
function withLocale(request: NextRequest, locale: AppLocale | null) {
  const headers = new Headers(request.headers)
  if (locale) headers.set(LOCALE_HEADER, locale)
  else headers.delete(LOCALE_HEADER)
  return NextResponse.next({ request: { headers } })
}
function rememberLocale(response: NextResponse, request: NextRequest, locale: AppLocale) {
  if (request.cookies.get(LOCALE_COOKIE)?.value === locale) return response
  response.cookies.set(LOCALE_COOKIE, locale, {
    path: "/",
    maxAge: LOCALE_COOKIE_MAX_AGE,
    sameSite: "lax",
    secure: request.nextUrl.protocol === "https:",
  })
  return response
}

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
  if (["/care-sw.js", "/care.webmanifest", "/medico.webmanifest", "/care.en.webmanifest", "/medico.en.webmanifest", "/robots.txt", "/sitemap.xml", "/api/care/reminder-worker"].includes(request.nextUrl.pathname)) return withLocale(request, null)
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
  const param = request.nextUrl.searchParams.get(LOCALE_PARAM)
  const locale = resolveLocale({
    signedIn: Boolean(user),
    account: user?.app_metadata?.ui_locale,
    param,
    cookie: request.cookies.get(LOCALE_COOKIE)?.value,
    acceptLanguage: request.headers.get("accept-language"),
    allowNegotiation: NEGOTIATE,
  })
  // Recordar el idioma solo cuando lo eligió alguien: la cuenta o un enlace con ?lang= (correo de invitación).
  const chosen = Boolean(user ? toLocale(user.app_metadata?.ui_locale) : toLocale(param))
  const copy = proxyCopy(locale)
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
        { error: copy.sessionUnverified },
        { status: 503, headers: { "Cache-Control": "private, no-store" } },
      )
    }
    if (path.startsWith("/api/admin/care"))
      return NextResponse.json(
        { error: copy.unavailable },
        { status: 404, headers: { "Cache-Control": "private, no-store" } },
      )
    if (path.startsWith("/api")) {
      return NextResponse.json({ error: copy.unauthenticated }, { status: 401 })
    }
    const url = request.nextUrl.clone()
    url.pathname = "/login"
    const notice = careNoticeReturn(path)
    url.search = notice ? `?care=1&next=${encodeURIComponent(notice)}` : path.startsWith("/cuidado") ? "?care=1" : ""
    const response = NextResponse.redirect(url)
    return chosen ? rememberLocale(response, request, locale) : response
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
      return new NextResponse(copy.accountUnverified, {
        status: 503,
        headers: { "Cache-Control": "private, no-store", "Content-Type": "text/plain; charset=utf-8" },
      })
    }
    url.search = ""
    const response = NextResponse.redirect(url)
    supabaseResponse.cookies.getAll().forEach((cookie) => response.cookies.set(cookie))
    response.headers.set("Cache-Control", "private, no-store")
    return chosen ? rememberLocale(response, request, locale) : response
  }

  // Devolver SIEMPRE las cookies de supabaseResponse para mantener sincronizada la sesión entre browser y
  // server. La respuesta se rehace para sumar la cabecera de idioma; setAll ya actualizó request.cookies.
  const response = withLocale(request, locale)
  supabaseResponse.cookies.getAll().forEach((cookie) => response.cookies.set(cookie))
  return chosen ? rememberLocale(response, request, locale) : response
}
