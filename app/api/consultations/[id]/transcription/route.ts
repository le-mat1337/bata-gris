import { NextResponse, type NextRequest } from "next/server"
import { z } from "zod"
import { createClient } from "@/lib/supabase/server"

/**
 * Confirmación médica de la transcripción (Sesión 5): draft → transcribed.
 *
 * Reglas:
 * - Sesión obligatoria; cliente con sesión (anon key + cookies + RLS),
 *   NUNCA service role. Si la consulta no existe o es ajena, RLS la oculta
 *   y se responde 404 (indistinguible a propósito).
 * - Guarda original_transcript y corrected_transcript por separado
 *   (trazabilidad: qué devolvió la transcripción vs. qué firmó el médico).
 * - NO dispara IA: el flujo termina en `transcribed` (Sesión 6 sigue desde acá).
 * - Sin PHI en logs ni en el audit log (solo transición de estado).
 */

const bodySchema = z.object({
  originalTranscript: z.string().min(1).max(200000),
  correctedTranscript: z
    .string()
    .max(200000)
    .transform((value) => value.trim())
    .refine((value) => value.length > 0, "La transcripción corregida no puede estar vacía"),
})

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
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

    let body: unknown
    try {
      body = await request.json()
    } catch {
      return NextResponse.json({ error: "Payload inválido" }, { status: 400 })
    }
    const parsed = bodySchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json({ error: "Payload inválido" }, { status: 400 })
    }

    const { data: consultation, error: lookupError } = await supabase
      .from("consultations")
      .select("id, status")
      .eq("id", id)
      .maybeSingle()
    if (lookupError) {
      console.error("[api/consultations/:id/transcription] lookup failed", { code: lookupError.code })
      return NextResponse.json({ error: "Error interno" }, { status: 500 })
    }
    if (!consultation) {
      return NextResponse.json({ error: "No encontrada" }, { status: 404 })
    }

    // Solo se confirma desde draft (o se re-confirma una corrección sobre
    // transcribed). Una consulta ya analizada/validada no se pisa por acá.
    if (consultation.status !== "draft" && consultation.status !== "transcribed") {
      return NextResponse.json({ error: "La consulta no admite confirmar transcripción" }, { status: 409 })
    }

    const { error: updateError } = await supabase
      .from("consultations")
      .update({
        original_transcript: parsed.data.originalTranscript,
        corrected_transcript: parsed.data.correctedTranscript,
        status: "transcribed",
      })
      .eq("id", id)
    if (updateError) {
      console.error("[api/consultations/:id/transcription] update failed", { code: updateError.code })
      return NextResponse.json({ error: "Error interno" }, { status: 500 })
    }

    const { error: auditError } = await supabase.from("audit_logs").insert({
      consultation_id: id,
      actor_id: user.id,
      action: "transcription_confirmed",
      before: { status: consultation.status },
      after: { status: "transcribed" },
    })
    if (auditError) {
      console.error("[api/consultations/:id/transcription] audit insert failed", { code: auditError.code })
    }

    return NextResponse.json({ success: true, consultationId: id, status: "transcribed" })
  } catch (error) {
    console.error("[api/consultations/:id/transcription] PATCH failed", {
      name: error instanceof Error ? error.name : "unknown",
    })
    return NextResponse.json({ error: "Error interno" }, { status: 500 })
  }
}
