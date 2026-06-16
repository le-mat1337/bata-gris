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
import { clinicalAnalysisSchema } from "@/lib/schemas/clinical-analysis"
import { clinicalValidationSchema } from "@/lib/schemas/clinical-validation"
import type { ConsultationStatus, PatientSex } from "@/lib/consultations/types"

/**
 * Detalle de una consulta propia. Server component con cliente de sesión:
 * RLS oculta consultas ajenas (→ 404).
 * - transcribed: el médico puede disparar manualmente el análisis IA (Sesión 6).
 * - ai_generated: pantalla de validación médica por sección (Sesión 7):
 *   aceptar/editar/rechazar cada sección y confirmar la versión final. No hay
 *   botón de regenerar: el análisis guardado no se pisa.
 * - validated: se muestra la versión validada por el médico
 *   (doctor_validated_output), nunca la IA como final sin aclaración.
 */

const STATUS_BADGES: Record<ConsultationStatus, { label: string; className: string }> = {
  draft: { label: "Borrador", className: "bg-slate-100 text-slate-700 border-slate-300" },
  transcribed: { label: "Transcripción confirmada", className: "bg-teal-50 text-teal-700 border-teal-300" },
  ai_generated: { label: "Pendiente de validación", className: "bg-amber-50 text-amber-700 border-amber-300" },
  validated: { label: "Validada", className: "bg-emerald-50 text-emerald-700 border-emerald-300" },
}

const SEX_LABELS: Record<PatientSex, string> = {
  M: "Masculino",
  F: "Femenino",
  X: "Otro",
  unknown: "No informado",
}

interface PatientRow {
  full_name: string | null
  dni: string | null
  age: number | null
  sex: PatientSex | null
  coverage: string | null
}

export default async function ConsultationDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!z.string().uuid().safeParse(id).success) {
    notFound()
  }

  const supabase = await createClient()
  const { data: consultation } = await supabase
    .from("consultations")
    .select(
      "id, status, created_at, validated_at, original_transcript, corrected_transcript, ai_output, doctor_validated_output, validation_notes, patient:patients(full_name, dni, age, sex, coverage)",
    )
    .eq("id", id)
    .maybeSingle()

  if (!consultation) {
    notFound()
  }

  const status = consultation.status as ConsultationStatus
  const badge = STATUS_BADGES[status] ?? { label: status, className: "" }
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
  const createdAt = new Date(consultation.created_at).toLocaleDateString("es-AR", {
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 to-white">
      <div className="mx-auto max-w-3xl space-y-6 px-4 py-10">
        <div>
          <Link
            href="/"
            className="inline-flex items-center gap-1 text-sm text-slate-500 transition-colors hover:text-slate-900"
          >
            <ArrowLeft className="h-4 w-4" />
            Volver al inicio
          </Link>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <h1 className="text-3xl font-bold tracking-tight text-slate-900">Consulta</h1>
            <Badge variant="outline" className={badge.className}>
              {badge.label}
            </Badge>
          </div>
          <p className="mt-1 text-sm text-slate-500">{createdAt}</p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <User className="h-4 w-4" />
              Paciente
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2 text-sm text-gray-700 sm:grid-cols-2">
            <p>
              <strong>Nombre:</strong> {patient?.full_name || "Sin identificar"}
            </p>
            <p>
              <strong>DNI:</strong> {patient?.dni || "No informado"}
            </p>
            <p>
              <strong>Edad:</strong> {patient?.age != null ? `${patient.age} años` : "No informada"}
            </p>
            <p>
              <strong>Sexo:</strong> {SEX_LABELS[patient?.sex ?? "unknown"]}
            </p>
            <p className="sm:col-span-2">
              <strong>Cobertura:</strong> {patient?.coverage || "No informada"}
            </p>
          </CardContent>
        </Card>

        {status === "draft" ? (
          <Card>
            <CardContent className="py-8 text-center text-gray-500">
              Borrador sin transcripción confirmada todavía.
            </CardContent>
          </Card>
        ) : (
          <>
            {consultation.corrected_transcript && (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <FileText className="h-4 w-4" />
                    Transcripción confirmada por el médico
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="whitespace-pre-wrap rounded-md border bg-gray-50 p-4 text-sm text-gray-700">
                    {consultation.corrected_transcript}
                  </div>
                </CardContent>
              </Card>
            )}
            {consultation.original_transcript && (
              <Card>
                <CardHeader>
                  <CardTitle className="text-base text-gray-500">Transcripción original (referencia)</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="whitespace-pre-wrap rounded-md border bg-gray-50 p-4 text-sm text-gray-500">
                    {consultation.original_transcript}
                  </div>
                </CardContent>
              </Card>
            )}
          </>
        )}

        {status === "transcribed" && <ClinicalAnalysisPanel consultationId={consultation.id} />}

        {status === "ai_generated" &&
          (parsedAnalysis?.success ? (
            <ClinicalValidationPanel consultationId={consultation.id} analysis={parsedAnalysis.data} />
          ) : (
            <Card>
              <CardContent className="py-8 text-center text-sm text-gray-500">
                El análisis IA guardado no pudo interpretarse con el formato vigente. No se muestra contenido parcial;
                requiere regeneración o revisión manual.
              </CardContent>
            </Card>
          ))}

        {status === "validated" &&
          (parsedValidation?.success ? (
            <ValidatedOutputView
              validation={parsedValidation.data}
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
      </div>
    </div>
  )
}
