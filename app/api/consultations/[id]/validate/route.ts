import { guidedReferencesValid, guidedText } from "@/lib/consultations/guided-review"
import { verifyICD11 } from "@/lib/clinical/terminology"
import { NextResponse, type NextRequest } from "next/server"
import { z } from "zod"
import { reviewTokenSchema } from "@/lib/schemas/partial-review"
import { partialReviewAvailable } from "@/lib/consultations/partial-review-server"
import { unpackReview } from "@/lib/consultations/partial-review"
import { reviewRequest } from "@/lib/consultations/review"
import { sectionOriginalToText } from "@/lib/consultations/section-text"
import { REQUIRED_SECTION_KEYS } from "@/lib/schemas/clinical-validation"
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

async function validate(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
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

    const { data: doctor, error: doctorError } = await supabase
      .from("doctors")
      .select("deactivated_at")
      .eq("id", user.id)
      .maybeSingle()
    if (doctorError) return NextResponse.json({ error: "Servicio no disponible" }, { status: 503 })
    if (!doctor || doctor.deactivated_at)
      return NextResponse.json({ error: "La cuenta no está habilitada" }, { status: 403 })
    const partialEnabled = await partialReviewAvailable(supabase)
    let token: z.infer<typeof reviewTokenSchema> | null = null
    let body: unknown
    try {
      body = await request.json()
    } catch {
      return NextResponse.json({ error: "Payload inválido" }, { status: 400 })
    }
    if (partialEnabled) {
      const envelope = z
        .object({ reviewToken: reviewTokenSchema, validation: clinicalValidationRequestSchema })
        .strict()
        .safeParse(body)
      if (!envelope.success) return NextResponse.json({ error: "Revisión inválida" }, { status: 400 })
      token = envelope.data.reviewToken
      body = envelope.data.validation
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
    if ("validationVersion" in parsed.data && parsed.data.validationVersion === "clinical-validation.v3") {
      const capability = await supabase.rpc("guided_review_available")
      if (capability.error || capability.data !== true)
        return NextResponse.json({ error: "Edición guiada no habilitada" }, { status: 503 })
    }

    if ("medicalResult" in parsed.data) {
      const { data: enabled, error } = await supabase.rpc("clinical_result_available")
      if (error || enabled !== true || !partialEnabled)
        return NextResponse.json({ error: "Resultado médico v2 no habilitado" }, { status: 503 })
      for (const diagnosis of parsed.data.medicalResult.diagnosticos) {
        const code = diagnosis.codificacion
        if (code?.estado !== "verificado") continue
        const verified = await verifyICD11(code.codigo, {
          clientId: process.env.WHO_ICD_CLIENT_ID ?? "",
          clientSecret: process.env.WHO_ICD_CLIENT_SECRET ?? "",
        })
        if (
          code.sistema !== verified.sistema ||
          code.version !== verified.version ||
          code.codigo !== verified.codigo ||
          code.descripcion !== verified.descripcion ||
          code.entidad !== verified.entidad ||
          verified.estado !== "verificado"
        )
          return NextResponse.json(
            {
              error:
                "No se pudo verificar el código seleccionado. Revisalo o elegí guardarlo explícitamente sin verificación.",
            },
            { status: 409 },
          )
        const { data: attested, error: attestError } = await supabase.rpc("clinical_term_attest", {
          p_code: verified,
          p_secret: process.env.CLINICAL_VERIFICATION_SECRET ?? "",
        })
        if (attestError || attested !== true)
          return NextResponse.json({ error: "Verificación de terminología no configurada" }, { status: 503 })
      }
    }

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
        if ("guided" in decision && decision.guided) {
          if (!guidedReferencesValid(decision.guided, analysis))
            return NextResponse.json(
              { error: "La edición no corresponde a la fuente guardada" },
              { status: 409 },
            )
          final = guidedText(decision.guided, analysis)
          if (final !== decision.final)
            return NextResponse.json({ error: "La vista previa cambió. Volvé a revisarla." }, { status: 409 })
        }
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
        ...("guided" in decision && decision.guided ? { guided: decision.guided } : {}),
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
      validationVersion:
        "validationVersion" in parsed.data ? parsed.data.validationVersion : CLINICAL_VALIDATION_VERSION,
      ...("medicalResult" in parsed.data ? { medicalResult: parsed.data.medicalResult } : {}),
    })
    if (!doctorValidatedOutput.success) {
      // No debería pasar: el objeto lo construyó el servidor. Si pasa, no se persiste nada.
      console.error("[api/consultations/:id/validate] built payload failed schema validation")
      return NextResponse.json({ error: "Error interno" }, { status: 500 })
    }

    if (partialEnabled && token) {
      const { data: current, error: readError } = await supabase.rpc("ux04b_review", { p_id: id })
      if (readError || !current)
        return NextResponse.json({ error: "Servicio no disponible" }, { status: 503 })
      if (current.status !== 200 || !current.content || current.state !== "active")
        return NextResponse.json(
          { error: "La revisión cambió o venció" },
          { status: current.status === 200 ? 409 : current.status },
        )
      const originalTexts = Object.fromEntries(
        REQUIRED_SECTION_KEYS.map((key) => [key, sectionOriginalToText(key, analysis)]),
      )
      const recovered = unpackReview(current.content, originalTexts)
      const savedRequest = reviewRequest(
        analysis,
        recovered.sections,
        recovered.notes,
        recovered.medicalResult,
      )
      // Previa ligada al trabajo efectivamente guardado; el borrador no reemplaza Zod clínico.
      const normalizedRequest = {
        ...("validationVersion" in parsed.data ? { validationVersion: parsed.data.validationVersion } : {}),
        ...("medicalResult" in parsed.data ? { medicalResult: parsed.data.medicalResult } : {}),
        sourceAiMetadata: parsed.data.sourceAiMetadata,
        sections: REQUIRED_SECTION_KEYS.map((key) => {
          const decision = parsed.data.sections.find((s) => s.sectionKey === key)!
          if (decision.action === "accepted") return { sectionKey: key, action: decision.action }
          return {
            sectionKey: key,
            action: decision.action,
            final: decision.action === "rejected" ? null : decision.final,
            ...(decision.note ? { note: decision.note } : {}),
            ...("guided" in decision && decision.guided ? { guided: decision.guided } : {}),
          }
        }),
        ...(parsed.data.validationNotes ? { validationNotes: parsed.data.validationNotes } : {}),
      }
      if (
        !savedRequest ||
        JSON.stringify(savedRequest) !==
          JSON.stringify(clinicalValidationRequestSchema.parse(normalizedRequest))
      )
        return NextResponse.json({ error: "Guardá y prepará una nueva vista previa" }, { status: 409 })
      const { data: closed, error: closeError } = await supabase.rpc("ux04b_validate", {
        p_id: id,
        p_token: token,
        p_output: doctorValidatedOutput.data,
      })
      if (closeError || !closed)
        return NextResponse.json({ error: "No se pudo comprobar la validación" }, { status: 503 })
      if (closed.status !== 200)
        return NextResponse.json(
          { error: "La revisión cambió. Revisá el estado guardado" },
          { status: closed.status },
        )
      const actionCounts: Record<ValidationAction, number> = { accepted: 0, edited: 0, rejected: 0 }
      for (const section of sections) actionCounts[section.action]++
      await recordUsageEvent(supabase, {
        consultationId: id,
        doctorId: user.id,
        eventType: "clinical_analysis_validated",
        metadata: { status: "validated", validationActionCounts: actionCounts },
      })
      return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "private, no-store" } })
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
    return NextResponse.json({ error: "No se pudo comprobar la validación" }, { status: 503 })
  }
}

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const response = await validate(request, context)
  response.headers.set("Cache-Control", "private, no-store")
  return response
}
