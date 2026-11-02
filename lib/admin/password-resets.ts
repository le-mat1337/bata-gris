import "server-only"

import { createAdminClient } from "@/lib/supabase/admin"
import { generateInviteToken, hashInviteToken } from "@/lib/admin/tokens"
import { DEFAULT_PASSWORD_RESET_DAYS } from "@/lib/schemas/admin"

/**
 * Resets de contraseña por link de un solo uso (Sesión 17). Espejo del patrón de
 * lib/admin/invitations.ts: usa el cliente SERVICE ROLE (bypasea RLS) y por eso
 * vive aislado acá, server-only.
 *
 * - create/revoke reciben `actorId` ya verificado como admin por el caller
 *   (app/admin/actions.ts corre el guard antes). No re-deciden permisos.
 * - getPasswordResetByRawToken / consumePasswordReset son del flujo público
 *   /reset-password/<token>: no hay sesión, la autorización es tener un token
 *   válido y vigente.
 * - El token CRUDO nunca se persiste ni se loguea; solo su SHA-256.
 * - Un médico DESACTIVADO no puede recibir ni consumir un reset.
 */

type PasswordResetStatus = "pending" | "used" | "revoked" | "expired"

export type PasswordResetRow = {
  id: string
  doctor_id: string
  status: PasswordResetStatus
  expires_at: string
  created_at: string
  used_at: string | null
}

const RESET_COLUMNS = "id, doctor_id, status, expires_at, created_at, used_at"

export type CreatePasswordResetResult =
  | { ok: true; rawToken: string; reset: PasswordResetRow; doctor: { name: string; email: string } }
  | { ok: false; reason: "duplicate_pending" | "doctor_deactivated" | "not_found" | "error" }

/**
 * Crea un reset pending y devuelve el token CRUDO una sola vez (para armar el
 * link). Falla si el médico no existe, está desactivado o ya tiene un reset pending.
 */
export async function createPasswordReset(
  doctorId: string,
  actorId: string,
): Promise<CreatePasswordResetResult> {
  const supabase = createAdminClient()

  const { data: doctor, error: doctorError } = await supabase
    .from("staff_profiles")
    .select("user_id, deactivated_at, name, email")
    .eq("user_id", doctorId)
    .maybeSingle()
  if (doctorError) {
    console.error("[admin/password-resets] doctor lookup failed", { code: doctorError.code })
    return { ok: false, reason: "error" }
  }
  if (!doctor) return { ok: false, reason: "not_found" }
  if (doctor.deactivated_at) return { ok: false, reason: "doctor_deactivated" }

  // Pre-chequeo de pending (el índice único parcial es la garantía real ante carreras).
  const { data: existing, error: existingError } = await supabase
    .from("password_reset_requests")
    .select("id")
    .eq("doctor_id", doctorId)
    .eq("status", "pending")
    .maybeSingle()
  if (existingError) {
    console.error("[admin/password-resets] pending lookup failed", { code: existingError.code })
    return { ok: false, reason: "error" }
  }
  if (existing) return { ok: false, reason: "duplicate_pending" }

  const rawToken = generateInviteToken()
  const tokenHash = hashInviteToken(rawToken)
  const expiresAt = new Date(
    Date.now() + DEFAULT_PASSWORD_RESET_DAYS * 24 * 60 * 60 * 1000,
  ).toISOString()

  const { data: reset, error } = await supabase
    .from("password_reset_requests")
    .insert({ doctor_id: doctorId, token_hash: tokenHash, created_by: actorId, expires_at: expiresAt })
    .select(RESET_COLUMNS)
    .single()

  if (error || !reset) {
    if (error?.code === "23505") return { ok: false, reason: "duplicate_pending" }
    console.error("[admin/password-resets] insert failed", { code: error?.code })
    return { ok: false, reason: "error" }
  }

  await supabase.from("admin_audit_logs").insert({
    actor_id: actorId,
    action: "password_reset_created",
    target_user_id: doctorId,
  })

  return { ok: true, rawToken, reset: reset as PasswordResetRow, doctor: { name: doctor.name, email: doctor.email } }
}

/** Revoca un reset pending. No-op silencioso si no estaba pending. */
export async function revokePasswordReset(resetId: string, actorId: string): Promise<boolean> {
  const supabase = createAdminClient()

  const { data, error } = await supabase
    .from("password_reset_requests")
    .update({ status: "revoked" })
    .eq("id", resetId)
    .eq("status", "pending")
    .select("id, doctor_id")
    .maybeSingle()

  if (error) {
    console.error("[admin/password-resets] revoke failed", { code: error.code })
    return false
  }
  if (!data) return false

  await supabase.from("admin_audit_logs").insert({
    actor_id: actorId,
    action: "password_reset_revoked",
    target_user_id: data.doctor_id,
  })

  return true
}

export type ValidPasswordReset = {
  email: string
  name: string
}

/**
 * Resuelve un token CRUDO a un reset VÁLIDO y VIGENTE (pending + no vencido +
 * médico activo) para mostrar en /reset-password/<token>. Devuelve null en
 * cualquier otro caso — el caller muestra error genérico.
 */
export async function getPasswordResetByRawToken(rawToken: string): Promise<ValidPasswordReset | null> {
  if (!rawToken) return null
  const supabase = createAdminClient()
  const tokenHash = hashInviteToken(rawToken)

  const { data, error } = await supabase
    .from("password_reset_requests")
    .select("status, expires_at, doctor:staff_profiles(email, name, deactivated_at)")
    .eq("token_hash", tokenHash)
    .maybeSingle()

  if (error) {
    console.error("[admin/password-resets] token lookup failed", { code: error.code })
    return null
  }
  if (!data || data.status !== "pending") return null
  if (new Date(data.expires_at).getTime() <= Date.now()) return null

  // Sin tipos generados, la relación many-to-one puede inferirse como array.
  const rawDoctor: unknown = data.doctor
  const doctor = (Array.isArray(rawDoctor) ? (rawDoctor[0] ?? null) : rawDoctor) as {
    email: string
    name: string
    deactivated_at: string | null
  } | null
  if (!doctor || doctor.deactivated_at) return null

  return { email: doctor.email, name: doctor.name }
}

export type ConsumeResult = { ok: true } | { ok: false }

/**
 * Consume un reset: claim atómico del token (pending + vigente → used, evita
 * doble uso concurrente) y cambio de contraseña vía Supabase Auth Admin. Si el
 * cambio de contraseña falla, el claim se revierte (best effort) para que el
 * link siga siendo utilizable.
 */
export async function consumePasswordReset(rawToken: string, newPassword: string): Promise<ConsumeResult> {
  if (!rawToken) return { ok: false }
  const supabase = createAdminClient()
  const tokenHash = hashInviteToken(rawToken)
  const nowIso = new Date().toISOString()

  // 1) Claim atómico: solo una request concurrente puede pasar de pending a used.
  const { data: claimed, error: claimError } = await supabase
    .from("password_reset_requests")
    .update({ status: "used", used_at: nowIso })
    .eq("token_hash", tokenHash)
    .eq("status", "pending")
    .gt("expires_at", nowIso)
    .select("id, doctor_id")
    .maybeSingle()
  if (claimError) {
    console.error("[admin/password-resets] claim failed", { code: claimError.code })
    return { ok: false }
  }
  if (!claimed) return { ok: false }

  const revertClaim = async () => {
    const { error } = await supabase
      .from("password_reset_requests")
      .update({ status: "pending", used_at: null })
      .eq("id", claimed.id)
    if (error) {
      console.error("[admin/password-resets] claim revert failed", { code: error.code })
    }
  }

  // 2) Defensa: médico desactivado no consume (deactivate ya revoca pendings,
  //    pero puede haber carrera desactivación ↔ consumo).
  const { data: doctor, error: doctorError } = await supabase
    .from("staff_profiles")
    .select("deactivated_at")
    .eq("user_id", claimed.doctor_id)
    .maybeSingle()
  if (doctorError || !doctor || doctor.deactivated_at) {
    await revertClaim()
    return { ok: false }
  }

  // 3) Cambio de contraseña en Supabase Auth.
  const { error: pwError } = await supabase.auth.admin.updateUserById(claimed.doctor_id, {
    password: newPassword,
  })
  if (pwError) {
    console.error("[admin/password-resets] password update failed", { code: pwError.code })
    await revertClaim()
    return { ok: false }
  }

  // 4) Audit: el actor es el propio médico (igual que doctor_invitation_accepted).
  await supabase.from("admin_audit_logs").insert({
    actor_id: claimed.doctor_id,
    action: "password_reset_used",
    target_user_id: claimed.doctor_id,
  })

  return { ok: true }
}
