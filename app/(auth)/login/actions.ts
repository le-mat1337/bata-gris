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
const SIGNUP_ERROR = "No se pudo crear la cuenta. Verificá el email y usá una contraseña de al menos 8 caracteres."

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

export async function signUp(formData: FormData) {
  const parsed = parseCredentials(formData)
  if (!parsed.success) {
    redirect(`/login?error=${encodeURIComponent(SIGNUP_ERROR)}`)
  }

  const supabase = await createClient()
  const { data, error } = await supabase.auth.signUp(parsed.data)

  if (error) {
    redirect(`/login?error=${encodeURIComponent(SIGNUP_ERROR)}`)
  }

  // Si el proyecto exige confirmación por email, no hay sesión todavía.
  if (!data.session) {
    redirect("/login?message=Revisá tu email para confirmar la cuenta antes de iniciar sesión.")
  }

  // Con sesión activa, el siguiente paso es completar el perfil médico.
  redirect("/profile")
}
