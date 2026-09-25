import { contextSnapshotSchema } from "@/lib/clinical/contracts"
import { ClinicalOperations } from "@/components/consultations/clinical-operations"
import { DraftConsultationActions } from "@/components/consultations/draft-consultation-actions"
import { NewConsultationFlow } from "@/components/consultations/new-consultation-flow"
import { CONSULTATION_PRESENTATION } from "@/lib/consultations/presentation"
import { ConsultationContext, ConsultationProgress } from "@/components/consultations/consultation-context"
import Link from "next/link"
import { notFound } from "next/navigation"
import { z } from "zod"
import { ArrowLeft, User, FileText } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { createClient } from "@/lib/supabase/server"
import { ClinicalAnalysisPanel } from "@/components/consultations/clinical-analysis-panel"
import { ClinicalValidationPanel } from "@/components/consultations/clinical-validation-panel"
import { ValidatedOutputView } from "@/components/consultations/validated-output-view"
import { ClinicalFollowUpPanel } from "@/components/consultations/clinical-follow-up-panel"
import { AiFeedbackPanel } from "@/components/consultations/ai-feedback-panel"
import { clinicalAnalysisSchema } from "@/lib/schemas/clinical-analysis"
import { clinicalValidationSchema } from "@/lib/schemas/clinical-validation"
import type { AiFeedbackRating } from "@/lib/schemas/ai-feedback"
import { buildFullName, resolvePatientAge } from "@/lib/consultations/patient"
import {
  INTERCONSULTATION_DECISIONS,
  INTERCONSULTATION_SCORE_THRESHOLD,
  shouldSuggestInterconsultation,
  type InterconsultationDecision,
} from "@/lib/consultations/follow-up"
import type { ConsultationStatus, PatientCoverageStatus, PatientGender } from "@/lib/consultations/types"

/**
 * Detalle de una consulta propia. Server component con cliente de sesión:
 * RLS oculta consultas ajenas (→ 404).
 * - summarized: el médico puede disparar manualmente el análisis IA sobre el
 *   resumen clínico confirmado.
 * - ai_generated: pantalla de validación médica por sección (Sesión 7):
 *   aceptar/editar/rechazar cada sección y confirmar la versión final. No hay
 *   botón de regenerar: el análisis guardado no se pisa.
 * - validated: se muestra la versión validada por el médico
 *   (doctor_validated_output), nunca la IA como final sin aclaración.
 * - transcribed: estado LEGACY (formato anterior a la minimización de
 *   transcripciones); sin resumen clínico, requiere reconstrucción manual.
 *
 * Desde la Sesión 8 NO se muestra ninguna transcripción literal: solo el
 * resumen clínico (consultations.clinical_summary).
 */

const GENDER_LABELS: Record<PatientGender, string> = {
  female: "Femenino",
  male: "Masculino",
  non_binary: "No binario",
  other: "Otro",
  unknown: "No informado",
}

interface PatientRow {
  id: string
  full_name: string | null
  first_name: string | null
  last_name: string | null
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

/** Texto de cobertura para el detalle, sin inventar cobertura. */
function formatCoverage(patient: PatientRow | null): string {
  if (!patient) return "No informada"
  const status = patient.coverage_status
  const name = patient.coverage?.trim() || null
  if (status === "without_coverage") return "Sin cobertura"
  if (status === "with_coverage") return name ? `Con cobertura — ${name}` : "Con cobertura"
  // status null/unknown: caer al texto libre si existe.
  return name ?? "No informada"
}

/** Fecha de nacimiento formateada (UTC para no correr el día por zona horaria). */
function formatBirthDate(birthDate: string | null): string {
  if (!birthDate) return "No informada"
  const parsed = new Date(`${birthDate}T00:00:00Z`)
  if (Number.isNaN(parsed.getTime())) return "No informada"
  return parsed.toLocaleDateString("es-AR", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  })
}

export default async function ConsultationDetailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ returnTo?: string }> }) {
  const { returnTo } = await searchParams
  const metricsReturn = returnTo?.startsWith("/metrics/records?") ? returnTo : null
  const { id } = await params
  if (!z.string().uuid().safeParse(id).success) {
    notFound()
  }

  const supabase = await createClient()
  const { data: consultation } = await supabase
    .from("consultations")
    .select(
      "id, status, created_at, validated_at, clinical_summary, summary_confirmed_at, analysis_context_id, ai_output, doctor_validated_output, validation_notes, follow_up_required, follow_up_date, follow_up_notes, interconsultation_decision, interconsultation_specialty, interconsultation_notes, ai_feedback_rating, ai_feedback_comment, ai_feedback_at, patient:patients(id, full_name, first_name, last_name, dni, age, birth_date, gender, nationality, address, locality, country, postal_code, phone, email, coverage, coverage_status, complementary_studies)",
    )
    .eq("id", id)
    .maybeSingle()

  if (!consultation) {
    notFound()
  }

  const {
    data: { user },
  } = await supabase.auth.getUser()
  const { data: doctor } = user
    ? await supabase.from("doctors").select("name").eq("id", user.id).maybeSingle()
    : { data: null }
  const { data: resultAvailable } = await supabase.rpc("clinical_result_available")
  const snapshotResponse = consultation.analysis_context_id
    ? await supabase.from("clinical_contexts").select("*").eq("id", consultation.analysis_context_id).maybeSingle()
    : null
  const snapshot = contextSnapshotSchema.safeParse(snapshotResponse?.data)
  const status = consultation.status as ConsultationStatus
  const badge = CONSULTATION_PRESENTATION[status] ?? { label: status, className: "" }
  const clinicalSummary =
    typeof consultation.clinical_summary === "string" && consultation.clinical_summary.trim().length > 0
      ? consultation.clinical_summary
      : null
  // Sin tipos generados de Supabase, la relación many-to-one se infiere como
  // array; PostgREST devuelve un objeto (o null). Se normalizan ambos casos.
  const rawPatient: unknown = consultation.patient
  const patient = (Array.isArray(rawPatient) ? (rawPatient[0] ?? null) : rawPatient) as PatientRow | null
  // ai_output se valida con el schema estricto antes de renderizar: si lo
  // guardado no valida (corrupto/legacy), se muestra fallback, nunca parcial.
  const parsedAnalysis =
    status === "ai_generated" || status === "validated"
      ? clinicalAnalysisSchema.safeParse(consultation.ai_output)
      : null
  const parsedValidation =
    status === "validated" ? clinicalValidationSchema.safeParse(consultation.doctor_validated_output) : null

  // Seguimiento clínico (Sesión 13). El score sale del ai_output validado
  // (fuente server), nunca de una columna que el cliente pueda tocar; la
  // sugerencia por score se recalcula con el mismo helper que usa el endpoint.
  const followUpAvailable = status === "summarized" || status === "ai_generated" || status === "validated"
  const analysisAvailable = status === "ai_generated" || status === "validated"
  const triageScore =
    analysisAvailable && parsedAnalysis?.success ? parsedAnalysis.data.analysis.triage.scoreNumerico : null
  const interconsultationDecision: InterconsultationDecision = INTERCONSULTATION_DECISIONS.includes(
    consultation.interconsultation_decision as InterconsultationDecision,
  )
    ? (consultation.interconsultation_decision as InterconsultationDecision)
    : "not_applicable"
  const createdAt = new Date(consultation.created_at).toLocaleDateString("es-AR", {
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })

  return (
    <div>
      <div className="mx-auto max-w-3xl space-y-6 px-4 py-6 sm:py-8">
        <div>
          <Link
            href="/"
            className="inline-flex min-h-11 items-center gap-1 text-sm text-slate-500 transition-colors hover:text-slate-900"
          >
            <ArrowLeft className="h-4 w-4" />
            Volver al inicio
          </Link>
          <div className="flex flex-wrap gap-4">
            <Link
              href={metricsReturn ?? "/consultations"}
              className="inline-flex min-h-11 items-center text-sm text-primary underline"
            >
              {metricsReturn ? "Volver a registros de Métricas" : "Volver a consultas"}
            </Link>
            {patient && (
              <Link
                prefetch={false}
                href={`/patients/${patient.id}`}
                className="inline-flex min-h-11 items-center text-sm text-primary underline"
              >
                Ficha e historial del paciente
              </Link>
            )}
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <h1 className="text-3xl font-bold tracking-tight text-slate-900">Consulta</h1>
            <Badge variant="outline" className={badge.className}>
              {badge.label}
            </Badge>
          </div>
          <p className="mt-1 text-sm text-slate-500">{createdAt}</p>
        </div>

        {status !== "draft" && (
          <ConsultationProgress
            current={status === "validated" ? 3 : status === "transcribed" ? 1 : 2}
            complete={status === "validated"}
          />
        )}
        <ConsultationContext
          name={buildFullName(patient?.first_name, patient?.last_name, patient?.full_name)}
          dni={patient?.dni}
        />
        <details className="rounded-xl border bg-card">
          <summary className="min-h-12 p-4 font-medium">Datos del paciente</summary>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <User className="h-4 w-4" />
                Paciente
              </CardTitle>
            </CardHeader>
            <CardContent className="grid gap-2 break-words text-base text-gray-700 sm:grid-cols-2">
              <p>
                <strong>Nombre:</strong>{" "}
                {buildFullName(patient?.first_name, patient?.last_name, patient?.full_name) ||
                  "Sin identificar"}
              </p>
              <p>
                <strong>DNI:</strong> {patient?.dni || "No informado"}
              </p>
              <p>
                <strong>Fecha de nacimiento:</strong> {formatBirthDate(patient?.birth_date ?? null)}
              </p>
              <p>
                <strong>Edad:</strong>{" "}
                {(() => {
                  const age = resolvePatientAge(patient?.birth_date, patient?.age)
                  return age != null ? `${age} años` : "No informada"
                })()}
              </p>
              <p>
                <strong>Género:</strong> {GENDER_LABELS[patient?.gender ?? "unknown"]}
              </p>
              <p>
                <strong>Nacionalidad:</strong> {patient?.nationality || "No informada"}
              </p>
              <p>
                <strong>Dirección:</strong> {patient?.address || "No informada"}
              </p>
              <p>
                <strong>Localidad:</strong> {patient?.locality || "No informada"}
              </p>
              <p>
                <strong>País:</strong> {patient?.country || "No informado"}
              </p>
              <p>
                <strong>Código postal:</strong> {patient?.postal_code || "No informado"}
              </p>
              <p>
                <strong>Teléfono:</strong> {patient?.phone || "No informado"}
              </p>
              <p>
                <strong>Mail:</strong> {patient?.email || "No informado"}
              </p>
              <p className="sm:col-span-2">
                <strong>Cobertura:</strong> {formatCoverage(patient)}
              </p>
              {patient?.complementary_studies && (
                <p className="sm:col-span-2 whitespace-pre-wrap">
                  <strong>Estudios complementarios:</strong> {patient.complementary_studies}
                </p>
              )}
            </CardContent>
          </Card>
        </details>

        {status === "draft" && (
          <>
            <DraftConsultationActions consultationId={id} patientId={patient?.id} />
            <NewConsultationFlow key={id} existingId={id} />
          </>
        )}

        {status === "transcribed" && (
          <Card className="border-amber-200 bg-amber-50/60">
            <CardContent className="py-6 text-sm text-amber-800">
              Esta consulta pertenece a un formato anterior y no tiene resumen clínico guardado. La
              transcripción literal ya no se conserva (minimización legal). La recuperación de este formato
              todavía no está disponible.
            </CardContent>
          </Card>
        )}

        {clinicalSummary && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <FileText className="h-4 w-4" />
                Resumen clínico de la consulta
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="whitespace-pre-wrap rounded-md border bg-gray-50 p-4 text-base leading-relaxed text-gray-700">
                {clinicalSummary}
              </div>
            </CardContent>
          </Card>
        )}

        <div id="resultado" className="scroll-mt-4" />
        {status === "summarized" && <ClinicalAnalysisPanel consultationId={consultation.id} contextEnabled={resultAvailable === true} summary={clinicalSummary ?? ""} summaryVersion={consultation.summary_confirmed_at} />}

        {status === "ai_generated" &&
          (parsedAnalysis?.success ? (
            <ClinicalValidationPanel consultationId={consultation.id} analysis={parsedAnalysis.data} resultAvailable={resultAvailable === true} />
          ) : (
            <Card>
              <CardContent className="py-8 text-center text-sm text-gray-500">
                El análisis IA guardado no pudo interpretarse con el formato vigente. No se muestra contenido
                parcial. Conservá esta consulta y solicitá asistencia al administrador por los canales
                habituales. La recuperación de este formato no está disponible y el análisis original no se
                puede regenerar.
              </CardContent>
            </Card>
          ))}

        {status === "validated" &&
          (parsedValidation?.success ? (
            <ValidatedOutputView
              consultationId={consultation.id}
              validation={parsedValidation.data}
              doctorName={doctor?.name ?? null}
              analysis={parsedAnalysis?.success ? parsedAnalysis.data : null}
              validatedAt={consultation.validated_at}
              validationNotes={consultation.validation_notes}
            />
          ) : (
            <Card>
              <CardContent className="py-8 text-center text-sm text-gray-500">
                La versión validada guardada no pudo interpretarse con el formato vigente. No se muestra
                contenido parcial; requiere revisión manual.
              </CardContent>
            </Card>
          ))}

        {analysisAvailable && snapshot.success && (
          <details className="rounded-xl border bg-card">
            <summary className="min-h-12 cursor-pointer p-4 font-medium">Contexto utilizado en el análisis</summary>
            <div className="space-y-4 break-words border-t p-4">
              <p>Confirmado por {doctor?.name ?? "el médico"} · {new Date(snapshot.data.created_at).toLocaleString("es-AR", {timeZone:"America/Argentina/Tucuman"})}</p>
              <h3 className="font-semibold">Resumen actual preparado</h3>
              <p className="whitespace-pre-wrap">{snapshot.data.prepared_summary}</p>
              {!snapshot.data.sources.length && <p>Sin antecedentes seleccionados.</p>}
              {snapshot.data.sources.map(source => <details key={source.consultationId} className="rounded border p-3">
                <summary>{source.date.slice(0,10)} · {source.kind === "structured" ? "Antecedente confirmado" : "Histórico incierto"}</summary>
                <p className="whitespace-pre-wrap">{source.preparedText}</p>
                <Link className="underline" href={`/consultations/${source.consultationId}`}>Consultar fuente original</Link>
              </details>)}
            </div>
          </details>
        )}

        {resultAvailable === true && followUpAvailable && <ClinicalOperations id={id} validated={status === "validated"} />}
        {followUpAvailable && (
          <ClinicalFollowUpPanel
            consultationId={consultation.id}
            analysisAvailable={analysisAvailable}
            initial={{
              followUpRequired:
                typeof consultation.follow_up_required === "boolean" ? consultation.follow_up_required : null,
              followUpDate: consultation.follow_up_date ?? null,
              followUpNotes: consultation.follow_up_notes ?? null,
              interconsultationDecision,
              interconsultationSpecialty: consultation.interconsultation_specialty ?? null,
              interconsultationNotes: consultation.interconsultation_notes ?? null,
            }}
            suggestion={{
              suggestedByScore: shouldSuggestInterconsultation(triageScore),
              score: triageScore,
              threshold: INTERCONSULTATION_SCORE_THRESHOLD,
            }}
          />
        )}
        {analysisAvailable && (
          <AiFeedbackPanel
            consultationId={consultation.id}
            initial={{
              rating: (consultation.ai_feedback_rating as AiFeedbackRating | null) ?? null,
              comment: consultation.ai_feedback_comment ?? null,
            }}
          />
        )}
      </div>
    </div>
  )
}
