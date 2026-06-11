"use server"

import { redirect } from "next/navigation"
import { z } from "zod"
import { createClient } from "@/lib/supabase/server"

const profileSchema = z.object({
  name: z.string().trim().min(2).max(120),
  license_number: z.string().trim().min(2).max(40),
})

const GENERIC_ERROR = "No se pudo guardar el perfil. Verificá nombre y matrícula e intentá de nuevo."

/**
 * Crea/actualiza el perfil del médico en `doctors`. La identidad (id, email)
 * sale SIEMPRE de la sesión; el cliente solo aporta nombre y matrícula.
 */
export async function saveProfile(formData: FormData) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    redirect("/login")
  }

  const parsed = profileSchema.safeParse({
    name: formData.get("name"),
    license_number: formData.get("license_number"),
  })

  if (!parsed.success) {
    redirect(`/profile?error=${encodeURIComponent(GENERIC_ERROR)}`)
  }

  const { error } = await supabase.from("doctors").upsert({
    id: user.id, // ownership: siempre el usuario autenticado
    email: user.email,
    name: parsed.data.name,
    license_number: parsed.data.license_number,
  })

  if (error) {
    // Sin detalles internos al cliente; sin PHI ni datos del perfil en logs.
    console.error("Error guardando perfil de médico:", error.code)
    redirect(`/profile?error=${encodeURIComponent(GENERIC_ERROR)}`)
  }

  redirect("/")
}
