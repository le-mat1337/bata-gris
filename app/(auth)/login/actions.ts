"use server"

import { redirect } from "next/navigation"
import { z } from "zod"
import { createClient } from "@/lib/supabase/server"

const credentialsSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
})

function parseCredentials(formData: FormData) {
  return credentialsSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  })
}

// Errores genéricos hacia el usuario: nunca detalles internos ni datos de la cuenta.
const GENERIC_ERROR = "Credenciales inválidas o error de autenticación. Verificá email y contraseña."

export async function signIn(formData: FormData) {
  const parsed = parseCredentials(formData)
  if (!parsed.success) {
    redirect(`/login?error=${encodeURIComponent(GENERIC_ERROR)}`)
  }

  const supabase = await createClient()
  const { error } = await supabase.auth.signInWithPassword(parsed.data)

  if (error) {
    redirect(`/login?error=${encodeURIComponent(GENERIC_ERROR)}`)
  }

  redirect("/")
}

// El registro público está DESHABILITADO (signup cerrado). El alta de médicos ocurre
// por invitación: el admin crea una invitación en /admin y el médico define su
// contraseña en /invite/<token>. Por eso ya no existe una server action `signUp`.
// El bloqueo es de defensa en profundidad: UI sin botón de alta + Supabase Auth con
// enable_signup = false (supabase/config.toml y proyecto cloud) + esta ausencia.
