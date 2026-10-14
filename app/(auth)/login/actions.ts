"use server"

import { redirect } from "next/navigation"
import { z } from "zod"
import { createClient } from "@/lib/supabase/server"
import { careInviteReturn } from "@/lib/care/contracts"
import { loginDestination } from "@/lib/care/destination"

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

export async function signIn(formData: FormData) {
  const next = careInviteReturn(formData.get("next"))
  const suffix = `${next ? `&next=${encodeURIComponent(next)}` : ""}${formData.get("care") === "1" ? "&care=1" : ""}`
  const parsed = parseCredentials(formData)
  if (!parsed.success) {
    redirect(`/login?error=${encodeURIComponent(GENERIC_ERROR)}${suffix}`)
  }

  const supabase = await createClient()
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data)

  if (error) {
    redirect(`/login?error=${encodeURIComponent(GENERIC_ERROR)}${suffix}`)
  }

  redirect(await loginDestination(supabase, data.user!, next))
}

// El registro público está DESHABILITADO (signup cerrado). El alta de médicos ocurre
// por invitación: el admin crea una invitación en /admin y el médico define su
// contraseña en /invite/<token>. Por eso ya no existe una server action `signUp`.
// El bloqueo es de defensa en profundidad: UI sin botón de alta + Supabase Auth con
// enable_signup = false (supabase/config.toml y proyecto cloud) + esta ausencia.
