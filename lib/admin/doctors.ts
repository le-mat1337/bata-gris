import "server-only"

import { createAdminClient } from "@/lib/supabase/admin"
import type { UpdateDoctorProfileInput } from "@/lib/schemas/admin"

/**
 * Gestión de cuentas de médicos desde /admin (Sesión 17). Usa el cliente
 * SERVICE ROLE (bypasea RLS): SOLO invocar detrás de requireAdmin() (las server
 * actions lo hacen). `actorId` viene ya verificado como admin.
 *
 * La baja es LÓGICA y reversible: deactivated_at en `doctors` + ban en Supabase
 * Auth (bloquea logins nuevos e invalida refresh tokens). NUNCA se borra la
 * cuenta ni sus datos clínicos. Orden de operaciones: primero la DB (fuente de
 * verdad de la UI y del layout protegido), después Auth; si Auth falla se
 * revierte la DB para no quedar inconsistentes.
 */

/** ~100 años: ban "permanente" reversible con ban_duration "none". */
export const DOCTOR_BAN_DURATION = "876000h"

export async function deactivateDoctor(doctorId: string, actorId: string): Promise<boolean> {
  const supabase = createAdminClient()

  // 1) Flag en DB (solo si estaba activa: idempotencia y señal de "no existe").
  const { data: flagged, error: flagError } = await supabase
    .from("doctors")
    .update({ deactivated_at: new Date().toISOString() })
    .eq("id", doctorId)
    .is("deactivated_at", null)
    .select("id")
    .maybeSingle()
  if (flagError || !flagged) {
    if (flagError) console.error("[admin/doctors] deactivate flag failed", { code: flagError.code })
    return false
  }

  // 2) Ban en Supabase Auth. Si falla, revertir el flag.
  const { error: banError } = await supabase.auth.admin.updateUserById(doctorId, {
    ban_duration: DOCTOR_BAN_DURATION,
  })
  if (banError) {
    console.error("[admin/doctors] ban failed", { code: banError.code })
    const { error: revertError } = await supabase
      .from("doctors")
      .update({ deactivated_at: null })
      .eq("id", doctorId)
    if (revertError) console.error("[admin/doctors] flag revert failed", { code: revertError.code })
    return false
  }

  // 3) Un médico desactivado no puede resetear contraseña: revocar pendings.
  const { error: revokeError } = await supabase
    .from("password_reset_requests")
    .update({ status: "revoked" })
    .eq("doctor_id", doctorId)
    .eq("status", "pending")
  if (revokeError) {
    console.error("[admin/doctors] pending reset revoke failed", { code: revokeError.code })
  }

  await supabase.from("admin_audit_logs").insert({
    actor_id: actorId,
    action: "doctor_deactivated",
    target_user_id: doctorId,
  })

  return true
}

export async function reactivateDoctor(doctorId: string, actorId: string): Promise<boolean> {
  const supabase = createAdminClient()

  // 1) Limpiar el flag (solo si estaba desactivada).
  const { data: flagged, error: flagError } = await supabase
    .from("doctors")
    .update({ deactivated_at: null })
    .eq("id", doctorId)
    .not("deactivated_at", "is", null)
    .select("id")
    .maybeSingle()
  if (flagError || !flagged) {
    if (flagError) console.error("[admin/doctors] reactivate flag failed", { code: flagError.code })
    return false
  }

  // 2) Levantar el ban. Si falla, revertir el flag (la cuenta sigue desactivada).
  const { error: unbanError } = await supabase.auth.admin.updateUserById(doctorId, {
    ban_duration: "none",
  })
  if (unbanError) {
    console.error("[admin/doctors] unban failed", { code: unbanError.code })
    const { error: revertError } = await supabase
      .from("doctors")
      .update({ deactivated_at: new Date().toISOString() })
      .eq("id", doctorId)
    if (revertError) console.error("[admin/doctors] flag revert failed", { code: revertError.code })
    return false
  }

  await supabase.from("admin_audit_logs").insert({
    actor_id: actorId,
    action: "doctor_reactivated",
    target_user_id: doctorId,
  })

  return true
}

/** Actualiza nombre + matrícula. El email de login NO se toca (decisión de spec). */
export async function updateDoctorProfile(
  input: UpdateDoctorProfileInput,
  actorId: string,
): Promise<boolean> {
  const supabase = createAdminClient()

  const { data, error } = await supabase
    .from("doctors")
    .update({ name: input.name, license_number: input.licenseNumber })
    .eq("id", input.doctorId)
    .select("id")
    .maybeSingle()
  if (error || !data) {
    if (error) console.error("[admin/doctors] profile update failed", { code: error.code })
    return false
  }

  await supabase.from("admin_audit_logs").insert({
    actor_id: actorId,
    action: "doctor_updated",
    target_user_id: input.doctorId,
  })

  return true
}
