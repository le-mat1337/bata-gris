"use server"

import { staffSession } from "@/lib/scheduling/session"
import { redirect } from "next/navigation"
import { getTranslations } from "next-intl/server"
import { z } from "zod"
import { createClient } from "@/lib/supabase/server"
import { requireAdmin } from "@/lib/admin/auth"
import { createAdminClient } from "@/lib/supabase/admin"
import type { ProfileFormState, ProfileValues } from "./form-state"

// Los mensajes son claves de profile.errors (ADR-042): la acción los devuelve ya traducidos con el idioma del pedido.
const nameSchema = z.string().trim().min(2, "name").max(120, "name")
const profileSchema = z.object({
  name: nameSchema,
  license_number: z.string().trim().min(2, "license").max(40, "license"),
})
type ProfileError = "name" | "license" | "generic" | "noProfile"
type ProfileT = (key: ProfileError) => string

const fieldErrors = (error: z.ZodError, t: ProfileT) =>
  Object.fromEntries(
    error.issues.map((issue) => [issue.path[0], t(issue.path[0] === "license_number" ? "license" : "name")]),
  ) as ProfileFormState["fieldErrors"]

/**
 * Actualiza el perfil del médico en `doctors` (o el nombre de la secretaría). La identidad
 * (id, email) sale SIEMPRE de la sesión; el cliente solo aporta nombre y matrícula.
 * Los errores vuelven en el estado del formulario, nunca por la dirección.
 *
 * Defensa en profundidad con el signup cerrado: este endpoint solo ACTUALIZA un
 * perfil que ya existe (creado al aceptar la invitación). No deja que un usuario
 * autenticado sin invitación se cree libremente un perfil médico. Única excepción:
 * un admin puede crear el suyo (caso bootstrap/demo).
 */
export async function saveProfile(_prev: ProfileFormState, formData: FormData): Promise<ProfileFormState> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    redirect("/login")
  }

  const [staff, translate] = await Promise.all([staffSession(), getTranslations("profile.errors")])
  const t: ProfileT = (key) => translate(key)
  if (staff.staff?.role === "secretary") {
    const name = nameSchema.safeParse(formData.get("name"))
    if (!name.success) return { status: "error", fieldErrors: { name: t("name") } }
    const result = await supabase.rpc("secretary_profile_name", { p_name: name.data })
    if (result.error) return { status: "error", message: t("generic") }
    return { status: "saved", values: { name: name.data, license_number: "" }, savedAt: Date.now() }
  }
  const parsed = profileSchema.safeParse({
    name: formData.get("name"),
    license_number: formData.get("license_number"),
  })

  if (!parsed.success) {
    return { status: "error", fieldErrors: fieldErrors(parsed.error, t) }
  }

  // ¿Ya existe el perfil? Solo se permite crear uno nuevo si el usuario es admin.
  const { data: existing, error: lookupError } = await supabase
    .from("doctors")
    .select("id,license_number")
    .eq("id", user.id)
    .maybeSingle()

  if (lookupError) {
    return { status: "error", message: t("generic") }
  }

  const changes: ProfileValues = {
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
        if (!user.email) return { error: { code: "no_email" } }
        return createAdminClient().from("doctors").insert({ id: user.id, email: user.email, ...changes })
      })()

  if (error) {
    // Sin detalles internos al cliente; sin PHI ni datos del perfil en logs.
    console.error("Error guardando perfil de médico:", error.code)
    return { status: "error", message: error.code === "no_email" ? t("noProfile") : t("generic") }
  }

  // Primer ingreso (sin matrícula previa): continúa a la app. Edición: se queda en el perfil.
  if (!existing?.license_number) redirect("/inicio")
  return { status: "saved", values: changes, savedAt: Date.now() }
}
