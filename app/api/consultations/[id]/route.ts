import { NextResponse } from "next/server"
import { z } from "zod"
import { createClient } from "@/lib/supabase/server"

/**
 * Detalle de una consulta propia. Mismas reglas que /api/consultations:
 * sesión obligatoria, RLS como única fuente de aislamiento, sin service
 * role, sin PHI en logs. Si la consulta no existe o es de otro médico,
 * RLS la oculta y se responde 404 (indistinguible a propósito).
 */

// Desde la Sesión 8 no se exponen transcripciones literales (deprecadas): se
// devuelve clinical_summary, el resumen clínico validado por el médico.
const DETAIL_SELECT =
  "id, status, created_at, validated_at, clinical_summary, structured_data, ai_output, doctor_validated_output, validation_notes, prompt_version, model_used, patient:patients(id, full_name, first_name, last_name, dni, age, birth_date, gender, nationality, address, locality, country, postal_code, phone, email, coverage, coverage_status, complementary_studies)"

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    if (!z.string().uuid().safeParse(id).success) {
      return NextResponse.json({ error: "No encontrada" }, { status: 404 })
    }

    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) {
      return NextResponse.json({ error: "No autenticado" }, { status: 401 })
    }

    const { data, error } = await supabase
      .from("consultations")
      .select(DETAIL_SELECT)
      .eq("id", id)
      .maybeSingle()
    if (error) {
      console.error("[api/consultations/:id] detail failed", { code: error.code })
      return NextResponse.json({ error: "Error interno" }, { status: 500 })
    }
    if (!data) {
      return NextResponse.json({ error: "No encontrada" }, { status: 404 })
    }

    return NextResponse.json({ consultation: data })
  } catch (error) {
    console.error("[api/consultations/:id] GET failed", { name: error instanceof Error ? error.name : "unknown" })
    return NextResponse.json({ error: "Error interno" }, { status: 500 })
  }
}
