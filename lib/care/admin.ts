import "server-only"
import { getCurrentUser, isCurrentUserAdmin } from "@/lib/admin/auth"
import { createAdminClient } from "@/lib/supabase/admin"
import { generateInviteToken, hashInviteToken } from "@/lib/admin/tokens"
import { careCommandSchema, careSearchSchema, type CareAdminDetail, type CareCommand } from "./contracts"
import { appUrl } from "@/lib/auth/app-url"
import { sendMail } from "@/lib/mail/send"
import { careAccountInviteMail, careInviteMail, careResetMail } from "@/lib/mail/templates"
import { getLocale } from "next-intl/server"
import { accountLocaleOf } from "@/lib/auth/account-locale"
import { CareError } from "./server"
import type { MessageKey } from "@/lib/i18n/server"
import type { Translator } from "@/lib/i18n/types"

export async function careAdministrator() {
  const user = await getCurrentUser()
  if (!user || !(await isCurrentUserAdmin())) throw new CareError(404, "admin.errors.notAvailable")
  return { actor: user.id, client: createAdminClient() }
}
export async function searchCarePatients(input: unknown) {
  const { client } = await careAdministrator()
  const parsed = careSearchSchema.safeParse(input)
  if (!parsed.success)
    throw new CareError(400, "admin.errors.searchInvalid")
  const { data, error } = await client.rpc("care_admin_search", {
    p_hospital: parsed.data.hospitalId,
    p_query: parsed.data.query,
    p_cursor: parsed.data.cursor,
  })
  if (error) throw new CareError(503, "admin.errors.searchFailed")
  return data
}
/** Detalle de accesos de una ficha. `t` da los textos de respaldo (cuenta sin nombre, correo no disponible) en el idioma del pedido. */
export async function carePatientAccess(patientId: string, t: Translator<"admin">): Promise<CareAdminDetail> {
  const { client } = await careAdministrator()
  const [patient, circle] = await Promise.all([
    client
      .from("patients")
      .select("id,hospital_id,full_name,dni,document_type,document_country,birth_date")
      .eq("id", patientId)
      .maybeSingle(),
    client.from("care_circles").select("id").eq("patient_id", patientId).maybeSingle(),
  ])
  if (patient.error || circle.error) throw new CareError(503, "admin.errors.recordUnverified")
  if (!patient.data) throw new CareError(404, "admin.errors.recordUnavailable")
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
    throw new CareError(503, "admin.errors.membershipsUnverified")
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
    throw new CareError(503, "admin.errors.accountsUnverified")
  // CU-10: las invitaciones creadas desde el círculo muestran quién invitó.
  const memberName = (membershipId: string | null) => {
    const m = membershipId ? memberships.data.find((x) => x.id === membershipId) : null
    return m ? (profiles.data.find((p) => p.user_id === m.user_id)?.name ?? t("care.memberships.memberFallback")) : null
  }
  return {
    patient: patient.data,
    invitations: invites.data.map((i) => ({ ...effectiveInvite(i), invitedByName: memberName(i.invited_by_membership) })),
    memberships: memberships.data.map((m) => ({
      ...m,
      invitationEmail: invites.data.find((i) => i.id === m.invitation_id)?.email ?? t("care.memberships.emailUnavailable"),
      name: profiles.data.find((p) => p.user_id === m.user_id)?.name ?? t("care.memberships.accountFallback"),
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
// Código de la RPC → clave del mensaje; careFailure lo traduce con el idioma del pedido (ADR-042).
const messages: Record<string, MessageKey> = {
  pending_invitation: "admin.errors.codes.pendingInvitation",
  active_membership: "admin.errors.codes.activeMembership",
  operation_conflict: "admin.errors.codes.operationConflict",
  already_accepted: "admin.errors.codes.alreadyAccepted",
  pending_reset: "admin.errors.codes.pendingReset",
  reset_finished: "admin.errors.codes.resetFinished",
  active_account: "admin.errors.codes.activeAccount",
}
export async function executeCareCommand(input: unknown) {
  const { actor, client } = await careAdministrator()
  const parsed = careCommandSchema.safeParse(input)
  if (!parsed.success) throw new CareError(400, "admin.errors.commandInvalid")
  const command = parsed.data
  if (command.kind === "invite_account" || command.kind === "revoke_account_invitation") return accountCommand(actor, client, command)
  const token =
    command.kind === "invite" || command.kind === "create_reset" ? generateInviteToken() : null
  const { data, error } = await client.rpc("care_admin_command", {
    p_actor: actor,
    p_command: command,
    p_token_hash: token ? hashInviteToken(token) : null,
  })
  if (error || !data) throw new CareError(503, "admin.errors.commandUnconfirmed")
  if (data.status !== 200) throw new CareError(data.status, messages[data.code] ?? "admin.errors.accessUnavailable")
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
    if (error || !data) throw new CareError(503, "admin.errors.revokeUnconfirmed")
    if (data.status !== 200) throw new CareError(data.status, messages[data.code] ?? "admin.errors.invitationUnavailable")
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
  if (error || !data) throw new CareError(503, "admin.errors.unconfirmedCheckList")
  if (data.status !== 200) throw new CareError(data.status, messages[data.code] ?? "admin.errors.checkMailAndName")
  const path = `/invite/care/${token}`
  let mailSent = false
  try {
    const mail = careAccountInviteMail({ name: command.name, link: await appUrl(path), expiresAt: data.expiresAt, locale: await getLocale() })
    mailSent = (await sendMail(command.email, mail)).ok
  } catch {
    /* El enlace se muestra igual para compartirlo. */
  }
  return { status: 200, link: path, mailSent, expiresAt: data.expiresAt as string }
}

/** Manda por mail el enlace recién creado (ADR-034). Un fallo no deshace la operación: el enlace se muestra igual.
 *  Los correos salen de lib/mail/templates (tramo web-auth) sin idioma todavía: cuando las plantillas lo reciban,
 *  hay que pasarles el de la persona invitada. */
async function mailCareLink(client: ReturnType<typeof createAdminClient>, command: CareCommand, path: string, hash: string) {
  try {
    const link = await appUrl(path)
    if (command.kind === "invite") {
      const row = await client.from("care_invitations").select("expires_at").eq("token_hash", hash).single()
      if (row.error) return false
      const mail = careInviteMail({ name: command.input.name, link, expiresAt: row.data.expires_at, inviter: null, locale: await getLocale() })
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
    return (await sendMail(email, careResetMail({ name: profile.data.name, link, expiresAt: row.data.expires_at, locale: await accountLocaleOf(command.userId) }))).ok
  } catch {
    return false
  }
}
