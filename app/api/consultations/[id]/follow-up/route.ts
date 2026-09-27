import { canonicalSpecialty, SPECIALTIES } from "@/lib/consultations/specialties"
import { NextResponse, type NextRequest } from "next/server"
import { z } from "zod"
import { createClient } from "@/lib/supabase/server"
import { followUpRequestSchema } from "@/lib/schemas/follow-up"
import { normalizeEmptyString } from "@/lib/consultations/patient"
import { recordUsageEvent } from "@/lib/metrics/usage-events"
import {
  INTERCONSULTATION_SCORE_THRESHOLD,
  computeInterconsultationSuggestion,
  extractTriageScore,
} from "@/lib/consultations/follow-up"

/**
 * Seguimiento clínico de la consulta (Sesión 13).
 *
 * Guarda la decisión del médico sobre la PRÓXIMA CONSULTA y la DECISIÓN MÉDICA
 * sobre la interconsulta/derivación sugerida orientativamente por el score.
 *
 * Reglas de seguridad / guardrails:
 * - Sesión obligatoria; cliente con sesión (anon key + cookies + RLS), NUNCA
 *   service role. Consulta inexistente o ajena → 404 (indistinguible a propósito).
 * - No acepta `doctorId` del cliente: la propiedad la garantiza RLS.
 * - Solo se permite en `summarized`, `ai_generated` o `validated` (409 en
 *   draft/transcribed: no hay consulta clínica que seguir todavía).
 * - El score/umbral/sugerencia se derivan SERVER-SIDE del `ai_output` guardado
 *   (extractTriageScore), nunca del cliente. `ai_output` NO se toca (inmutable).
 * - La interconsulta solo se decide si hay análisis IA con score: sin análisis,
 *   la única decisión válida es `not_applicable` (400 si el cliente intenta otra).
 * - Audit log append-only SIN PHI: solo flags/metadatos (presencia de nota,
 *   decisión, score, umbral), nunca el texto de notas ni la especialidad.
 */

const EDITABLE_STATUSES = ["summarized", "ai_generated", "validated"] as const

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
    const parsed = followUpRequestSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json({ error: "Payload inválido" }, { status: 400 })
    }

    // ai_output se lee SOLO para derivar el score (no se modifica). RLS oculta
    // consultas ajenas → maybeSingle null → 404.
    const { data: consultation, error: lookupError } = await supabase
      .from("consultations")
      .select("id, status, ai_output, interconsultation_specialty, doctor_validated_output")
      .eq("id", id)
      .maybeSingle()
    if (lookupError) {
      console.error("[api/consultations/:id/follow-up] lookup failed", { code: lookupError.code })
      return NextResponse.json({ error: "Error interno" }, { status: 500 })
    }
    if (!consultation) {
      return NextResponse.json({ error: "No encontrada" }, { status: 404 })
    }

    if (!EDITABLE_STATUSES.includes(consultation.status as (typeof EDITABLE_STATUSES)[number])) {
      // draft/transcribed: no hay consulta clínica que seguir todavía.
      return NextResponse.json(
        { error: "La consulta no admite registrar seguimiento en su estado actual" },
        { status: 409 },
      )
    }

    if (
      consultation.status === "validated" &&
      consultation.doctor_validated_output?.medicalResult?.carePlan
    ) {
      return NextResponse.json(
        { error: "Este seguimiento forma parte del resultado firmado y no puede modificarse por separado." },
        { status: 409 },
      )
    }

    const { followUp, interconsultation } = parsed.data

    // Score derivado del ai_output guardado (server es la única fuente). null si
    // no hay análisis válido (p. ej. status summarized).
    const score = extractTriageScore(consultation.ai_output)
    const suggestion = computeInterconsultationSuggestion(score)
    const hasAnalysisScore = score !== null
    const now = new Date().toISOString()
    const followUpNotes = normalizeEmptyString(followUp.notes)
    const followUpDate = followUp.required ? (followUp.date ?? "").trim() : null

    // Interconsulta: la metadata de sugerencia (suggested_by_score/score/threshold)
    // SIEMPRE se recalcula server-side; el cliente solo aporta la decisión médica.
    const requestedSpecialty = interconsultation.specialty ?? null
    const previousSpecialty = consultation.interconsultation_specialty ?? null
    if (
      requestedSpecialty !== null &&
      requestedSpecialty !== previousSpecialty &&
      !SPECIALTIES.some((s) => s === requestedSpecialty)
    ) {
      return NextResponse.json({ error: "Elegí una especialidad del catálogo" }, { status: 400 })
    }
    // Preserve historical bytes; only an explicit catalog selection replaces them.
    const interconsultationSpecialty =
      requestedSpecialty === previousSpecialty ? previousSpecialty : canonicalSpecialty(requestedSpecialty)
    const interconsultationNotes = normalizeEmptyString(interconsultation.notes)
    const interconsultationDecision = interconsultation.decision
    const interconsultationDecidedAt = interconsultationDecision === "pending" ? null : now

    const { data: updated, error: updateError } = await supabase
      .from("consultations")
      .update({
        follow_up_required: followUp.required,
        follow_up_date: followUpDate,
        follow_up_notes: followUpNotes,
        interconsultation_suggested_by_score: suggestion.interconsultation_suggested_by_score,
        interconsultation_score: suggestion.interconsultation_score,
        interconsultation_threshold: hasAnalysisScore
          ? suggestion.interconsultation_threshold
          : INTERCONSULTATION_SCORE_THRESHOLD,
        interconsultation_decision: interconsultationDecision,
        interconsultation_specialty: interconsultationSpecialty,
        interconsultation_notes: interconsultationNotes,
        interconsultation_decided_at: interconsultationDecidedAt,
        last_activity_at: now,
      })
      .eq("id", id)
      .in("status", EDITABLE_STATUSES as unknown as string[])
      .select("id")
    if (updateError) {
      console.error("[api/consultations/:id/follow-up] update failed", { code: updateError.code })
      return NextResponse.json({ error: "Error interno" }, { status: 500 })
    }
    if (!updated || updated.length === 0) {
      return NextResponse.json(
        { error: "La consulta no admite registrar seguimiento en su estado actual" },
        { status: 409 },
      )
    }

    // Audit sin PHI: solo flags/metadatos. NUNCA el texto de notas/especialidad.
    const { error: auditError } = await supabase.from("audit_logs").insert({
      consultation_id: id,
      actor_id: user.id,
      action: "clinical_followup_updated",
      before: null,
      after: {
        status: consultation.status,
        followUpRequired: followUp.required,
        hasFollowUpDate: followUpDate !== null,
        hasFollowUpNotes: followUpNotes !== null,
        interconsultationDecision,
        interconsultationSuggestedByScore: suggestion.interconsultation_suggested_by_score,
        interconsultationScore: suggestion.interconsultation_score,
        interconsultationThreshold: hasAnalysisScore
          ? suggestion.interconsultation_threshold
          : INTERCONSULTATION_SCORE_THRESHOLD,
        hasInterconsultationSpecialty: interconsultationSpecialty !== null,
        hasInterconsultationNotes: interconsultationNotes !== null,
      },
    })
    if (auditError) {
      console.error("[api/consultations/:id/follow-up] audit insert failed", { code: auditError.code })
    }

    // Métrica de uso (Sesión 14): solo flags/decisión, sin notas/fecha/especialidad.
    await recordUsageEvent(supabase, {
      doctorId: user.id,
      consultationId: id,
      eventType: "followup_updated",
      metadata: {
        status: consultation.status,
        followUpRequired: followUp.required,
        hasFollowUpDate: followUpDate !== null,
        hasFollowUpNotes: followUpNotes !== null,
        interconsultationDecision,
        interconsultationSuggestedByScore: suggestion.interconsultation_suggested_by_score,
        hasInterconsultationNotes: interconsultationNotes !== null,
      },
    })

    return NextResponse.json({ success: true, consultationId: id, status: consultation.status })
  } catch (error) {
    console.error("[api/consultations/:id/follow-up] PATCH failed", {
      name: error instanceof Error ? error.name : "unknown",
    })
    return NextResponse.json({ error: "Error interno" }, { status: 500 })
  }
}
