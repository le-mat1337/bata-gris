import "server-only"
import { getCurrentUser, isCurrentUserAdmin } from "@/lib/admin/auth"
import { createAdminClient } from "@/lib/supabase/admin"
import { generateInviteToken, hashInviteToken } from "@/lib/admin/tokens"
import { careCommandSchema, careSearchSchema, type CareAdminDetail, type CareCommand } from "./contracts"
import { appUrl } from "@/lib/auth/app-url"
import { sendMail } from "@/lib/mail/send"
import { careAccountInviteMail, careInviteMail, careResetMail } from "@/lib/mail/templates"
import { CareError } from "./server"

export async function careAdministrator() {
  const user = await getCurrentUser()
  if (!user || !(await isCurrentUserAdmin())) throw new CareError(404, "No disponible")
  return { actor: user.id, client: createAdminClient() }
}
export async function searchCarePatients(input: unknown) {
  const { client } = await careAdministrator()
  const parsed = careSearchSchema.safeParse(input)
  if (!parsed.success)
    throw new CareError(400, "Revisá el hospital y la búsqueda (hasta 100 caracteres).")
  const { data, error } = await client.rpc("care_admin_search", {
    p_hospital: parsed.data.hospitalId,
    p_query: parsed.data.query,
    p_cursor: parsed.data.cursor,
  })
  if (error) throw new CareError(503, "No pudimos buscar las fichas. Reintentá.")
  return data
}
export async function carePatientAccess(patientId: string): Promise<CareAdminDetail> {
  const { client } = await careAdministrator()
  const [patient, circle] = await Promise.all([
    client
      .from("patients")
      .select("id,hospital_id,full_name,dni,document_type,document_country,birth_date")
      .eq("id", patientId)
      .maybeSingle(),
    client.from("care_circles").select("id").eq("patient_id", patientId).maybeSingle(),
  ])
  if (patient.error || circle.error) throw new CareError(503, "No pudimos comprobar la ficha.")
  if (!patient.data) throw new CareError(404, "Ficha no disponible")
  if (!circle.data)
    return {
      patient: patient.data,
      invitations: [],
      memberships: [],
      resets: [],
    }
  const [invites, memberships] = await Promise.all([
    client
      .from("care_invitations")
      .select(
        "id,email,name,role,relationship,authorized_by,authorization_reference,identity_verified,created_by,created_at,expires_at,status,invited_by_membership",
      )
      .eq("circle_id", circle.data.id)
      .order("created_at", { ascending: false }),
    client
      .from("care_memberships")
      .select("id,user_id,role,created_at,revoked_at,revoked_by,invitation_id")
      .eq("circle_id", circle.data.id)
      .order("created_at", { ascending: false }),
  ])
  if (invites.error || memberships.error)
    throw new CareError(503, "No pudimos comprobar los vínculos.")
  const ids = [...new Set(memberships.data.map((m) => m.user_id))]
  if (!ids.length)
    return {
      patient: patient.data,
      invitations: invites.data.map((i) => ({ ...effectiveInvite(i), invitedByName: null })),
      memberships: [],
      resets: [],
    }
  const [profiles, staff, resets] = await Promise.all([
    client.from("care_profiles").select("user_id,name").in("user_id", ids),
    client.from("staff_profiles").select("user_id").in("user_id", ids),
    client
      .from("care_password_resets")
      .select("id,user_id,status,expires_at,created_at")
      .in("user_id", ids)
      .order("created_at", { ascending: false }),
  ])
  if (profiles.error || staff.error || resets.error)
    throw new CareError(503, "No pudimos comprobar las cuentas.")
  // CU-10: las invitaciones creadas desde el círculo muestran quién invitó.
  const memberName = (membershipId: string | null) => {
    const m = membershipId ? memberships.data.find((x) => x.id === membershipId) : null
    return m ? (profiles.data.find((p) => p.user_id === m.user_id)?.name ?? "Integrante") : null
  }
  return {
    patient: patient.data,
    invitations: invites.data.map((i) => ({ ...effectiveInvite(i), invitedByName: memberName(i.invited_by_membership) })),
    memberships: memberships.data.map((m) => ({
      ...m,
      invitationEmail: invites.data.find((i) => i.id === m.invitation_id)?.email ?? "No disponible",
      name: profiles.data.find((p) => p.user_id === m.user_id)?.name ?? "Cuenta de cuidado",
      hasStaffAccess: staff.data.some((s) => s.user_id === m.user_id),
    })),
    resets: resets.data.map(effectiveInvite),
  }
}
function effectiveInvite<T extends { status: string; expires_at: string }>(i: T): T {
  return {
    ...i,
    status: i.status === "pending" && Date.parse(i.expires_at) <= Date.now() ? "expired" : i.status,
  }
}
const messages: Record<string, string> = {
  pending_invitation:
    "Ya hay una invitación pendiente para ese correo o titular. Revisala o revocala antes de crear otra.",
  active_membership: "Ya existe un vínculo activo para esa cuenta o un titular de la ficha.",
  operation_conflict: "Ese ID de operación corresponde a otro pedido.",
  already_accepted: "La invitación ya fue aceptada. Para retirar el acceso, revocá el vínculo.",
  pending_reset: "Hay una recuperación pendiente o en proceso. Revocala antes de crear otra.",
  reset_finished: "La recuperación ya terminó y no puede revocarse.",
  active_account: "Esa persona ya tiene cuenta en el portal de cuidado.",
}
export async function executeCareCommand(input: unknown) {
  const { actor, client } = await careAdministrator()
  const parsed = careCommandSchema.safeParse(input)
  if (!parsed.success) throw new CareError(400, "Revisá los datos y la autorización requerida.")
  const command = parsed.data
  if (command.kind === "invite_account" || command.kind === "revoke_account_invitation") return accountCommand(actor, client, command)
  const token =
    command.kind === "invite" || command.kind === "create_reset" ? generateInviteToken() : null
  const { data, error } = await client.rpc("care_admin_command", {
    p_actor: actor,
    p_command: command,
    p_token_hash: token ? hashInviteToken(token) : null,
  })
  if (error || !data)
    throw new CareError(
      503,
      "No pudimos confirmar la operación. Comprobá el resultado con el mismo pedido.",
    )
  if (data.status !== 200)
    throw new CareError(
      data.status,
      messages[data.code] ?? "Acceso no disponible. Comprobá la ficha, la cuenta y el hospital.",
    )
  const link =
    token && !data.replayed ? `${command.kind === "invite" ? "/invite/care/" : "/reset-password/care/"}${token}` : null
  return { ...data, link, mailSent: link && token ? await mailCareLink(client, command, link, hashInviteToken(token)) : false }
}

/** Invitación al portal sin ficha (ADR-034): mismo enlace /invite/care/<token>, otra tabla. */
async function accountCommand(
  actor: string,
  client: ReturnType<typeof createAdminClient>,
  command: Extract<CareCommand, { kind: "invite_account" | "revoke_account_invitation" }>,
) {
  if (command.kind === "revoke_account_invitation") {
    const { data, error } = await client.rpc("care_account_revoke", { p_actor: actor, p_id: command.invitationId })
    if (error || !data) throw new CareError(503, "No pudimos confirmar la operación. Comprobá el resultado.")
    if (data.status !== 200) throw new CareError(data.status, messages[data.code] ?? "Invitación no disponible.")
    return { status: 200, link: null, mailSent: false }
  }
  const token = generateInviteToken()
  const { data, error } = await client.rpc("care_account_invite", {
    p_actor: actor,
    p_email: command.email,
    p_name: command.name,
    p_token_hash: hashInviteToken(token),
    p_replace: command.replace,
  })
  if (error || !data) throw new CareError(503, "No pudimos confirmar la operación. Revisá la lista antes de reintentar.")
  if (data.status !== 200) throw new CareError(data.status, messages[data.code] ?? "Revisá el mail y el nombre.")
  const path = `/invite/care/${token}`
  let mailSent = false
  try {
    const mail = careAccountInviteMail({ name: command.name, link: await appUrl(path), expiresAt: data.expiresAt })
    mailSent = (await sendMail(command.email, mail)).ok
  } catch {
    /* El enlace se muestra igual para compartirlo. */
  }
  return { status: 200, link: path, mailSent, expiresAt: data.expiresAt as string }
}

/** Manda por mail el enlace recién creado (ADR-034). Un fallo no deshace la operación: el enlace se muestra igual. */
async function mailCareLink(client: ReturnType<typeof createAdminClient>, command: CareCommand, path: string, hash: string) {
  try {
    const link = await appUrl(path)
    if (command.kind === "invite") {
      const row = await client.from("care_invitations").select("expires_at").eq("token_hash", hash).single()
      if (row.error) return false
      const mail = careInviteMail({ name: command.input.name, link, expiresAt: row.data.expires_at, inviter: null })
      return (await sendMail(command.input.email, mail)).ok
    }
    if (command.kind !== "create_reset") return false
    const [row, account, profile] = await Promise.all([
      client.from("care_password_resets").select("expires_at").eq("token_hash", hash).single(),
      client.auth.admin.getUserById(command.userId),
      client.from("care_profiles").select("name").eq("user_id", command.userId).single(),
    ])
    const email = account.data.user?.email
    if (row.error || profile.error || !email) return false
    return (await sendMail(email, careResetMail({ name: profile.data.name, link, expiresAt: row.data.expires_at }))).ok
  } catch {
    return false
  }
}
