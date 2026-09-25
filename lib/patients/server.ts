import "server-only"
import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>

type AuthResult =
  | { supabase: SupabaseServerClient; doctorId: string; response: null }
  | { supabase: SupabaseServerClient; doctorId: null; response: NextResponse }

export async function getAuthenticatedDoctor(): Promise<AuthResult> {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return {
      supabase,
      doctorId: null,
      response: NextResponse.json({ error: "No autenticado" }, { status: 401 }),
    }
  }

  const { data: doctor, error } = await supabase
    .from("doctors")
    .select("id")
    .eq("id", user.id)
    .maybeSingle()
  if (error) {
    console.error("[api/consultations] doctor lookup failed", { code: error.code })
    return {
      supabase,
      doctorId: null,
      response: NextResponse.json({ error: "Error interno" }, { status: 500 }),
    }
  }
  if (!doctor) {
    return {
      supabase,
      doctorId: null,
      response: NextResponse.json({ error: "Perfil de médico incompleto" }, { status: 403 }),
    }
  }

  return { supabase, doctorId: user.id, response: null }
}

export const PATIENT_SELECT =
  "id, full_name, first_name, last_name, dni, age, birth_date, gender, nationality, address, locality, country, postal_code, phone, email, coverage, coverage_status, complementary_studies, admin_version, document_type, document_country, document_unknown, nationalities, apartment, no_last_name, birth_date_unknown, no_contact, contact_owner, responsible_name, responsible_relationship, phone_country, coverage_name_unknown"
export function privateJson(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } })
}
export function patientWriteError(code: string) {
  if (code === "document_match")
    return privateJson(
      {
        error:
          "Hay otra ficha con ese documento. Revisá las coincidencias: podés seleccionar una ficha existente, corregir el documento o confirmar una ficha separada. No se fusionó ni modificó ningún registro.",
        code,
      },
      409,
    )
  if (code === "version_conflict")
    return privateJson(
      {
        error:
          "La ficha cambió en otra pestaña. Revisá la versión guardada antes de volver a editar.",
        code,
      },
      409,
    )
  if (code === "unavailable") return privateJson({ error: "Paciente no disponible" }, 404)
  return privateJson({ error: "No se pudo guardar la ficha" }, code === "invalid" ? 400 : 500)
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
  if (error) return { response: patientWriteError(error.code), patient: null }
  if (result?.code) return { response: patientWriteError(result.code), patient: null }
  return { response: null, patient: result.patient }
}
