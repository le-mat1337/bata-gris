import { NextResponse, type NextRequest } from "next/server"
import { z } from "zod"
import { createClient } from "@/lib/supabase/server"
import { recordUsageEvent } from "@/lib/metrics/usage-events"
import { clinicalAnalysisSchema } from "@/lib/schemas/clinical-analysis"
import {
  CLINICAL_VALIDATION_VERSION,
  SECTION_LABELS,
  buildSectionOriginals,
  clinicalValidationRequestSchema,
  clinicalValidationSchema,
  editedTextSchema,
  type SectionKey,
  type SectionValidation,
  type ValidationAction,
} from "@/lib/schemas/clinical-validation"

/**
 * Validación médica obligatoria por sección (Sesión 7): ai_generated → validated.
 *
 * Reglas:
 * - Sesión obligatoria; cliente con sesión (anon key + cookies + RLS), NUNCA
 *   service role. Consulta inexistente o ajena → 404 (indistinguible a propósito).
 * - Solo se valida una consulta en `ai_generated` (409 en cualquier otro estado:
 *   draft/transcribed sin análisis, o ya validated — no se re-valida).
 * - El ai_output guardado debe validar con clinicalAnalysisSchema; si no, 409
 *   (no se firma una versión final sobre un análisis corrupto/legacy).
 * - El cliente manda DECISIONES (action/final editado/nota), nunca el análisis:
 *   el `original` de cada sección se reconstruye SIEMPRE desde el ai_output en
 *   DB. En `accepted` el final es la copia servidor del original; en `edited`
 *   el texto del médico; en `rejected` null + motivo obligatorio.
 * - sourceAiMetadata del request debe coincidir con ai_output.metadata (400 si
 *   no: el médico estaría validando una versión que no es la guardada).
 * - Se guarda doctor_validated_output + validation_notes + validated_at +
 *   status=validated. ai_output, structured_data, prompt_version y model_used
 *   NO se tocan (el update no incluye esas columnas).
 * - Audit log sin PHI: un `clinical_analysis_validated` general (conteos por
 *   acción) + un `clinical_section_validated` por sección (solo sectionKey y
 *   acción; nunca contenido clínico, notas ni transcripción).
 */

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
    const parsed = clinicalValidationRequestSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json({ error: "Payload inválido" }, { status: 400 })
    }

    const { data: consultation, error: lookupError } = await supabase
      .from("consultations")
      .select("id, status, ai_output")
      .eq("id", id)
      .maybeSingle()
    if (lookupError) {
      console.error("[api/consultations/:id/validate] lookup failed", { code: lookupError.code })
      return NextResponse.json({ error: "Error interno" }, { status: 500 })
    }
    if (!consultation) {
      return NextResponse.json({ error: "No encontrada" }, { status: 404 })
    }

    if (consultation.status !== "ai_generated") {
      // draft/transcribed: no hay análisis que validar; validated: no se re-valida.
      return NextResponse.json(
        { error: "La consulta no admite validación médica en su estado actual" },
        { status: 409 },
      )
    }

    const parsedAnalysis = clinicalAnalysisSchema.safeParse(consultation.ai_output)
    if (!parsedAnalysis.success) {
      console.error("[api/consultations/:id/validate] stored ai_output failed schema validation")
      return NextResponse.json(
        { error: "El análisis IA guardado no es válido; no puede firmarse una versión final sobre él" },
        { status: 409 },
      )
    }
    const analysis = parsedAnalysis.data

    // El médico debe estar validando EXACTAMENTE la versión guardada.
    if (
      parsed.data.sourceAiMetadata.promptVersion !== analysis.metadata.promptVersion ||
      parsed.data.sourceAiMetadata.modelUsed !== analysis.metadata.modelUsed
    ) {
      return NextResponse.json(
        { error: "La metadata del análisis no coincide con la versión guardada" },
        { status: 400 },
      )
    }

    // El request ya garantiza (Zod) exactamente las secciones requeridas, sin
    // duplicados. Los originales salen del ai_output en DB, nunca del cliente.
    const originals = buildSectionOriginals(analysis)
    const sections: SectionValidation[] = []
    for (const decision of parsed.data.sections) {
      const original = originals[decision.sectionKey]
      let final: unknown = null
      let note: string | undefined
      if (decision.action === "accepted") {
        final = original
      } else if (decision.action === "edited") {
        const edited = editedTextSchema.safeParse(decision.final)
        if (!edited.success) {
          return NextResponse.json({ error: "Payload inválido" }, { status: 400 })
        }
        final = edited.data
        note = decision.note || undefined
      } else {
        note = decision.note
      }
      sections.push({
        sectionKey: decision.sectionKey,
        label: SECTION_LABELS[decision.sectionKey],
        action: decision.action,
        original,
        final,
        ...(note !== undefined ? { note } : {}),
      })
    }

    const validatedAt = new Date().toISOString()
    const validationNotes = parsed.data.validationNotes || undefined
    const doctorValidatedOutput = clinicalValidationSchema.safeParse({
      sourceAiMetadata: {
        promptVersion: analysis.metadata.promptVersion,
        modelUsed: analysis.metadata.modelUsed,
      },
      sections,
      ...(validationNotes !== undefined ? { validationNotes } : {}),
      validatedByDoctorAt: validatedAt,
      validationVersion: CLINICAL_VALIDATION_VERSION,
    })
    if (!doctorValidatedOutput.success) {
      // No debería pasar: el objeto lo construyó el servidor. Si pasa, no se persiste nada.
      console.error("[api/consultations/:id/validate] built payload failed schema validation")
      return NextResponse.json({ error: "Error interno" }, { status: 500 })
    }

    // Update SOLO de las columnas de validación: ai_output no aparece acá.
    // El filtro extra por status evita una doble validación concurrente.
    const { data: updated, error: updateError } = await supabase
      .from("consultations")
      .update({
        doctor_validated_output: doctorValidatedOutput.data,
        validation_notes: validationNotes ?? null,
        validated_at: validatedAt,
        last_activity_at: validatedAt,
        status: "validated",
      })
      .eq("id", id)
      .eq("status", "ai_generated")
      .select("id")
    if (updateError) {
      console.error("[api/consultations/:id/validate] update failed", { code: updateError.code })
      return NextResponse.json({ error: "Error interno" }, { status: 500 })
    }
    if (!updated || updated.length === 0) {
      return NextResponse.json(
        { error: "La consulta no admite validación médica en su estado actual" },
        { status: 409 },
      )
    }

    const counts: Record<ValidationAction, number> = { accepted: 0, edited: 0, rejected: 0 }
    for (const section of sections) {
      counts[section.action] += 1
    }

    const auditRows = [
      {
        consultation_id: id,
        actor_id: user.id,
        action: "clinical_analysis_validated",
        before: { status: "ai_generated" },
        after: {
          status: "validated",
          sections: counts,
          validationVersion: CLINICAL_VALIDATION_VERSION,
        },
      },
      // Trazabilidad por sección sin PHI: solo qué sección y qué decisión.
      ...sections.map((section) => ({
        consultation_id: id,
        actor_id: user.id,
        action: "clinical_section_validated",
        before: { sectionKey: section.sectionKey as SectionKey, action: "ai_generated" },
        after: { sectionKey: section.sectionKey as SectionKey, action: section.action },
      })),
    ]
    const { error: auditError } = await supabase.from("audit_logs").insert(auditRows)
    if (auditError) {
      console.error("[api/consultations/:id/validate] audit insert failed", { code: auditError.code })
    }

    // Métrica de uso (Sesión 14): solo conteos por acción + estado final. NO se
    // guarda el contenido editado por el médico ni los motivos de rechazo.
    await recordUsageEvent(supabase, {
      doctorId: user.id,
      consultationId: id,
      eventType: "clinical_analysis_validated",
      metadata: { status: "validated", validationActionCounts: counts },
    })

    return NextResponse.json({ success: true, consultationId: id, status: "validated" })
  } catch (error) {
    console.error("[api/consultations/:id/validate] PATCH failed", {
      name: error instanceof Error ? error.name : "unknown",
    })
    return NextResponse.json({ error: "Error interno" }, { status: 500 })
  }
}
