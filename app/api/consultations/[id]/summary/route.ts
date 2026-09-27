import { NextResponse, type NextRequest } from "next/server"
import { z } from "zod"
import { createClient } from "@/lib/supabase/server"
import { clinicalSummaryConfirmSchema } from "@/lib/schemas/clinical-summary"
import { recordUsageEvent } from "@/lib/metrics/usage-events"
import type { InputMode } from "@/lib/metrics/types"

/**
 * Confirmación médica del RESUMEN CLÍNICO (Sesión 8): draft → summarized.
 * Reemplaza conceptualmente a PATCH /api/consultations/[id]/transcription
 * (eliminado): desde la minimización legal NO se persiste transcripción
 * literal, solo el resumen clínico no literal validado por el médico.
 *
 * Reglas:
 * - Sesión obligatoria; cliente con sesión (anon key + cookies + RLS),
 *   NUNCA service role. Consulta inexistente o ajena → RLS la oculta → 404.
 * - Recibe SOLO { clinicalSummary } (Zod estricto: campos extra ⇒ 400).
 * - Acepta confirmar/editar el resumen desde `draft` o desde `summarized`
 *   (re-edición antes del análisis). NO desde `ai_generated`/`validated`
 *   (409: no se pisa una consulta ya analizada/validada). `transcribed` es
 *   legacy: tampoco admite confirmar resumen por acá.
 * - NO escribe original_transcript ni corrected_transcript (deprecadas).
 * - Sin PHI en logs ni audit log: nunca el contenido del resumen; solo la
 *   transición de estado y un flag de presencia.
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
    const parsed = clinicalSummaryConfirmSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json({ error: "Payload inválido" }, { status: 400 })
    }

    const { data: consultation, error: lookupError } = await supabase
      .from("consultations")
      .select("id, status, clinical_summary, summary_confirmed_at")
      .eq("id", id)
      .maybeSingle()
    if (lookupError) {
      console.error("[api/consultations/:id/summary] lookup failed", { code: lookupError.code })
      return NextResponse.json({ error: "Error interno" }, { status: 500 })
    }
    if (!consultation) {
      return NextResponse.json({ error: "No encontrada" }, { status: 404 })
    }

    // Solo se confirma/edita el resumen desde draft o summarized. Una consulta
    // ya analizada/validada (o legacy `transcribed`) no se pisa por acá.
    if (consultation.status !== "draft" && consultation.status !== "summarized") {
      return NextResponse.json(
        { error: "La consulta no admite confirmar el resumen clínico" },
        { status: 409 },
      )
    }

    // Repetir exactamente lo ya confirmado no vuelve a transicionar ni registra eventos duplicados.
    if (
      consultation.status === "summarized" &&
      consultation.clinical_summary === parsed.data.clinicalSummary
    ) {
      return NextResponse.json({ success: true, consultationId: id, status: "summarized" })
    }

    if (consultation.summary_confirmed_at !== (parsed.data.expectedSummaryAt ?? null)) {
      return NextResponse.json(
        { error: "El resumen cambió. Compará la versión guardada antes de confirmar." },
        { status: 409 },
      )
    }

    // Métrica técnica de uso (Sesión 14): modalidad de carga + duración de
    // grabación. NO es contenido clínico ni transcripción. Si no llegan, se
    // asume carga manual sin grabación (inputMode 'manual', duración 0). El
    // schema ya validó defensivamente la duración (negativa/absurda ⇒ 400).
    const inputMode: InputMode = parsed.data.inputMode ?? "manual"
    const recordingDurationSeconds = parsed.data.recordingDurationSeconds ?? 0
    const previousConfirmation = consultation.summary_confirmed_at
      ? new Date(consultation.summary_confirmed_at).getTime()
      : 0
    const now = new Date(Math.max(Date.now(), previousConfirmation + 1)).toISOString()

    let update = supabase
      .from("consultations")
      .update({
        clinical_summary: parsed.data.clinicalSummary,
        analysis_context_id: null,
        status: "summarized",
        input_mode: inputMode,
        recording_duration_seconds: recordingDurationSeconds,
        summary_confirmed_at: now,
        last_activity_at: now,
      })
      .eq("id", id)
      .eq("status", consultation.status)
    // Comparación atómica con timestamp existente: no poner contenido clínico en filtros/URLs.
    // Ni otro resumen ni un análisis concurrente pueden ser pisados.
    update =
      consultation.summary_confirmed_at === null
        ? update.is("summary_confirmed_at", null)
        : update.eq("summary_confirmed_at", consultation.summary_confirmed_at)
    const { data: updated, error: updateError } = await update.select("id").maybeSingle()
    if (updateError) {
      console.error("[api/consultations/:id/summary] update failed", { code: updateError.code })
      return NextResponse.json({ error: "Error interno" }, { status: 500 })
    }

    if (!updated) {
      return NextResponse.json(
        { error: "La consulta cambió mientras se confirmaba el resumen. Consultá el estado guardado." },
        { status: 409 },
      )
    }

    // Audit sin PHI: nunca el contenido del resumen, solo transición + flag.
    const { error: auditError } = await supabase.from("audit_logs").insert({
      consultation_id: id,
      actor_id: user.id,
      action: "clinical_summary_confirmed",
      before: { status: consultation.status },
      after: { status: "summarized", clinicalSummaryPresent: true },
    })
    if (auditError) {
      console.error("[api/consultations/:id/summary] audit insert failed", { code: auditError.code })
    }

    // Eventos de uso (best-effort, sin PHI). El evento NO guarda el resumen.
    const usedAudio = inputMode === "audio" || inputMode === "mixed"
    const usedManual = inputMode === "manual" || inputMode === "mixed"
    await recordUsageEvent(supabase, {
      doctorId: user.id,
      consultationId: id,
      eventType: "clinical_summary_confirmed",
      durationSeconds: recordingDurationSeconds > 0 ? recordingDurationSeconds : null,
      metadata: { status: "summarized", inputMode, hasRecordingDuration: recordingDurationSeconds > 0 },
    })
    if (usedAudio) {
      await recordUsageEvent(supabase, {
        doctorId: user.id,
        consultationId: id,
        eventType: "recording_used",
        durationSeconds: recordingDurationSeconds > 0 ? recordingDurationSeconds : null,
        metadata: { inputMode },
      })
    }
    if (usedManual) {
      await recordUsageEvent(supabase, {
        doctorId: user.id,
        consultationId: id,
        eventType: "manual_input_used",
        metadata: { inputMode },
      })
    }

    return NextResponse.json({ success: true, consultationId: id, status: "summarized" })
  } catch (error) {
    console.error("[api/consultations/:id/summary] PATCH failed", {
      name: error instanceof Error ? error.name : "unknown",
    })
    return NextResponse.json({ error: "Error interno" }, { status: 500 })
  }
}
