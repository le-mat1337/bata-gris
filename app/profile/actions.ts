"use server"

import { staffSession } from "@/lib/scheduling/session"
import { redirect } from "next/navigation"
import { z } from "zod"
import { createClient } from "@/lib/supabase/server"
import { requireAdmin } from "@/lib/admin/auth"
import { createAdminClient } from "@/lib/supabase/admin"

const profileSchema = z.object({
  name: z.string().trim().min(2).max(120),
  license_number: z.string().trim().min(2).max(40),
})

const GENERIC_ERROR = "No se pudo guardar el perfil. Verificá nombre y matrícula e intentá de nuevo."
const NO_PROFILE_ERROR = "Tu cuenta no tiene perfil médico asignado. Contactá al administrador."

/**
 * Actualiza el perfil del médico en `doctors`. La identidad (id, email) sale
 * SIEMPRE de la sesión; el cliente solo aporta nombre y matrícula.
 *
 * Defensa en profundidad con el signup cerrado: este endpoint solo ACTUALIZA un
 * perfil que ya existe (creado al aceptar la invitación). No deja que un usuario
 * autenticado sin invitación se cree libremente un perfil médico. Única excepción:
 * un admin puede crear el suyo (caso bootstrap/demo).
 */
export async function saveProfile(formData: FormData) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    redirect("/login")
  }

  const staff = await staffSession()
  if (staff.staff?.role === "secretary") {
    const name = z.string().trim().min(2).max(120).safeParse(formData.get("name"))
    if (!name.success) redirect("/profile?error=Nombre inválido")
    const result = await supabase.rpc("secretary_profile_name", { p_name: name.data })
    if (result.error) redirect("/profile?error=No se pudo guardar")
    redirect("/")
  }
  const parsed = profileSchema.safeParse({
    name: formData.get("name"),
    license_number: formData.get("license_number"),
  })

  if (!parsed.success) {
    redirect(`/profile?error=${encodeURIComponent(GENERIC_ERROR)}`)
  }

  // ¿Ya existe el perfil? Solo se permite crear uno nuevo si el usuario es admin.
  const { data: existing, error: lookupError } = await supabase
    .from("doctors")
    .select("id")
    .eq("id", user.id)
    .maybeSingle()

  if (lookupError) {
    redirect(`/profile?error=${encodeURIComponent(GENERIC_ERROR)}`)
  }

  const changes = {
    name: parsed.data.name,
    license_number: parsed.data.license_number,
  }
  // Los permisos del médico solo habilitan UPDATE de estas dos columnas.
  // Un upsert también exige INSERT y permisos sobre id/email, que no corresponden.
  const { error } = existing
    ? await supabase.from("doctors").update(changes).eq("id", user.id).select("id").single()
    : await (async () => {
        // Bootstrap administrativo: nunca concede INSERT a médicos sin perfil.
        await requireAdmin()
        if (!user.email) redirect(`/profile?error=${encodeURIComponent(NO_PROFILE_ERROR)}`)
        return createAdminClient().from("doctors").insert({ id: user.id, email: user.email, ...changes })
      })()

  if (error) {
    // Sin detalles internos al cliente; sin PHI ni datos del perfil en logs.
    console.error("Error guardando perfil de médico:", error.code)
    redirect(`/profile?error=${encodeURIComponent(GENERIC_ERROR)}`)
  }

  redirect("/")
}
