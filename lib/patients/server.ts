import { staffSession } from "@/lib/scheduling/session"
import "server-only"
import { NextResponse } from "next/server"
import type { ZodIssue } from "zod"
import { createClient } from "@/lib/supabase/server"
import { apiError } from "@/lib/care/server"
import { isMessageKey, translateMessage } from "@/lib/i18n/server"
import { friendlyKey } from "./registration"
type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>

type AuthResult =
  | { supabase: SupabaseServerClient; doctorId: string; response: null }
  | { supabase: SupabaseServerClient; doctorId: null; response: NextResponse }

export async function getAuthenticatedDoctor(): Promise<AuthResult> {
  const auth = await staffSession()
  if (!auth.staff) return { supabase: auth.client, doctorId: null, response: auth.response! }
  if (auth.staff.role !== "doctor") return { supabase: auth.client, doctorId: null, response: await apiError(403, "patients.errors.doctorOnly") }
  return { supabase: auth.client, doctorId: auth.staff.user_id, response: null }
}

export const PATIENT_SELECT =
  "id, full_name, first_name, last_name, dni, age, birth_date, gender, nationality, address, locality, country, postal_code, phone, email, coverage, coverage_status, complementary_studies, admin_version, document_type, document_country, document_unknown, nationalities, apartment, no_last_name, birth_date_unknown, no_contact, contact_owner, responsible_name, responsible_relationship, phone_country, coverage_name_unknown"
export function privateJson(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } })
}
/**
 * Texto de un error de validación en el idioma del pedido (ADR-042): las claves propias se traducen con el mismo
 * texto que muestra el formulario; un mensaje por defecto de zod (en inglés) se reemplaza por uno propio.
 */
export async function validationText(message: string) {
  return translateMessage(isMessageKey(message) ? friendlyKey(message) : "patients.validation.invalid")
}
/** Primer error de cada campo, traducido. */
export async function fieldErrors(issues: Pick<ZodIssue, "path" | "message">[]) {
  const errors: Record<string, string> = {}
  for (const issue of issues) {
    const key = String(issue.path[0] ?? "")
    if (key && !(key in errors)) errors[key] = await validationText(issue.message)
  }
  return errors
}
export async function patientWriteError(code: string) {
  if (code === "document_match")
    return privateJson({ error: await translateMessage("patients.errors.documentMatch"), code }, 409)
  if (code === "version_conflict")
    return privateJson({ error: await translateMessage("patients.errors.versionConflict"), code }, 409)
  if (code === "unavailable") return privateJson({ error: await translateMessage("patients.errors.unavailable") }, 404)
  return privateJson({ error: await translateMessage("patients.errors.saveFailed") }, code === "invalid" ? 400 : 500)
}
/** RLS + RPC SECURITY INVOKER. Confirmar una coincidencia crea/conserva fichas separadas. */
export async function writePatient(
  supabase: SupabaseServerClient,
  data: Record<string, unknown>,
  options: { id?: string; version?: number; confirmDocumentMatch?: boolean } = {},
) {
  const { data: result, error } = await supabase.rpc("ux05_write_patient", {
    p_data: data,
    p_patient_id: options.id ?? null,
    p_version: options.version ?? null,
    p_confirm_document_match: options.confirmDocumentMatch ?? false,
  })
  if (error) return { response: await patientWriteError(error.code), patient: null }
  if (result?.code) return { response: await patientWriteError(result.code), patient: null }
  return { response: null, patient: result.patient }
}

export async function getAuthenticatedStaff(): Promise<AuthResult & { role?: "doctor" | "secretary" }> {
 const auth = await staffSession()
 if (!auth.staff) return { supabase: auth.client, doctorId: null, response: auth.response! }
 return { supabase: auth.client, doctorId: auth.staff.user_id, role: auth.staff.role, response: null }
}
