"use server"

import { redirect } from "next/navigation"
import { z } from "zod"
import { createClient } from "@/lib/supabase/server"
import { careLoginReturn } from "@/lib/care/contracts"
import { destinoTrasIngreso } from "@/lib/care/destination"
import { unbindBrowser } from "@/lib/care/reminder-server"
import { appUrl } from "@/lib/auth/app-url"
import type { LoginErrorCode } from "@/lib/auth/login-notice"

const credentialsSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(320),
  password: z.string().min(8).max(128),
})

function parseCredentials(formData: FormData) {
  return credentialsSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  })
}

type Attempt = { ok: true; destination: string } | { ok: false; reason: "credentials" | "device" }

async function attempt(formData: FormData, next: unknown, respaldo: string): Promise<Attempt> {
  const parsed = parseCredentials(formData)
  if (!parsed.success) return { ok: false, reason: "credentials" }

  const supabase = await createClient()
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data)
  if (error) return { ok: false, reason: "credentials" }

  try { await unbindBrowser(data.user!.id) } catch {
    await supabase.auth.signOut({scope:"local"})
    return { ok: false, reason: "device" }
  }
  return { ok: true, destination: await destinoTrasIngreso(supabase, data.user!, next, respaldo) }
}

export type StaffSignInState = { error?: "credentials" | "device"; attempt?: number }

// Ingreso del portal de cuidado (mockup 15): como el profesional, responde sin recargar y el error
// queda en la pantalla, nunca en la dirección. Conserva el retorno a una invitación o a un aviso.
export async function signInCare(prev: StaffSignInState, formData: FormData): Promise<StaffSignInState> {
  const result = await attempt(formData, careLoginReturn(formData.get("next")), "/login?care=1")
  if (!result.ok) return { error: result.reason, attempt: (prev.attempt ?? 0) + 1 }
  redirect(result.destination)
}

// Ingreso profesional (mockup 02): responde sin recargar, así el email queda escrito y
// nunca pasa por la dirección. Un único mensaje: no revela si la cuenta existe.
export async function signInStaff(prev: StaffSignInState, formData: FormData): Promise<StaffSignInState> {
  const result = await attempt(formData, null, "/login")
  if (!result.ok) return { error: result.reason, attempt: (prev.attempt ?? 0) + 1 }
  redirect(result.destination)
}

/**
 * «Continuar con Google» (ADR-034). Solo cuentas ya invitadas: con el alta cerrada, Supabase enlaza la
 * identidad de Google a la cuenta que tiene el mismo mail y rechaza el resto (signup_disabled). La vuelta
 * pasa por /auth/callback, que hace lo mismo que el ingreso con contraseña.
 */
export async function signInWithGoogle(formData: FormData) {
  if (process.env.GOOGLE_AUTH_ENABLED !== "1") redirect("/login")
  const care = formData.get("care") === "1"
  const next = careLoginReturn(formData.get("next"))
  const back = new URLSearchParams()
  if (care) back.set("care", "1")
  if (next) back.set("next", next)
  const supabase = await createClient()
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: await appUrl(`/auth/callback${back.size ? `?${back}` : ""}`), queryParams: { prompt: "select_account" } },
  })
  // El aviso viaja como código (lib/auth/login-notice.ts): la página de ingreso lo traduce.
  const code: LoginErrorCode = "google_open"
  if (error || !data.url) redirect(`/login?${care ? "care=1&modo=ingresar&" : ""}error=${code}`)
  redirect(data.url)
}

// El registro público está DESHABILITADO (signup cerrado). El alta de médicos ocurre
// por invitación: el admin crea una invitación en /admin y el médico define su
// contraseña en /invite/<token>. Por eso ya no existe una server action `signUp`.
// El bloqueo es de defensa en profundidad: UI sin botón de alta + Supabase Auth con
// enable_signup = false (supabase/config.toml y proyecto cloud) + esta ausencia.
