"use server"
import { redirect } from "next/navigation"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { carePasswordSchema } from "@/lib/care/contracts"
import { PASSWORD_MAX_BYTES, PASSWORD_MIN_LENGTH } from "@/lib/auth/password-policy"
import { careInvitation, acceptCareInvitation } from "@/lib/care/invitations"
import { provisionCareAccount } from "@/lib/care/provisioning"
import type { CareFormState } from "@/components/care/password-form"

export async function createCareAccount(
  token: string,
  _state: CareFormState,
  form: FormData,
): Promise<CareFormState> {
  const parsed = carePasswordSchema.safeParse({
    password: form.get("password"),
    confirmation: form.get("confirmation"),
  })
  if (!parsed.success)
    return {
      message: `Usá de ${PASSWORD_MIN_LENGTH} a ${PASSWORD_MAX_BYTES} caracteres (los acentos, la ñ y los emojis ocupan más) y confirmá la misma contraseña.`,
    }
  const client = await createClient()
  const {
    data: { user },
  } = await client.auth.getUser()
  if (user)
    return {
      message:
        "Ya hay una sesión abierta. Volvé a abrir el enlace para aceptar con esa cuenta o cerrar sesión.",
    }
  let accepted = false
  try {
    const invitation = await careInvitation(token)
    if (!invitation || invitation.status !== "pending")
      return {
        message: "Enlace no disponible. Pedí uno nuevo a administración.",
      }
    const result = await provisionCareAccount({
      create: async () => {
        const { data, error } = await createAdminClient().auth.admin.createUser({
          email: invitation.email,
          password: parsed.data.password,
          email_confirm: true,
        })
        return { id: data.user?.id ?? null, error }
      },
      accept: (id) => acceptCareInvitation(token, id),
    })
    if (result === "accepted") {
      const login = await client.auth.signInWithPassword({
        email: invitation.email,
        password: parsed.data.password,
      })
      accepted = !login.error
    }
  } catch {
    /* A lost response never authorizes deleting or replacing an account. */
  }
  if (accepted) redirect("/cuidado/perfil?nuevo=1")
  return {
    message:
      "No pudimos completar el alta. Si ya tenés cuenta, ingresá con tu contraseña y aceptá desde este mismo enlace. Si acabás de crearla, probá la contraseña que elegiste.",
  }
}
export async function acceptCareAccount(
  token: string,
  _state: CareFormState,
  _form: FormData,
): Promise<CareFormState> {
  void _state
  void _form
  const client = await createClient()
  const {
    data: { user },
  } = await client.auth.getUser()
  if (!user) return { message: "Ingresá con tu cuenta para aceptar la invitación." }
  let accepted = false
  try {
    accepted = await acceptCareInvitation(token, user.id)
  } catch {
    return {
      message:
        "No pudimos confirmar la aceptación. Reintentá con este enlace; tus accesos anteriores se conservan.",
    }
  }
  if (accepted) {
    // A returning account (reinvited after a revocation) already did the profile onboarding.
    const { data } = await client.rpc("care_personal_profile_read")
    redirect((data as { version?: number } | null)?.version ? "/cuidado" : "/cuidado/perfil?nuevo=1")
  }
  return {
    message:
      "No se pudo aceptar con esta cuenta. Comprobá el correo destinatario o contactá a administración.",
  }
}
