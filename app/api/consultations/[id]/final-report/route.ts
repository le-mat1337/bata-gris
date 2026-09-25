import { documentLabel, contactOwnerLabel } from "@/lib/patients/presentation"
import { countryName } from "@/lib/patients/countries"
import { NextResponse } from "next/server"
import { z } from "zod"
import { createClient } from "@/lib/supabase/server"
import { clinicalAnalysisSchema } from "@/lib/schemas/clinical-analysis"
import { clinicalValidationSchema } from "@/lib/schemas/clinical-validation"
import { buildFinalReportData } from "@/lib/reports/final-report-data"
import { renderFinalReportPdf } from "@/lib/reports/final-report-renderer"
import { recordUsageEvent } from "@/lib/metrics/usage-events"
import { buildFullName, resolvePatientAge } from "@/lib/consultations/patient"
import {
  INTERCONSULTATION_DECISIONS,
  type InterconsultationDecision,
} from "@/lib/consultations/follow-up"
import type { PatientCoverageStatus, PatientGender } from "@/lib/consultations/types"

/**
 * Descarga del informe clínico validado en PDF (Sesión 10).
 *
 * Reglas de seguridad/privacidad:
 * - Sesión obligatoria; cliente con sesión (anon key + cookies + RLS), NUNCA
 *   service role. Consulta inexistente o ajena → 404 (indistinguible a propósito).
 * - Solo consultas `validated` (409 en cualquier otro estado). El
 *   doctor_validated_output debe validar con clinicalValidationSchema (409 si no).
 * - El PDF se genera ON-DEMAND y NO se persiste (ni en disco ni en Supabase).
 * - NO lee ni incluye transcripción literal (original_transcript /
 *   corrected_transcript deprecadas, Sesión 8): solo clinical_summary + la
 *   salida validada por el médico.
 * - Sin PHI/PII en logs: solo operación y código. El contenido del PDF nunca se
 *   loguea. Sin caché (Cache-Control: no-store).
 * - Audit log append-only sin PHI: solo el evento de descarga.
 */

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

// No se seleccionan original_transcript / corrected_transcript (deprecadas).
const REPORT_SELECT =
  "id, status, created_at, validated_at, clinical_summary, ai_output, doctor_validated_output, validation_notes, prompt_version, model_used, follow_up_required, follow_up_date, follow_up_notes, interconsultation_decision, interconsultation_specialty, interconsultation_notes, patient:patients(full_name, first_name, last_name, dni, document_type, document_country, contact_owner, responsible_name, responsible_relationship, no_contact, apartment, age, birth_date, gender, nationality, address, locality, country, postal_code, phone, email, coverage, coverage_status, complementary_studies)"

interface PatientRow {
  full_name: string | null
  first_name: string | null
  last_name: string | null
  document_type?: string | null
  document_country?: string | null
  contact_owner?: string | null
  responsible_name?: string | null
  responsible_relationship?: string | null
  no_contact?: boolean
  apartment?: string | null
  dni: string | null
  age: number | null
  birth_date: string | null
  gender: PatientGender | null
  nationality: string | null
  address: string | null
  locality: string | null
  country: string | null
  postal_code: string | null
  phone: string | null
  email: string | null
  coverage: string | null
  coverage_status: PatientCoverageStatus | null
  complementary_studies: string | null
}

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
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

    const { data: consultation, error: lookupError } = await supabase
      .from("consultations")
      .select(REPORT_SELECT)
      .eq("id", id)
      .maybeSingle()
    if (lookupError) {
      console.error("[api/consultations/:id/final-report] lookup failed", {
        code: lookupError.code,
      })
      return NextResponse.json({ error: "Error interno" }, { status: 500 })
    }
    if (!consultation) {
      return NextResponse.json({ error: "No encontrada" }, { status: 404 })
    }

    if (consultation.status !== "validated") {
      return NextResponse.json(
        { error: "La consulta no tiene un informe validado disponible" },
        { status: 409 },
      )
    }

    const parsedValidation = clinicalValidationSchema.safeParse(
      consultation.doctor_validated_output,
    )
    if (!parsedValidation.success) {
      console.error(
        "[api/consultations/:id/final-report] doctor_validated_output failed schema validation",
      )
      return NextResponse.json(
        {
          error: "La versión validada guardada no es interpretable; no puede generarse el informe",
        },
        { status: 409 },
      )
    }

    // ai_output es best-effort: alimenta el render rico de las secciones
    // aceptadas. Si no valida, el builder cae al serializador genérico.
    const parsedAnalysis = clinicalAnalysisSchema.safeParse(consultation.ai_output)
    const analysis = parsedAnalysis.success ? parsedAnalysis.data : null

    // El médico autenticado es el dueño de la consulta (RLS). Sus datos salen de
    // `doctors` por su propio id, nunca del cliente.
    const { data: doctor, error: doctorError } = await supabase
      .from("doctors")
      .select("name, license_number, email")
      .eq("id", user.id)
      .maybeSingle()
    if (doctorError) {
      console.error("[api/consultations/:id/final-report] doctor lookup failed", {
        code: doctorError.code,
      })
      return NextResponse.json({ error: "Error interno" }, { status: 500 })
    }
    if (!doctor) {
      console.error("[api/consultations/:id/final-report] doctor profile missing")
      return NextResponse.json({ error: "Error interno" }, { status: 500 })
    }

    // PostgREST devuelve la relación como objeto (o null); por falta de tipos
    // generados puede inferirse como array. Se normalizan ambos casos.
    const rawPatient: unknown = consultation.patient
    const patient = (
      Array.isArray(rawPatient) ? (rawPatient[0] ?? null) : rawPatient
    ) as PatientRow | null

    const interconsultationDecision: InterconsultationDecision =
      INTERCONSULTATION_DECISIONS.includes(
        consultation.interconsultation_decision as InterconsultationDecision,
      )
        ? (consultation.interconsultation_decision as InterconsultationDecision)
        : "not_applicable"

    const reportData = buildFinalReportData({
      consultationId: consultation.id,
      createdAt: consultation.created_at,
      validatedAt: consultation.validated_at,
      clinicalSummary:
        typeof consultation.clinical_summary === "string" &&
        consultation.clinical_summary.trim().length > 0
          ? consultation.clinical_summary
          : null,
      validationNotes:
        typeof consultation.validation_notes === "string" &&
        consultation.validation_notes.trim().length > 0
          ? consultation.validation_notes
          : null,
      validation: parsedValidation.data,
      analysis,
      doctor: { name: doctor.name, licenseNumber: doctor.license_number, email: doctor.email },
      patient: patient
        ? {
            fullName: buildFullName(patient.first_name, patient.last_name, patient.full_name),
            dni: patient.dni,
            documentLabel: documentLabel(patient),
            contactOwner: contactOwnerLabel(patient),
            apartment: patient.apartment,
            age: resolvePatientAge(patient.birth_date, patient.age),
            birthDate: patient.birth_date,
            gender: patient.gender,
            nationality: patient.nationality,
            address: patient.address,
            locality: patient.locality,
            country: countryName(patient.country),
            postalCode: patient.postal_code,
            phone: patient.phone,
            email: patient.email,
            coverage: patient.coverage,
            coverageStatus: patient.coverage_status,
            complementaryStudies: patient.complementary_studies,
          }
        : null,
      followUp: {
        required:
          typeof consultation.follow_up_required === "boolean"
            ? consultation.follow_up_required
            : null,
        date: consultation.follow_up_date ?? null,
        notes: consultation.follow_up_notes ?? null,
        interconsultationDecision,
        interconsultationSpecialty: consultation.interconsultation_specialty ?? null,
        interconsultationNotes: consultation.interconsultation_notes ?? null,
      },
    })

    const pdfBuffer = await renderFinalReportPdf(reportData)

    // Audit log mínimo (append-only, sin PHI ni contenido del informe). Si falla
    // no se aborta la descarga: se registra el código y se sigue.
    const { error: auditError } = await supabase.from("audit_logs").insert({
      consultation_id: id,
      actor_id: user.id,
      action: "final_report_downloaded",
      before: null,
      after: { status: "validated", format: "pdf" },
    })
    if (auditError) {
      console.error("[api/consultations/:id/final-report] audit insert failed", {
        code: auditError.code,
      })
    }

    // Métrica de uso (Sesión 14): descarga del informe. La descarga es actividad
    // real → se refresca last_activity_at (best-effort, no aborta la descarga).
    const downloadedAt = new Date().toISOString()
    const { error: activityError } = await supabase
      .from("consultations")
      .update({ last_activity_at: downloadedAt })
      .eq("id", id)
    if (activityError) {
      console.error("[api/consultations/:id/final-report] last_activity update failed", {
        code: activityError.code,
      })
    }
    await recordUsageEvent(supabase, {
      doctorId: user.id,
      consultationId: id,
      eventType: "final_report_downloaded",
      metadata: { status: "validated", format: "pdf" },
    })

    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="batagris-informe-${id}.pdf"`,
        "Cache-Control": "no-store",
      },
    })
  } catch (error) {
    console.error("[api/consultations/:id/final-report] GET failed", {
      name: error instanceof Error ? error.name : "unknown",
    })
    return NextResponse.json({ error: "Error interno" }, { status: 500 })
  }
}
