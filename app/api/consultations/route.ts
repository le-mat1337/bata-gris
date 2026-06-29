import { NextResponse, type NextRequest } from "next/server"
import { z } from "zod"
import { createClient } from "@/lib/supabase/server"
import { buildPatientAdminUpdate, buildPatientInsert, hasPatientData } from "@/lib/consultations/mappers"
import { isValidBirthDate } from "@/lib/consultations/patient"
import { recordUsageEvent } from "@/lib/metrics/usage-events"

/**
 * Persistencia de consultas sobre Supabase (Sesión 4; payload rediseñado en
 * Sesión 5; ficha administrativa extendida en Sesión 12: la consulta nace
 * `draft` vacía, con paciente opcional).
 *
 * Reglas de seguridad:
 * - Cliente con sesión (anon key + cookies + RLS). NUNCA service role.
 * - `doctor_id` sale SIEMPRE de la sesión (`auth.getUser()`); cualquier
 *   doctorId/doctorNombre/doctorMatricula del body se ignora.
 * - La ficha administrativa del paciente se persiste en `patients` (protegida
 *   por RLS), pero NUNCA viaja a OpenAI, no se loguea ni entra al análisis IA.
 *   Zod (`.strict()`) rechaza cualquier campo inesperado.
 * - Sin PHI/PII en logs ni en mensajes de error: solo operación y código.
 */

const consultationPayloadSchema = z
  .object({
    patient: z
      .object({
        firstName: z.string().trim().max(150).optional(),
        lastName: z.string().trim().max(150).optional(),
        fullName: z.string().trim().max(300).optional(),
        dni: z.string().trim().max(50).optional(),
        birthDate: z
          .string()
          .trim()
          .refine((value) => isValidBirthDate(value), { message: "Fecha de nacimiento inválida" })
          .optional(),
        gender: z.enum(["female", "male", "non_binary", "other", "unknown"]).optional(),
        nationality: z.string().trim().max(100).optional(),
        address: z.string().trim().max(300).optional(),
        locality: z.string().trim().max(150).optional(),
        country: z.string().trim().max(100).optional(),
        postalCode: z.string().trim().max(20).optional(),
        phone: z.string().trim().max(50).optional(),
        email: z.string().trim().max(200).email().optional(),
        coverage: z.string().trim().max(300).optional(),
        coverageStatus: z.enum(["with_coverage", "without_coverage", "unknown"]).optional(),
        complementaryStudies: z.string().trim().max(5000).optional(),
      })
      .strict()
      .optional(),
  })
  .strict()

const LIST_SELECT =
  "id, status, created_at, structured_data, follow_up_required, interconsultation_decision, patient:patients(id, full_name, first_name, last_name, dni, age, birth_date, gender, nationality, address, locality, country, postal_code, phone, email, coverage, coverage_status, complementary_studies)"

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>

type AuthResult =
  | { supabase: SupabaseServerClient; doctorId: string; response: null }
  | { supabase: SupabaseServerClient; doctorId: null; response: NextResponse }

async function getAuthenticatedDoctor(): Promise<AuthResult> {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { supabase, doctorId: null, response: NextResponse.json({ error: "No autenticado" }, { status: 401 }) }
  }

  const { data: doctor, error } = await supabase.from("doctors").select("id").eq("id", user.id).maybeSingle()
  if (error) {
    console.error("[api/consultations] doctor lookup failed", { code: error.code })
    return { supabase, doctorId: null, response: NextResponse.json({ error: "Error interno" }, { status: 500 }) }
  }
  if (!doctor) {
    return {
      supabase,
      doctorId: null,
      response: NextResponse.json({ error: "Perfil de médico incompleto" }, { status: 403 }),
    }
  }

  return { supabase, doctorId: user.id, response: null }
}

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

    // Crear o reutilizar paciente. Reutiliza por DNI (dentro del médico, vía
    // RLS); sin datos identificatorios/administrativos la consulta queda sin
    // paciente asociado (anónima).
    let patientId: string | null = null
    const patientInput = payload.patient ?? {}
    const patientRow = buildPatientInsert(patientInput, doctorId)

    if (patientRow.dni) {
      const { data: existing, error: lookupError } = await supabase
        .from("patients")
        .select("id")
        .eq("dni", patientRow.dni)
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle()
      if (lookupError) {
        console.error("[api/consultations] patient lookup failed", { code: lookupError.code })
        return NextResponse.json({ error: "Error interno" }, { status: 500 })
      }
      patientId = existing?.id ?? null
    }

    if (patientId) {
      // Reuso por DNI: update conservador de la ficha administrativa. Solo pisa
      // campos que el formulario trae con valor nuevo; nunca borra con null lo
      // que el médico dejó vacío.
      const adminUpdate = buildPatientAdminUpdate(patientInput)
      if (adminUpdate) {
        const { error: updateError } = await supabase.from("patients").update(adminUpdate).eq("id", patientId)
        if (updateError) {
          console.error("[api/consultations] patient update failed", { code: updateError.code })
          return NextResponse.json({ error: "Error interno" }, { status: 500 })
        }
      }
    } else if (hasPatientData(patientRow)) {
      const { data: created, error: insertError } = await supabase
        .from("patients")
        .insert(patientRow)
        .select("id")
        .single()
      if (insertError) {
        console.error("[api/consultations] patient insert failed", { code: insertError.code })
        return NextResponse.json({ error: "Error interno" }, { status: 500 })
      }
      patientId = created.id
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
    console.error("[api/consultations] POST failed", { name: error instanceof Error ? error.name : "unknown" })
    return NextResponse.json({ error: "Error interno" }, { status: 500 })
  }
}

export async function GET() {
  try {
    const auth = await getAuthenticatedDoctor()
    if (auth.doctorId === null) return auth.response
    const { supabase } = auth

    // RLS garantiza que solo vuelven consultas propias.
    const { data, error } = await supabase
      .from("consultations")
      .select(LIST_SELECT)
      .order("created_at", { ascending: false })
    if (error) {
      console.error("[api/consultations] list failed", { code: error.code })
      return NextResponse.json({ error: "Error interno" }, { status: 500 })
    }

    return NextResponse.json({ consultations: data ?? [] })
  } catch (error) {
    console.error("[api/consultations] GET failed", { name: error instanceof Error ? error.name : "unknown" })
    return NextResponse.json({ error: "Error interno" }, { status: 500 })
  }
}
