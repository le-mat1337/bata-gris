import "server-only"

import { createAdminClient } from "@/lib/supabase/admin"
import type { InvitationRow } from "@/lib/admin/invitations"

/**
 * Lecturas para el panel /admin. Usan el cliente SERVICE ROLE (bypasea RLS) y por
 * eso SOLO deben llamarse después de requireAdmin() (la page lo hace). Las policies
 * "admins select ..." existen igual como defensa en profundidad para accesos
 * directos. No leen datos clínicos: solo invitaciones y la identidad del médico
 * (nombre/matrícula/email), nunca pacientes/consultas.
 */

export type DoctorRow = {
  id: string
  email: string
  name: string
  license_number: string
  created_at: string
  deactivated_at: string | null
}

export async function listInvitations(): Promise<InvitationRow[]> {
  const supabase = createAdminClient()
  const { data, error } = await supabase
    .from("doctor_invitations")
    .select("id, email, name, license_number, status, expires_at, created_at, accepted_at, hospital_id")
    .order("created_at", { ascending: false })

  if (error) {
    console.error("[admin/queries] listInvitations failed", { code: error.code })
    return []
  }
  return (data ?? []) as InvitationRow[]
}

export async function listDoctors(): Promise<DoctorRow[]> {
  const supabase = createAdminClient()
  const { data, error } = await supabase
    .from("doctors")
    .select("id, email, name, license_number, created_at, deactivated_at")
    .order("created_at", { ascending: false })

  if (error) {
    console.error("[admin/queries] listDoctors failed", { code: error.code })
    return []
  }
  return (data ?? []) as DoctorRow[]
}

export type PasswordResetAdminRow = {
  id: string
  status: "pending" | "used" | "revoked" | "expired"
  expires_at: string
  created_at: string
  used_at: string | null
  // Nulo: la pidió la propia persona desde «¿Olvidaste tu contraseña?» (ADR-034).
  created_by: string | null
  doctor: { name: string; email: string } | null
}

/** Resets de contraseña con identidad del médico (solo panel admin). */
export async function listPasswordResets(): Promise<PasswordResetAdminRow[]> {
  const supabase = createAdminClient()
  const { data, error } = await supabase
    .from("password_reset_requests")
    .select("id, status, expires_at, created_at, used_at, created_by, doctor:staff_profiles(name, email)")
    .order("created_at", { ascending: false })

  if (error) {
    console.error("[admin/queries] listPasswordResets failed", { code: error.code })
    return []
  }

  return (data ?? []).map((row) => {
    const rawDoctor: unknown = row.doctor
    const doctor = (Array.isArray(rawDoctor) ? (rawDoctor[0] ?? null) : rawDoctor) as {
      name: string
      email: string
    } | null
    return { ...row, doctor } as PasswordResetAdminRow
  })
}
