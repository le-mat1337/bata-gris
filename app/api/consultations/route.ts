import { NextResponse, type NextRequest } from "next/server"
import { consultationPayloadSchema } from "@/lib/patients/schema"
import { getAuthenticatedDoctor, writePatient } from "@/lib/patients/server"
import { searchConsultations } from "@/lib/patients/search"
import { buildPatientInsert, hasPatientData } from "@/lib/consultations/mappers"
import { recordUsageEvent } from "@/lib/metrics/usage-events"

/**
 * Persistencia de consultas sobre Supabase (Sesión 4; payload rediseñado en
 * Sesión 5; ficha administrativa extendida en Sesión 12: la consulta nace
 * `draft` vacía, con paciente opcional).
 *
 * Reglas de seguridad:
 * - Cliente con sesión (anon key + cookies + RLS). NUNCA service role.
 * - `doctor_id` sale SIEMPRE de la sesión (`auth.getUser()`); cualquier
 *   campo extra del body se rechaza.
 * - La ficha administrativa del paciente se persiste en `patients` (protegida
 *   por RLS), pero NUNCA viaja a OpenAI, no se loguea ni entra al análisis IA.
 *   Zod (`.strict()`) rechaza cualquier campo inesperado.
 * - Sin PHI/PII en logs ni en mensajes de error: solo operación y código.
 */

export async function POST(request: NextRequest) {
  try {
    const auth = await getAuthenticatedDoctor()
    if (auth.doctorId === null) return auth.response
    const { supabase, doctorId } = auth

    let body: unknown
    try {
      body = await request.json()
    } catch {
      return NextResponse.json({ error: "Payload inválido" }, { status: 400 })
    }

    const parsed = consultationPayloadSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json({ error: "Payload inválido" }, { status: 400 })
    }
    const payload = parsed.data

    if (payload.operationId) {
      if (payload.patient.kind === "new")
        return NextResponse.json({ error: "Guardá la ficha antes de iniciar" }, { status: 400 })
      const { data, error } = await supabase.rpc("consultation_start", {
        p_operation: payload.operationId,
        p_patient: payload.patient.kind === "existing" ? payload.patient.patientId : null,
      })
      if (error || !data)
        return NextResponse.json({ error: "No se pudo comprobar el inicio de la consulta" }, { status: 503 })
      return NextResponse.json(data, {
        status: data.status,
        headers: { "Cache-Control": "private, no-store" },
      })
    }

    // Seleccionar solo vincula. Nunca actualiza la ficha por DNI/nombre.
    let patientId: string | null = null
    if (payload.patient.kind === "existing") {
      const { data, error } = await supabase
        .from("patients")
        .select("id")
        .eq("id", payload.patient.patientId)
        .maybeSingle()
      if (error) return NextResponse.json({ error: "No se pudo comprobar el paciente" }, { status: 500 })
      if (!data) return NextResponse.json({ error: "Paciente no disponible" }, { status: 404 })
      patientId = data.id
    } else if (payload.patient.kind === "new") {
      const row = buildPatientInsert(payload.patient.data, doctorId)
      if (!hasPatientData(row))
        return NextResponse.json(
          { error: "Completá algún dato o elegí continuar sin identificar" },
          { status: 400 },
        )
      const { doctor_id: owner, ...adminData } = row
      void owner
      const result = await writePatient(supabase, adminData, {
        confirmDocumentMatch: payload.patient.confirmDocumentMatch,
      })
      if (result.response) return result.response
      patientId = result.patient.id
    }

    // La consulta nace draft y vacía. El resumen clínico se guarda recién
    // cuando el médico lo confirma (PATCH /:id/summary) y la IA no se dispara
    // en ningún punto de este flujo. Desde la Sesión 8 NO se persiste
    // transcripción literal: las columnas *_transcript quedan deprecadas y se
    // dejan en su default (no se escriben).
    const { data: consultation, error: consultationError } = await supabase
      .from("consultations")
      .insert({
        doctor_id: doctorId,
        patient_id: patientId,
        status: "draft",
        clinical_summary: null,
        structured_data: {},
        ai_output: {},
        doctor_validated_output: null,
        validation_notes: null,
        prompt_version: "",
        model_used: "",
      })
      .select("id")
      .single()
    if (consultationError) {
      console.error("[api/consultations] consultation insert failed", { code: consultationError.code })
      return NextResponse.json({ error: "Error interno" }, { status: 500 })
    }

    // Audit log mínimo (append-only, sin PHI). Si falla no se aborta el
    // guardado: se registra el código y se sigue.
    const { error: auditError } = await supabase.from("audit_logs").insert({
      consultation_id: consultation.id,
      actor_id: doctorId,
      action: "consultation_created",
      before: null,
      after: { status: "draft", patient_linked: patientId !== null },
    })
    if (auditError) {
      console.error("[api/consultations] audit insert failed", { code: auditError.code })
    }

    // Métrica de uso (Sesión 14): evento técnico append-only, sin PHI. Es
    // best-effort: si falla NO aborta la creación de la consulta. La consulta
    // nace con last_activity_at = now() por default de columna.
    await recordUsageEvent(supabase, {
      doctorId,
      consultationId: consultation.id,
      eventType: "consultation_created",
      metadata: { status: "draft" },
    })

    return NextResponse.json({ success: true, consultationId: consultation.id, patientId })
  } catch (error) {
    console.error("[api/consultations] POST failed", {
      name: error instanceof Error ? error.name : "unknown",
    })
    return NextResponse.json({ error: "Error interno" }, { status: 500 })
  }
}

// Compatibilidad de lectura: primera página acotada. Búsquedas sensibles por POST.
export async function GET() {
  return searchConsultations({})
}
