import { guidedReferencesValid, guidedIssue, guidedText } from "@/lib/consultations/guided-review"
import { NextResponse, type NextRequest } from "next/server"
import { z } from "zod"
import { createClient } from "@/lib/supabase/server"
import { clinicalAnalysisSchema } from "@/lib/schemas/clinical-analysis"
import { partialReviewOperationSchema, partialReviewResponseSchema } from "@/lib/schemas/partial-review"
import { REQUIRED_SECTION_KEYS } from "@/lib/schemas/clinical-validation"
import { sectionOriginalToText } from "@/lib/consultations/section-text"
import { partialReviewAvailable } from "@/lib/consultations/partial-review-server"

const headers = { "Cache-Control": "private, no-store" }
const messages: Record<number, string> = {
  400: "Revisión inválida",
  401: "Volvé a ingresar. Conservá esta pestaña mientras revisás tu sesión.",
  403: "La cuenta no está habilitada",
  404: "No encontrada",
  409: "La revisión cambió o venció. Compará la versión guardada antes de continuar.",
  503: "No se pudo guardar ni recuperar la revisión pendiente",
}
const failure = (status: number, code?: string) =>
  NextResponse.json({ error: messages[status], ...(code ? { code } : {}) }, { status, headers })

async function handle(request: NextRequest, params: Promise<{ id: string }>, write: boolean) {
  try {
    const supabase = await createClient()
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser()
    if (authError || !user) return failure(401)
    const { data: doctor, error: doctorError } = await supabase
      .from("doctors")
      .select("deactivated_at")
      .eq("id", user.id)
      .maybeSingle()
    if (doctorError) return failure(503)
    if (!doctor || doctor.deactivated_at) return failure(403)
    const { id } = await params
    if (!z.string().uuid().safeParse(id).success) return failure(404)
    const { data: consultation, error } = await supabase
      .from("consultations")
      .select("ai_output")
      .eq("id", id)
      .eq("doctor_id", user.id)
      .maybeSingle()
    if (error) return failure(503)
    if (!consultation) return failure(404)
    if (!(await partialReviewAvailable(supabase))) return failure(503, "disabled")
    let operation: unknown = { kind: "read" }
    if (write) {
      const parsed = partialReviewOperationSchema.safeParse(await request.json().catch(() => null))
      if (!parsed.success) return failure(400)
      operation = parsed.data
      if ("content" in parsed.data) {
        if (
          parsed.data.content.schemaVersion === "partial-review.v2" ||
          ("medicalResult" in parsed.data.content && parsed.data.content.medicalResult)
        ) {
          const capability = await supabase.rpc("clinical_result_available")
          if (capability.error || capability.data !== true) return failure(503)
        }
        const analysis = clinicalAnalysisSchema.safeParse(consultation.ai_output)
        if (!analysis.success) return failure(409)
        if (parsed.data.content.schemaVersion === "partial-review.v3") {
          const capability = await supabase.rpc("guided_review_available")
          if (capability.error || capability.data !== true) return failure(503)
          for (const s of parsed.data.content.sections) {
            if (s.draft && !guidedReferencesValid(s.draft, analysis.data)) return failure(400)
            if (
              s.guided &&
              (!guidedReferencesValid(s.guided, analysis.data) ||
                guidedIssue(s.guided) ||
                s.action !== "edited" ||
                s.editedText.kind !== "text" ||
                s.editedText.value !== guidedText(s.guided, analysis.data))
            )
              return failure(400)
          }
        }
        // Normalizar incluso si un cliente envía la precarga como texto.
        for (const section of parsed.data.content.sections) {
          if (
            !("guided" in section && section.guided) &&
            section.editedText.kind === "text" &&
            section.editedText.value !== "" &&
            section.editedText.value === sectionOriginalToText(section.sectionKey, analysis.data)
          )
            section.editedText = { kind: "original" }
        }
      }
    }
    const { data, error: rpcError } = await supabase.rpc("ux04b_review", { p_id: id, p_request: operation })
    if (rpcError || !data) return failure(503)
    if (data.status !== 200) return failure(messages[data.status] ? data.status : 503)
    const analysis = clinicalAnalysisSchema.safeParse(data.analysis)
    if (!analysis.success) return failure(409)
    const { analysis: ignored, ...state } = data
    void ignored
    const response = partialReviewResponseSchema.safeParse({
      ...state,
      ...(state.content
        ? {
            originalTexts: Object.fromEntries(
              REQUIRED_SECTION_KEYS.map((key) => [key, sectionOriginalToText(key, analysis.data)]),
            ),
          }
        : {}),
    })
    if (!response.success) return failure(503)
    return NextResponse.json(response.data, { headers })
  } catch {
    return failure(503)
  }
}
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return handle(request, params, false)
}
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return handle(request, params, true)
}
