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
  "id, status, created_at, validated_at, summary_confirmed_at, clinical_summary, structured_data, ai_output, doctor_validated_output, validation_notes, prompt_version, model_used, patient:patients(id, full_name, first_name, last_name, dni, age, birth_date, gender, nationality, address, locality, country, postal_code, phone, email, coverage, coverage_status, complementary_studies)"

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

    const { data: attempt } = await supabase
      .from("consultation_analysis_attempts")
      .select("state")
      .eq("consultation_id", id)
      .maybeSingle()
    return NextResponse.json(
      { consultation: { ...data, analysis_attempt_state: attempt?.state ?? null } },
      { headers: { "Cache-Control": "private, no-store" } },
    )
  } catch (error) {
    console.error("[api/consultations/:id] GET failed", {
      name: error instanceof Error ? error.name : "unknown",
    })
    return NextResponse.json({ error: "Error interno" }, { status: 500 })
  }
}

/** Elimina únicamente borradores propios; RLS también impone ambas condiciones. */
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    if (!z.string().uuid().safeParse(id).success) {
      return NextResponse.json({ error: "No encontrada" }, { status: 404 })
    }
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 })
    const { data: doctor, error: doctorError } = await supabase
      .from("doctors")
      .select("deactivated_at")
      .eq("id", user.id)
      .maybeSingle()
    if (doctorError) return NextResponse.json({ error: "Servicio no disponible" }, { status: 503 })
    if (!doctor || doctor.deactivated_at)
      return NextResponse.json({ error: "La cuenta no está habilitada" }, { status: 403 })

    const { data: consultation, error: lookupError } = await supabase
      .from("consultations")
      .select("id, status")
      .eq("id", id)
      .eq("doctor_id", user.id)
      .maybeSingle()
    if (lookupError) {
      console.error("[api/consultations/:id] delete lookup failed", { code: lookupError.code })
      return NextResponse.json({ error: "Error interno" }, { status: 500 })
    }
    if (!consultation) return NextResponse.json({ error: "No encontrada" }, { status: 404 })
    if (consultation.status !== "draft") {
      return NextResponse.json({ error: "Solo se pueden eliminar consultas en borrador" }, { status: 409 })
    }

    // El filtro de estado evita borrar si otro proceso acaba de confirmar el resumen.
    const { data: deleted, error } = await supabase
      .from("consultations")
      .delete()
      .eq("id", id)
      .eq("doctor_id", user.id)
      .eq("status", "draft")
      .select("id")
      .maybeSingle()
    if (error) {
      console.error("[api/consultations/:id] delete failed", { code: error.code })
      return NextResponse.json({ error: "No se pudo eliminar el borrador" }, { status: 500 })
    }
    if (!deleted) {
      return NextResponse.json(
        { error: "El borrador ya no está disponible. Actualice la página." },
        { status: 409 },
      )
    }
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error("[api/consultations/:id] DELETE failed", {
      name: error instanceof Error ? error.name : "unknown",
    })
    return NextResponse.json({ error: "Error interno" }, { status: 500 })
  }
}
