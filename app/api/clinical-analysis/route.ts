import { contextSnapshotSchema } from "@/lib/clinical/contracts"
import { buildContextPrompt, analysisContext } from "@/lib/prompts/clinical-analysis.v3"
import { NextResponse, type NextRequest } from "next/server"
import { generateObject } from "ai"
import { openai } from "@ai-sdk/openai"
import { z } from "zod"
import { createClient } from "@/lib/supabase/server"
import { clinicalAnalysisSchema } from "@/lib/schemas/clinical-analysis"
import {
  clinicalAnalysisProviderSchema,
  normalizeClinicalAnalysisGeneration,
} from "@/lib/schemas/clinical-analysis-provider"
import { computeInterconsultationSuggestion } from "@/lib/consultations/follow-up"
import { recordUsageEvent } from "@/lib/metrics/usage-events"
import {
  CLINICAL_ANALYSIS_MODEL,
  CLINICAL_ANALYSIS_PROMPT_VERSION,
  buildClinicalAnalysisPrompt,
} from "@/lib/prompts/clinical-analysis.v2"

/**
 * Análisis clínico orientativo (Sesión 6; entrada migrada en Sesión 8):
 * summarized → ai_generated. Reemplaza al legacy /api/ai-analysis (eliminado).
 *
 * Reglas:
 * - Sesión obligatoria; cliente con sesión (anon key + cookies + RLS), NUNCA
 *   service role. Consulta inexistente o ajena → 404 (indistinguible a propósito).
 * - El cliente solo manda consultationId. La entrada clínica es SIEMPRE el
 *   clinical_summary guardado en DB: no se acepta texto clínico del body, y
 *   NO se lee ninguna transcripción literal (deprecada — minimización legal).
 * - A OpenAI viaja únicamente el resumen clínico (sin nombre, DNI, cobertura
 *   ni ningún identificador del paciente).
 * - Output validado con Zod estricto; si OpenAI o Zod fallan, NO se persiste
 *   nada (nunca un análisis parcial).
 * - Se persiste: structured_data, ai_output (objeto completo + metadata),
 *   prompt_version, model_used, status = ai_generated. doctor_validated_output
 *   y validated_at siguen null hasta la validación médica (Sesión 7).
 * - Una consulta ai_generated NO se regenera (409): evita pisar ai_output.
 * - Sin PHI en logs ni audit log: ni resumen clínico, ni output IA; solo
 *   códigos/estado/operación.
 */

const bodySchema = z
  .object({
    consultationId: z.string().uuid(),
    contextId: z.string().uuid().optional(),
  })
  .strict()

async function generate(request: NextRequest) {
  try {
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
    const parsedBody = bodySchema.safeParse(body)
    if (!parsedBody.success) {
      return NextResponse.json({ error: "Payload inválido" }, { status: 400 })
    }
    const { consultationId } = parsedBody.data

    const { data: consultation, error: lookupError } = await supabase
      .from("consultations")
      .select("id, status, clinical_summary, summary_confirmed_at, analysis_context_id")
      .eq("id", consultationId)
      .maybeSingle()
    if (lookupError) {
      console.error("[api/clinical-analysis] lookup failed", { code: lookupError.code })
      return NextResponse.json({ error: "Error interno" }, { status: 500 })
    }
    if (!consultation) {
      return NextResponse.json({ error: "No encontrada" }, { status: 404 })
    }

    if (consultation.status !== "summarized") {
      // Incluye ai_generated (no se regenera, para no pisar ai_output) y el
      // legacy `transcribed` (formato anterior sin resumen clínico).
      return NextResponse.json(
        { error: "La consulta no admite generar análisis en su estado actual" },
        { status: 409 },
      )
    }

    const clinicalSummary =
      typeof consultation.clinical_summary === "string" ? consultation.clinical_summary.trim() : ""
    if (!clinicalSummary) {
      return NextResponse.json({ error: "La consulta no tiene resumen clínico confirmado" }, { status: 409 })
    }

    // El check de la key va después de las validaciones de estado para que
    // 404/409 sean diagnosticables aun sin OpenAI configurado.
    if (!process.env.OPENAI_API_KEY) {
      return NextResponse.json(
        {
          code: "ANALYSIS_GENERATION_FAILED",
          error:
            "El análisis orientativo no está disponible en este momento. Tu resumen sigue guardado. Contactá al administrador si el problema continúa.",
        },
        { status: 503 },
      )
    }

    const { data: enabled } = await supabase.rpc("clinical_result_available")
    let snapshot = null
    if (enabled) {
      if (!parsedBody.data.contextId || parsedBody.data.contextId !== consultation.analysis_context_id)
        return NextResponse.json({ error: "Confirmá el contexto antes del análisis" }, { status: 409 })
      const { data } = await supabase
        .from("clinical_contexts")
        .select("*")
        .eq("id", parsedBody.data.contextId)
        .maybeSingle()
      const parsed = contextSnapshotSchema.safeParse(data)
      if (!parsed.success || parsed.data.original_summary !== consultation.clinical_summary)
        return NextResponse.json(
          { error: "Contexto no disponible o resumen modificado; confirmá nuevamente el contexto" },
          { status: 409 },
        )
      snapshot = parsed.data
    }
    const version = snapshot ? "clinical-analysis.v3" : CLINICAL_ANALYSIS_PROMPT_VERSION
    const { system, prompt } = snapshot
      ? buildContextPrompt(snapshot)
      : buildClinicalAnalysisPrompt(clinicalSummary)

    const { data: claim, error: claimError } = await supabase.rpc("consultation_analysis_claim", {
      p_id: consultationId,
      p_summary_at: consultation.summary_confirmed_at,
      p_context: consultation.analysis_context_id,
    })
    if (claimError || !claim)
      return NextResponse.json(
        { error: "No se pudo comprobar si hay un análisis en curso." },
        { status: 503 },
      )
    if (claim.status !== 200)
      return NextResponse.json(
        {
          error: "La consulta cambió o tiene un análisis en proceso. Comprobá el estado guardado.",
          code: claim.code,
        },
        { status: claim.status },
      )
    const releaseFailure = () =>
      supabase.rpc("consultation_analysis_failed", { p_id: consultationId, p_token: claim.token })

    let generated: unknown
    try {
      const result = await generateObject({
        model: openai(CLINICAL_ANALYSIS_MODEL, { structuredOutputs: true }),
        schema: clinicalAnalysisProviderSchema,
        system,
        prompt,
        temperature: 0.2,
      })
      generated = normalizeClinicalAnalysisGeneration(result.object)
    } catch (error) {
      await releaseFailure()
      console.error("[api/clinical-analysis] generation failed", {
        name: error instanceof Error ? error.name : "unknown",
      })
      return NextResponse.json(
        {
          error: "No se pudo generar el análisis clínico. Podés volver a intentarlo.",
          code: "ANALYSIS_GENERATION_FAILED",
        },
        { status: 502 },
      )
    }

    // Doble validación deliberada: generateObject ya validó la generación,
    // acá se valida el objeto COMPLETO a persistir (incluida la metadata).
    // Si no valida, se descarta todo: nunca se guarda un análisis parcial.
    const fullAnalysis = clinicalAnalysisSchema.safeParse({
      ...(generated as Record<string, unknown>),
      ...(snapshot ? { longitudinalContext: analysisContext(snapshot) } : {}),
      metadata: {
        promptVersion: version,
        modelUsed: CLINICAL_ANALYSIS_MODEL,
      },
    })
    if (!fullAnalysis.success) {
      await releaseFailure()
      console.error("[api/clinical-analysis] output schema validation failed")
      return NextResponse.json(
        { error: "No se pudo generar el análisis clínico", code: "ANALYSIS_GENERATION_FAILED" },
        { status: 502 },
      )
    }

    // Sugerencia orientativa de interconsulta por score (Sesión 13). Es
    // metadata derivada del análisis recién validado, NO una decisión médica:
    // si score >= umbral queda `pending` para que el médico decida; si no,
    // `not_applicable`. No modifica ai_output (columnas separadas).
    const suggestion = computeInterconsultationSuggestion(fullAnalysis.data.analysis.triage.scoreNumerico)

    const now = new Date().toISOString()
    let update = supabase
      .from("consultations")
      .update({
        structured_data: fullAnalysis.data.structuredData,
        ai_output: fullAnalysis.data,
        prompt_version: version,
        model_used: CLINICAL_ANALYSIS_MODEL,
        status: "ai_generated",
        ai_generated_at: now,
        last_activity_at: now,
        interconsultation_suggested_by_score: suggestion.interconsultation_suggested_by_score,
        interconsultation_score: suggestion.interconsultation_score,
        interconsultation_threshold: suggestion.interconsultation_threshold,
        interconsultation_decision: suggestion.interconsultation_decision,
      })
      .eq("id", consultationId)
      .eq("status", "summarized")
    // Token técnico existente; nunca filtrar por texto clínico en la URL de PostgREST.
    update =
      consultation.summary_confirmed_at === null
        ? update.is("summary_confirmed_at", null)
        : update.eq("summary_confirmed_at", consultation.summary_confirmed_at)
    if (snapshot) update = update.eq("analysis_context_id", snapshot.id)
    const { data: updated, error: updateError } = await update.select("id").maybeSingle()
    if (updateError) {
      console.error("[api/clinical-analysis] update failed", { code: updateError.code })
      return NextResponse.json({ error: "Error interno" }, { status: 500 })
    }

    if (!updated) {
      await releaseFailure()
      return NextResponse.json(
        { error: "La consulta cambió durante la generación. Consultá el estado guardado." },
        { status: 409 },
      )
    }

    const { error: auditError } = await supabase.from("audit_logs").insert({
      consultation_id: consultationId,
      actor_id: user.id,
      action: "clinical_analysis_generated",
      before: { status: "summarized" },
      after: {
        status: "ai_generated",
        promptVersion: version,
        modelUsed: CLINICAL_ANALYSIS_MODEL,
        interconsultationSuggestedByScore: suggestion.interconsultation_suggested_by_score,
        interconsultationScore: suggestion.interconsultation_score,
        interconsultationThreshold: suggestion.interconsultation_threshold,
      },
    })
    if (auditError) {
      console.error("[api/clinical-analysis] audit insert failed", { code: auditError.code })
    }

    // Métrica de uso (Sesión 14): best-effort, sin output IA ni contenido
    // clínico. Solo metadata técnica de la generación.
    await recordUsageEvent(supabase, {
      doctorId: user.id,
      consultationId,
      eventType: "clinical_analysis_generated",
      metadata: {
        status: "ai_generated",
        promptVersion: version,
        modelUsed: CLINICAL_ANALYSIS_MODEL,
        interconsultationSuggestedByScore: suggestion.interconsultation_suggested_by_score,
        interconsultationScore: suggestion.interconsultation_score,
      },
    })

    return NextResponse.json({ success: true, consultationId, status: "ai_generated" })
  } catch (error) {
    console.error("[api/clinical-analysis] POST failed", {
      name: error instanceof Error ? error.name : "unknown",
    })
    return NextResponse.json({ error: "Error interno" }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  const response = await generate(request)
  response.headers.set("Cache-Control", "private, no-store")
  return response
}
