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
}

export async function listInvitations(): Promise<InvitationRow[]> {
  const supabase = createAdminClient()
  const { data, error } = await supabase
    .from("doctor_invitations")
    .select("id, email, name, license_number, status, expires_at, created_at, accepted_at")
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
    .select("id, email, name, license_number, created_at")
    .order("created_at", { ascending: false })

  if (error) {
    console.error("[admin/queries] listDoctors failed", { code: error.code })
    return []
  }
  return (data ?? []) as DoctorRow[]
}
