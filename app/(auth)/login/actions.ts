"use server"

import { redirect } from "next/navigation"
import { z } from "zod"
import { createClient } from "@/lib/supabase/server"
import { careLoginReturn } from "@/lib/care/contracts"
import { loginDestination } from "@/lib/care/destination"
import { unbindBrowser } from "@/lib/care/reminder-server"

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

// Errores genéricos hacia el usuario: nunca detalles internos ni datos de la cuenta.
const GENERIC_ERROR =
  "Credenciales inválidas o error de autenticación. Verificá email y contraseña."

const DEVICE_ERROR = "No pudimos comprobar los avisos de este navegador. Reintentá con conexión."

type Attempt = { ok: true; destination: string } | { ok: false; reason: "credentials" | "device" }

async function attempt(formData: FormData, next: unknown): Promise<Attempt> {
  const parsed = parseCredentials(formData)
  if (!parsed.success) return { ok: false, reason: "credentials" }

  const supabase = await createClient()
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data)
  if (error) return { ok: false, reason: "credentials" }

  try { await unbindBrowser(data.user!.id) } catch {
    await supabase.auth.signOut({scope:"local"})
    return { ok: false, reason: "device" }
  }
  return { ok: true, destination: await loginDestination(supabase, data.user!, next) }
}

// Ingreso del portal de cuidado: errores por la dirección (se rediseña en L6).
export async function signIn(formData: FormData) {
  const next = careLoginReturn(formData.get("next"))
  const suffix = `${next ? `&next=${encodeURIComponent(next)}` : ""}${formData.get("care") === "1" ? "&care=1" : ""}`
  const result = await attempt(formData, next)
  if (!result.ok)
    redirect(`/login?error=${encodeURIComponent(result.reason === "device" ? DEVICE_ERROR : GENERIC_ERROR)}${suffix}`)
  redirect(result.destination)
}

export type StaffSignInState = { error?: "credentials" | "device"; attempt?: number }

// Ingreso profesional (mockup 02): responde sin recargar, así el email queda escrito y
// nunca pasa por la dirección. Un único mensaje: no revela si la cuenta existe.
export async function signInStaff(prev: StaffSignInState, formData: FormData): Promise<StaffSignInState> {
  const result = await attempt(formData, null)
  if (!result.ok) return { error: result.reason, attempt: (prev.attempt ?? 0) + 1 }
  redirect(result.destination)
}

// El registro público está DESHABILITADO (signup cerrado). El alta de médicos ocurre
// por invitación: el admin crea una invitación en /admin y el médico define su
// contraseña en /invite/<token>. Por eso ya no existe una server action `signUp`.
// El bloqueo es de defensa en profundidad: UI sin botón de alta + Supabase Auth con
// enable_signup = false (supabase/config.toml y proyecto cloud) + esta ausencia.
