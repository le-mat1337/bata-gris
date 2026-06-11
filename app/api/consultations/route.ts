import { NextResponse, type NextRequest } from "next/server"
import { z } from "zod"
import { createClient } from "@/lib/supabase/server"
import { buildPatientInsert, buildStructuredData } from "@/lib/consultations/mappers"

/**
 * Persistencia de consultas sobre Supabase (Sesión 4).
 *
 * Reglas de seguridad:
 * - Cliente con sesión (anon key + cookies + RLS). NUNCA service role.
 * - `doctor_id` sale SIEMPRE de la sesión (`auth.getUser()`); cualquier
 *   doctorId/doctorNombre/doctorMatricula del body se ignora.
 * - Sin PHI en logs ni en mensajes de error: solo operación y código.
 */

// Campos clínicos: texto libre legacy. "no informa" se guarda literal,
// nunca se interpreta como negación/ausencia.
const clinicalText = z.string().max(20000).optional()

const consultationPayloadSchema = z.object({
  // Identidad del paciente (lo único que se persiste en `patients`).
  // Domicilio/Telefono/Email/nacionalidad/persona a cargo llegan del form
  // legacy pero NO están en el schema: Zod los descarta (PII no modelada).
  nombreApellido: z.string().max(300).optional(),
  pteid: z.string().max(50).optional(),
  edad: z.number().int().min(0).max(130).optional(),
  genero: z.string().max(20).optional(),
  cobertura: z.string().max(300).optional(),

  // Datos clínicos → structured_data
  motivoConsulta: clinicalText,
  sintomas: clinicalText,
  alergias: clinicalText,
  medicamentosActuales: clinicalText,
  habitosToxicos: clinicalText,
  antecedentesQuirurgicos: clinicalText,
  enfermedadesPreexistentes: clinicalText,
  antecedentesFamiliares: clinicalText,
  estudiosComplementarios: clinicalText,
  diagnosticoPresuntivo: clinicalText,
  planTerapeutico: clinicalText,

  // Transcripción y análisis IA legacy
  transcripcion: z.string().max(200000).optional(),
  analisisIA: z.record(z.unknown()).nullish(),
})

const LIST_SELECT =
  "id, status, created_at, structured_data, patient:patients(id, full_name, dni, age, sex, coverage)"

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
    // RLS); sin datos de identidad la consulta queda sin paciente asociado.
    let patientId: string | null = null
    const patientRow = buildPatientInsert(payload, doctorId)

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

    if (!patientId && (patientRow.full_name || patientRow.dni)) {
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

    // El flujo legacy dispara el análisis IA antes de guardar: si llegó
    // analisisIA la consulta nace ai_generated; si no, draft. La validación
    // médica por sección (doctor_validated_output) es de Sesiones 5–7.
    const hasAiOutput = payload.analisisIA != null && Object.keys(payload.analisisIA).length > 0

    const { data: consultation, error: consultationError } = await supabase
      .from("consultations")
      .insert({
        doctor_id: doctorId,
        patient_id: patientId,
        status: hasAiOutput ? "ai_generated" : "draft",
        original_transcript: payload.transcripcion ?? "",
        corrected_transcript: null,
        structured_data: buildStructuredData(payload),
        ai_output: payload.analisisIA ?? {},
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
      action: "created",
      before: null,
      after: { status: hasAiOutput ? "ai_generated" : "draft", patient_linked: patientId !== null },
    })
    if (auditError) {
      console.error("[api/consultations] audit insert failed", { code: auditError.code })
    }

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
