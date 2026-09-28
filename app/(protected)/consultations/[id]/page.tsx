import { ConsultationStateBadge } from "@/components/consultations/consultation-state-badge"
import { ConsultationPatientName } from "@/components/consultations/consultation-patient-name"
import Link from "next/link"
import { notFound } from "next/navigation"
import { z } from "zod"
import { ArrowLeft } from "lucide-react"
import { createClient } from "@/lib/supabase/server"
import { NewConsultationFlow } from "@/components/consultations/new-consultation-flow"
import { PatientWorkspace } from "@/components/consultations/patient-workspace"
import { ConsultationProgress } from "@/components/consultations/consultation-context"
import { DraftConsultationActions } from "@/components/consultations/draft-consultation-actions"
import { ClinicalValidationPanel } from "@/components/consultations/clinical-validation-panel"
import { ValidatedOutputView } from "@/components/consultations/validated-output-view"
import { ClinicalFollowUpPanel } from "@/components/consultations/clinical-follow-up-panel"
import { ClinicalOperations } from "@/components/consultations/clinical-operations"
import { AiFeedbackPanel } from "@/components/consultations/ai-feedback-panel"
import { clinicalAnalysisSchema } from "@/lib/schemas/clinical-analysis"
import { clinicalValidationSchema } from "@/lib/schemas/clinical-validation"
import { contextSnapshotSchema } from "@/lib/clinical/contracts"
import { CONSULTATION_PRESENTATION } from "@/lib/consultations/presentation"
import { buildFullName } from "@/lib/consultations/patient"
import { INTERCONSULTATION_DECISIONS, type InterconsultationDecision } from "@/lib/consultations/follow-up"
import type { ConsultationStatus } from "@/lib/consultations/types"
import type { AiFeedbackRating } from "@/lib/schemas/ai-feedback"

export default async function ConsultationDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ returnTo?: string }>
}) {
  const { id } = await params,
    { returnTo } = await searchParams
  if (!z.string().uuid().safeParse(id).success) notFound()
  const db = await createClient()
  const { data: c } = await db
    .from("consultations")
    .select(
      "id, status, created_at, validated_at, clinical_summary, summary_confirmed_at, analysis_context_id, ai_output, doctor_validated_output, validation_notes, follow_up_required, follow_up_date, follow_up_notes, interconsultation_decision, interconsultation_decided_at, interconsultation_specialty, interconsultation_notes, ai_feedback_rating, ai_feedback_comment, patient:patients(id, full_name, first_name, last_name, dni)",
    )
    .eq("id", id)
    .maybeSingle()
  if (!c) notFound()
  const {
    data: { user },
  } = await db.auth.getUser()
  const [
    { data: doctor },
    { data: resultAvailable },
    { data: workspaceAvailable },
    { data: guidedAvailable },
  ] = await Promise.all([
    db.from("doctors").select("name").eq("id", user!.id).maybeSingle(),
    db.rpc("clinical_result_available"),
    db.rpc("consultation_workspace_available"),
    db.rpc("guided_review_available"),
  ])
  const raw: unknown = c.patient
  const patient = (Array.isArray(raw) ? raw[0] : raw) as {
    id: string
    first_name: string | null
    last_name: string | null
    full_name: string | null
    dni: string | null
  } | null
  const name =
    buildFullName(patient?.first_name, patient?.last_name, patient?.full_name) || "Paciente sin identificar"
  const status = c.status as ConsultationStatus
  const badge = CONSULTATION_PRESENTATION[status]
  const analysis = clinicalAnalysisSchema.safeParse(c.ai_output)
  const validation = clinicalValidationSchema.safeParse(c.doctor_validated_output)
  const snapshot = c.analysis_context_id
    ? contextSnapshotSchema.safeParse(
        (await db.from("clinical_contexts").select("*").eq("id", c.analysis_context_id).maybeSingle()).data,
      )
    : null
  const decision: InterconsultationDecision = INTERCONSULTATION_DECISIONS.includes(
    c.interconsultation_decision as InterconsultationDecision,
  )
    ? (c.interconsultation_decision as InterconsultationDecision)
    : "pending"
  const day = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Argentina/Tucuman",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date())
  const legacyFollowUp = (
    <ClinicalFollowUpPanel
      consultationId={id}
      analysisAvailable={analysis.success}
      initial={{
        followUpRequired: c.follow_up_required,
        followUpDate: c.follow_up_date,
        followUpNotes: c.follow_up_notes,
        interconsultationDecision: decision,
        interconsultationSpecialty: c.interconsultation_specialty,
        interconsultationNotes: c.interconsultation_notes,
      }}
      suggestion={{
        suggestedByScore: analysis.success && analysis.data.analysis.triage.scoreNumerico >= 3,
        score: analysis.success ? analysis.data.analysis.triage.scoreNumerico : null,
        threshold: 3,
      }}
    />
  )
  return (
    <div className="consultation-workspace">
      <div className="consultation-columns">
        <header className="consultation-header space-y-3">
          <Link
            href={returnTo?.startsWith("/metrics/records?") ? returnTo : "/consultations"}
            className="inline-flex min-h-11 items-center gap-2 text-sm text-blue-700"
          >
            <ArrowLeft className="size-4" />
            Volver a consultas
          </Link>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
                Consulta ·{" "}
                <ConsultationPatientName
                  key={`${patient?.id}:${name}`}
                  id={patient?.id ?? null}
                  initial={name}
                />
              </h1>
              <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
                <time>
                  {new Date(c.created_at).toLocaleString("es-AR", {
                    timeZone: "America/Argentina/Tucuman",
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}
                </time>
                <ConsultationStateBadge
                  key={status}
                  id={id}
                  className={badge?.className}
                  initial={
                    status === "draft"
                      ? "En curso"
                      : status === "summarized"
                        ? "Resumen guardado"
                        : status === "ai_generated"
                          ? "Revisión médica pendiente"
                          : badge?.label || "Consulta"
                  }
                />
              </div>
            </div>
            {status === "draft" && (
              <details className="rounded-lg border bg-white">
                <summary className="p-3 text-sm">Acciones de consulta</summary>
                <div className="p-3">
                  <DraftConsultationActions consultationId={id} />
                </div>
              </details>
            )}
          </div>
        </header>
        <section aria-label="Área de trabajo de la consulta" className="consultation-main min-w-0 space-y-5">
          {(status === "draft" || status === "summarized") && (
            <NewConsultationFlow
              key={id}
              existingId={id}
              initialSummary={c.clinical_summary || ""}
              summaryVersion={c.summary_confirmed_at}
              contextEnabled={resultAvailable === true}
              patientName={name}
            />
          )}
          {(status === "ai_generated" || status === "validated") && (
            <ConsultationProgress current={2} complete={status === "validated"} />
          )}
          {status === "transcribed" && (
            <p className="rounded-xl border bg-amber-50 p-5">
              Esta consulta histórica no tiene resumen guardado. Su transcripción ya no se conserva y no puede
              recuperarse automáticamente.
            </p>
          )}
          {status === "ai_generated" &&
            (analysis.success ? (
              <ClinicalValidationPanel
                consultationId={id}
                analysis={analysis.data}
                guidedAvailable={guidedAvailable === true}
                resultAvailable={resultAvailable === true}
                carePlanAvailable={workspaceAvailable === true}
                initialFollowUpNote={c.follow_up_notes}
                initialCarePlan={{
                  followUpRequired: c.follow_up_required,
                  followUpDate: c.follow_up_date,
                  referralDecision: c.interconsultation_decided_at ? decision : "pending",
                  referralSpecialty: c.interconsultation_specialty || "",
                  referralNote: c.interconsultation_notes || "",
                }}
                legacyFollowUp={legacyFollowUp}
              />
            ) : (
              <p role="alert" className="rounded-lg border bg-white p-5">
                No se puede interpretar el análisis guardado. Conservá esta consulta y solicitá asistencia; el
                original no se regenerará.
              </p>
            ))}
          {status === "validated" &&
            (validation.success ? (
              <ValidatedOutputView
                consultationId={id}
                validation={validation.data}
                analysis={analysis.success ? analysis.data : null}
                doctorName={doctor?.name ?? null}
                validatedAt={c.validated_at}
                validationNotes={c.validation_notes}
              />
            ) : (
              <p role="alert">No se puede interpretar la versión firmada. Requiere revisión manual.</p>
            ))}
          {(status === "ai_generated" || status === "validated") && snapshot?.success && (
            <details className="rounded-xl border bg-white">
              <summary className="p-4 font-semibold">
                Fuentes utilizadas · Consulta actual + {snapshot.data.sources.length} antecedentes
              </summary>
              <div className="space-y-3 border-t p-4 text-sm">
                <h3 className="font-semibold">Resumen actual preparado</h3>
                <p className="whitespace-pre-wrap break-words">{snapshot.data.prepared_summary}</p>
                {snapshot.data.sources.map((source) => (
                  <details key={source.consultationId}>
                    <summary className="py-3">
                      {new Date(source.date).toLocaleDateString("es-AR")} ·{" "}
                      {source.kind === "structured" ? "Resultado médico validado" : "Registro histórico"}
                    </summary>
                    <p className="whitespace-pre-wrap break-words">{source.preparedText}</p>
                  </details>
                ))}
              </div>
            </details>
          )}
          {status === "validated" && (
            <>
              {validation.success &&
                !("medicalResult" in validation.data && validation.data.medicalResult.carePlan) &&
                legacyFollowUp}
              {resultAvailable === true && (
                <details className="rounded-lg border bg-white">
                  <summary className="p-4 font-medium">Documentos complementarios y episodios</summary>
                  <div className="p-4">
                    <ClinicalOperations id={id} validated />
                  </div>
                </details>
              )}
              <details className="rounded-lg border bg-white">
                <summary className="p-4 font-medium">Valorar la asistencia de IA</summary>
                <AiFeedbackPanel
                  consultationId={id}
                  initial={{
                    rating: c.ai_feedback_rating as AiFeedbackRating | null,
                    comment: c.ai_feedback_comment,
                  }}
                />
              </details>
            </>
          )}
        </section>
        <PatientWorkspace id={patient?.id ?? null} day={day} consultationId={id} status={status} />
      </div>
    </div>
  )
}
