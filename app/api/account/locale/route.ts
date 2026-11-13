import { z } from "zod"
import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { apiError } from "@/lib/care/server"
import { LOCALE_COOKIE, LOCALE_COOKIE_MAX_AGE, LOCALES } from "@/lib/i18n/config"

const body = z.object({ locale: z.enum(LOCALES) }).strict()

// Idioma de la interfaz de la propia cuenta (ADR-042). Guarda la preferencia (que el proxy lee de app_metadata),
// sincroniza la voz del cuidado y deja la cookie para las pantallas públicas del mismo navegador.
export async function PUT(request: Request) {
  const client = await createClient()
  const {
    data: { user },
  } = await client.auth.getUser()
  if (!user) return apiError(401, "common.language.errors.signIn")
  const parsed = body.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return apiError(400, "common.language.errors.invalid")
  const { data, error } = await client.rpc("account_locale", { p_locale: parsed.data.locale })
  if (error || !data || data.locale !== parsed.data.locale) return apiError(503, "common.language.errors.save")
  const response = NextResponse.json({ locale: parsed.data.locale }, { headers: { "Cache-Control": "private, no-store" } })
  response.cookies.set(LOCALE_COOKIE, parsed.data.locale, {
    path: "/",
    maxAge: LOCALE_COOKIE_MAX_AGE,
    sameSite: "lax",
    secure: new URL(request.url).protocol === "https:",
  })
  return response
}
