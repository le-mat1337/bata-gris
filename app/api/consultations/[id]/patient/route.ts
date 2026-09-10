import { NextResponse } from "next/server"
import { z } from "zod"
import { createClient } from "@/lib/supabase/server"
import { draftPatientPayloadSchema } from "@/lib/schemas/consultation-patient"
import { buildPatientInsert } from "@/lib/consultations/mappers"

/** Reemplazo completo de los campos editables; los campos vacíos se borran. */
export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    if (!z.string().uuid().safeParse(id).success) {
      return NextResponse.json({ error: "No encontrada" }, { status: 404 })
    }
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 })
    const body = await request.json().catch(() => null)
    const parsed = draftPatientPayloadSchema.safeParse(body)
    if (!parsed.success) return NextResponse.json({ error: "Datos del paciente inválidos" }, { status: 400 })
    const { error } = await supabase.rpc("update_draft_patient", {
      consultation_id_input: id,
      patient_input: buildPatientInsert(parsed.data.patient, user.id),
    })
    if (error) {
      if (error.code === "P0002") return NextResponse.json({ error: "No encontrada" }, { status: 404 })
      if (error.code === "P0001") return NextResponse.json({ error: "La consulta ya no es un borrador. Actualice la página." }, { status: 409 })
      console.error("[api/consultations/:id/patient] update failed", { code: error.code })
      return NextResponse.json({ error: "No se pudieron guardar los datos del paciente" }, { status: 500 })
    }
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error("[api/consultations/:id/patient] PUT failed", { name: error instanceof Error ? error.name : "unknown" })
    return NextResponse.json({ error: "Error interno" }, { status: 500 })
  }
}
