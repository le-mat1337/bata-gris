import { NextResponse, type NextRequest } from "next/server"
import { z } from "zod"
import { createClient } from "@/lib/supabase/server"
import { aiFeedbackRequestSchema } from "@/lib/schemas/ai-feedback"
import { recordUsageEvent } from "@/lib/metrics/usage-events"

/**
 * Feedback opcional del médico sobre el análisis IA (Sesión 18).
 *
 * Reglas de seguridad / guardrails:
 * - Sesión obligatoria; cliente con sesión (anon key + cookies + RLS), NUNCA
 *   service role. Consulta inexistente o ajena → 404 (indistinguible).
 * - No acepta `doctorId` del cliente: la propiedad la garantiza RLS.
 * - Solo con análisis IA generado: `ai_generated` o `validated` (409 en
 *   draft/summarized/transcribed).
 * - Editable: re-enviar pisa rating/comentario/fecha (cambiar de opinión vale).
 * - `ai_output` NO se toca (inmutable): el feedback vive en columnas propias.
 * - Audit y usage event SIN el comentario: solo {rating, hasComment}.
 */

const FEEDBACK_STATUSES = ["ai_generated", "validated"] as const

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
    const parsed = aiFeedbackRequestSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json({ error: "Payload inválido" }, { status: 400 })
    }

    const { data: consultation, error: lookupError } = await supabase
      .from("consultations")
      .select("id, status")
      .eq("id", id)
      .maybeSingle()
    if (lookupError) {
      console.error("[api/consultations/:id/ai-feedback] lookup failed", { code: lookupError.code })
      return NextResponse.json({ error: "Error interno" }, { status: 500 })
    }
    if (!consultation) {
      return NextResponse.json({ error: "No encontrada" }, { status: 404 })
    }

    if (!FEEDBACK_STATUSES.includes(consultation.status as (typeof FEEDBACK_STATUSES)[number])) {
      return NextResponse.json(
        { error: "La consulta no tiene un análisis IA sobre el cual dar feedback" },
        { status: 409 },
      )
    }

    const now = new Date().toISOString()
    const comment = parsed.data.comment && parsed.data.comment.length > 0 ? parsed.data.comment : null

    const { data: updated, error: updateError } = await supabase
      .from("consultations")
      .update({
        ai_feedback_rating: parsed.data.rating,
        ai_feedback_comment: comment,
        ai_feedback_at: now,
        last_activity_at: now,
      })
      .eq("id", id)
      .in("status", FEEDBACK_STATUSES as unknown as string[])
      .select("id")
    if (updateError) {
      console.error("[api/consultations/:id/ai-feedback] update failed", { code: updateError.code })
      return NextResponse.json({ error: "Error interno" }, { status: 500 })
    }
    if (!updated || updated.length === 0) {
      return NextResponse.json(
        { error: "La consulta no tiene un análisis IA sobre el cual dar feedback" },
        { status: 409 },
      )
    }

    // Audit sin PHI: nunca el texto del comentario.
    const { error: auditError } = await supabase.from("audit_logs").insert({
      consultation_id: id,
      actor_id: user.id,
      action: "ai_feedback_submitted",
      before: null,
      after: {
        status: consultation.status,
        rating: parsed.data.rating,
        hasComment: comment !== null,
      },
    })
    if (auditError) {
      console.error("[api/consultations/:id/ai-feedback] audit insert failed", { code: auditError.code })
    }

    // Métrica de uso: rating agregable, sin el comentario.
    await recordUsageEvent(supabase, {
      doctorId: user.id,
      consultationId: id,
      eventType: "ai_feedback_submitted",
      metadata: {
        status: consultation.status,
        aiFeedbackRating: parsed.data.rating,
        hasAiFeedbackComment: comment !== null,
      },
    })

    return NextResponse.json({ success: true, consultationId: id, rating: parsed.data.rating })
  } catch (error) {
    console.error("[api/consultations/:id/ai-feedback] PATCH failed", {
      name: error instanceof Error ? error.name : "unknown",
    })
    return NextResponse.json({ error: "Error interno" }, { status: 500 })
  }
}
