import "server-only"

import { createAdminClient } from "@/lib/supabase/admin"
import { generateInviteToken, hashInviteToken } from "@/lib/admin/tokens"
import { DEFAULT_INVITATION_DAYS, type CreateInvitationInput } from "@/lib/schemas/admin"

/**
 * Lógica server-side de invitaciones de médico. Usa el cliente SERVICE ROLE
 * (bypasea RLS) y por eso vive aislada acá, server-only.
 *
 * - Las funciones de admin (create/revoke) reciben `actorId` ya verificado por
 *   el caller (app/admin/actions.ts corre el guard de admin antes). No re-deciden
 *   permisos: solo registran al actor en el audit log.
 * - getInvitationByRawToken / acceptInvitation son del flujo público /invite:
 *   no hay sesión, la autorización es "tener un token válido y vigente".
 * - El token CRUDO nunca se persiste ni se loguea; solo su SHA-256.
 */

type InvitationStatus = "pending" | "accepted" | "revoked" | "expired"

export type InvitationRow = {
  id: string
  email: string
  name: string
  license_number: string
  status: InvitationStatus
  expires_at: string
  created_at: string
  accepted_at: string | null
  hospital_id: string
}

const INVITATION_COLUMNS =
  "id, email, name, license_number, status, expires_at, created_at, accepted_at, hospital_id"

export type CreateInvitationResult =
  | { ok: true; rawToken: string; invitation: InvitationRow }
  | { ok: false; reason: "duplicate_pending" | "error" }

/**
 * Crea una invitación pending y devuelve el token CRUDO una sola vez (para armar
 * el invite link). Falla si ya hay una invitación pending vigente para ese email;
 * una pending ya vencida se marca expired y no bloquea la nueva. Con `hospitalName`
 * crea antes un centro nuevo (si la invitación no se crea, el centro se borra).
 */
export async function createInvitation(
  input: CreateInvitationInput,
  actorId: string,
): Promise<CreateInvitationResult> {
  const supabase = createAdminClient()
  if (input.hospitalId) {
    const hospital = await supabase.from("hospitals").select("id").eq("id", input.hospitalId).eq("active", true).maybeSingle()
    if (hospital.error || !hospital.data) return { ok: false, reason: "error" }
  }
  const email = input.email // ya viene normalizado (lowercase + trim) por Zod

  // Nadie pasa una invitación a expired al vencer (solo la RPC al intentar
  // aceptarla), así que una pending vencida ocuparía el índice único parcial.
  const { error: expireError } = await supabase
    .from("doctor_invitations")
    .update({ status: "expired" })
    .ilike("email", email)
    .eq("status", "pending")
    .lte("expires_at", new Date().toISOString())

  if (expireError) {
    console.error("[admin/invitations] expire stale failed", { code: expireError.code })
    return { ok: false, reason: "error" }
  }

  // Pre-chequeo de invitación pending para ese email (case-insensitive). El
  // índice único parcial es la garantía real ante carreras; esto da mensaje claro.
  const { data: existing, error: existingError } = await supabase
    .from("doctor_invitations")
    .select("id")
    .ilike("email", email)
    .eq("status", "pending")
    .maybeSingle()

  if (existingError) {
    console.error("[admin/invitations] pending lookup failed", { code: existingError.code })
    return { ok: false, reason: "error" }
  }
  if (existing) {
    return { ok: false, reason: "duplicate_pending" }
  }

  let hospitalId = input.hospitalId
  if (!hospitalId) {
    const { data: created, error: hospitalError } = await supabase
      .from("hospitals")
      .insert({ name: input.hospitalName })
      .select("id")
      .single()
    if (hospitalError || !created) {
      console.error("[admin/invitations] hospital insert failed", { code: hospitalError?.code })
      return { ok: false, reason: "error" }
    }
    hospitalId = created.id as string
  }

  const rawToken = generateInviteToken()
  const tokenHash = hashInviteToken(rawToken)
  const days = input.expiresInDays ?? DEFAULT_INVITATION_DAYS
  const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString()

  const { data: invitation, error } = await supabase
    .from("doctor_invitations")
    .insert({
      email,
      name: input.name,
      license_number: input.role === "doctor" && input.licenseNumber ? input.licenseNumber : null,
      hospital_id: hospitalId,
      staff_role: input.role,
      token_hash: tokenHash,
      invited_by: actorId,
      expires_at: expiresAt,
    })
    .select(INVITATION_COLUMNS)
    .single()

  if (error || !invitation) {
    // Un centro recién creado sin invitación no le sirve a nadie: se borra (todavía nada lo referencia).
    if (!input.hospitalId) await supabase.from("hospitals").delete().eq("id", hospitalId)
    // 23505 = unique_violation (carrera contra el índice parcial de pending).
    if (error?.code === "23505") {
      return { ok: false, reason: "duplicate_pending" }
    }
    console.error("[admin/invitations] insert failed", { code: error?.code })
    return { ok: false, reason: "error" }
  }

  if (!input.hospitalId)
    await supabase.from("hospital_audit").insert({
      hospital_id: hospitalId,
      actor_id: actorId,
      entity_id: hospitalId,
      action: "hospital_created",
      details: { name: input.hospitalName, origin: "invitation" },
    })
  await supabase.from("admin_audit_logs").insert({
    actor_id: actorId,
    action: "doctor_invitation_created",
    target_invitation_id: invitation.id,
  })

  return { ok: true, rawToken, invitation: invitation as InvitationRow }
}

/**
 * «Reenviar»: crea una invitación nueva con los mismos datos (email, nombre, matrícula,
 * hospital y rol) y, si la anterior seguía pending, la revoca antes. Sirve cuando el
 * enlace se perdió o venció. Una invitación ya aceptada no se reenvía.
 */
export async function renewInvitation(invitationId: string, actorId: string): Promise<CreateInvitationResult> {
  const supabase = createAdminClient()
  const { data, error } = await supabase
    .from("doctor_invitations")
    .select("email, name, license_number, hospital_id, staff_role, status")
    .eq("id", invitationId)
    .maybeSingle()
  if (error || !data || data.status === "accepted") return { ok: false, reason: "error" }
  // Si otra pestaña la aceptó o revocó entre la lectura y este paso, no se crea otra.
  if (data.status === "pending" && !(await revokeInvitation(invitationId, actorId))) return { ok: false, reason: "error" }
  return createInvitation(
    {
      email: data.email,
      name: data.name,
      licenseNumber: data.license_number ?? "",
      hospitalId: data.hospital_id,
      role: data.staff_role,
    },
    actorId,
  )
}

/** Revoca una invitación pending. No-op silencioso si no estaba pending. */
export async function revokeInvitation(invitationId: string, actorId: string): Promise<boolean> {
  const supabase = createAdminClient()

  const { data, error } = await supabase
    .from("doctor_invitations")
    .update({ status: "revoked" })
    .eq("id", invitationId)
    .eq("status", "pending")
    .select("id")
    .maybeSingle()

  if (error) {
    console.error("[admin/invitations] revoke failed", { code: error.code })
    return false
  }
  if (!data) {
    return false // no estaba pending (ya aceptada/revocada/vencida) o no existe
  }

  await supabase.from("admin_audit_logs").insert({
    actor_id: actorId,
    action: "doctor_invitation_revoked",
    target_invitation_id: invitationId,
  })

  return true
}

export type ValidInvitation = {
  email: string
  name: string
  licenseNumber: string
}

/**
 * Resuelve un token CRUDO a una invitación VÁLIDA y VIGENTE (pending + no vencida)
 * para mostrar sus datos en /invite/<token>. Devuelve null en cualquier otro caso
 * (no existe, vencida, revocada, ya usada) — el caller muestra error genérico.
 *
 * Solo expone email/nombre/matrícula; nunca el token ni ids internos.
 */
export async function getInvitationByRawToken(rawToken: string): Promise<ValidInvitation | null> {
  if (!rawToken) return null
  const supabase = createAdminClient()
  const tokenHash = hashInviteToken(rawToken)

  const { data, error } = await supabase
    .from("doctor_invitations")
    .select("email, name, license_number, status, expires_at")
    .eq("token_hash", tokenHash)
    .maybeSingle()

  if (error) {
    console.error("[admin/invitations] token lookup failed", { code: error.code })
    return null
  }
  if (!data || data.status !== "pending") return null
  if (new Date(data.expires_at).getTime() <= Date.now()) return null

  return {
    email: data.email,
    name: data.name,
    licenseNumber: data.license_number ?? "",
  }
}

export type AcceptResult = { ok: true; userId: string } | { ok: false }

/**
 * Acepta una invitación: crea el usuario en Supabase Auth (service role) y, vía la
 * RPC transaccional accept_doctor_invitation, hace el upsert en `doctors`, marca la
 * invitación accepted y escribe el audit log. El email/nombre/matrícula salen de la
 * invitación (no del form). Orden y caveats:
 *   1) re-validar token + estado + vencimiento (early-out genérico).
 *   2) crear auth user (email_confirm = true; sin SMTP).
 *   3) RPC: upsert doctor + accept + audit en una transacción.
 *   4) si la RPC no devuelve 'ok' (carrera, etc.), se borra el auth user recién
 *      creado para no dejar huérfanos. Si ese borrado fallara, queda un auth user
 *      sin fila doctor (no operativo) y la invitación intacta — caso raro,
 *      resoluble por el admin. No es una transacción global Auth+DB (Supabase no la
 *      ofrece): es lo más transaccional posible sin sobre-ingeniería.
 */
export async function acceptInvitation(rawToken: string, password: string): Promise<AcceptResult> {
  if (!rawToken) return { ok: false }
  const supabase = createAdminClient()
  const tokenHash = hashInviteToken(rawToken)

  // 1) Re-validación server-side (la RPC vuelve a validar bajo lock).
  const { data: inv, error: invError } = await supabase
    .from("doctor_invitations")
    .select("email, status, expires_at")
    .eq("token_hash", tokenHash)
    .maybeSingle()

  if (invError) {
    console.error("[admin/invitations] accept lookup failed", { code: invError.code })
    return { ok: false }
  }
  if (!inv || inv.status !== "pending") return { ok: false }
  if (new Date(inv.expires_at).getTime() <= Date.now()) return { ok: false }

  // 2) Crear el usuario en Supabase Auth con el email de la invitación.
  const { data: created, error: createError } = await supabase.auth.admin.createUser({
    email: inv.email,
    password,
    email_confirm: true,
  })

  if (createError || !created?.user) {
    // Email ya registrado u otro fallo: mensaje genérico, sin revelar el motivo.
    console.error("[admin/invitations] auth user creation failed", { code: createError?.code })
    return { ok: false }
  }

  const userId = created.user.id

  // 3) Transacción DB: doctor upsert + accept + audit.
  const { data: rpcResult, error: rpcError } = await supabase.rpc("accept_doctor_invitation", {
    p_token_hash: tokenHash,
    p_user_id: userId,
  })

  if (rpcError || rpcResult !== "ok") {
    // 4) Rollback del auth user para no dejar huérfanos.
    console.error("[admin/invitations] accept rpc failed", {
      code: rpcError?.code,
      result: typeof rpcResult === "string" ? rpcResult : "unknown",
    })
    const { error: deleteError } = await supabase.auth.admin.deleteUser(userId)
    if (deleteError) {
      console.error("[admin/invitations] orphan auth user cleanup failed", { code: deleteError.code })
    }
    return { ok: false }
  }

  return { ok: true, userId }
}
