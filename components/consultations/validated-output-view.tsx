import Link from "next/link"
import { MedicalResultView } from "./medical-result-view"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { FinalReportDownload } from "./final-report-download"
import { CheckCircle2, FileText, X } from "lucide-react"
import { AnalysisSectionContent } from "@/components/consultations/analysis-section-content"
import type { ClinicalAnalysis } from "@/lib/schemas/clinical-analysis"
import type { ClinicalValidation, ValidationAction } from "@/lib/schemas/clinical-validation"

/**
 * Vista de una consulta `validated` (Sesión 7): muestra la VERSIÓN VALIDADA
 * POR EL MÉDICO (doctor_validated_output), nunca la IA como final sin
 * aclaración. Por sección: qué decidió el médico (aceptada/editada/rechazada),
 * el contenido final firmado, y el motivo si se rechazó. El análisis IA
 * original se conserva intacto en ai_output (referencia de metadata al pie).
 */

const ACTION_BADGES: Record<ValidationAction, { label: string; className: string }> = {
  accepted: {
    label: "Aceptada por el médico",
    className: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  edited: { label: "Editada por el médico", className: "bg-teal-50 text-teal-700 border-teal-200" },
  rejected: { label: "Rechazada por el médico", className: "bg-red-50 text-red-700 border-red-200" },
}

interface ValidatedOutputViewProps {
  consultationId: string
  validation: ClinicalValidation
  /** ai_output parseado, para render estructurado de las secciones aceptadas; null si no valida. */
  analysis: ClinicalAnalysis | null
  doctorName: string | null
  validatedAt: string | null
  validationNotes: string | null
}

export function ValidatedOutputView({
  consultationId,
  validation,
  analysis,
  doctorName,
  validatedAt,
  validationNotes,
}: ValidatedOutputViewProps) {
  const counts: Record<ValidationAction, number> = { accepted: 0, edited: 0, rejected: 0 }
  for (const section of validation.sections) {
    counts[section.action] += 1
  }
  const validatedAtLabel = validatedAt
    ? new Date(validatedAt).toLocaleDateString("es-AR", {
        year: "numeric",
        month: "long",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : null

  return (
    <div className="space-y-6 break-words">
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-accent/50 p-5">
        <div>
          <h2 className="flex items-center gap-2 text-2xl font-bold">
            <CheckCircle2 className="size-7 text-primary" />
            Consulta finalizada
          </h2>
          <p className="mt-1">Resultado médico guardado.</p>
          <p className="mt-2 text-sm text-muted-foreground">
            Confirmado por {doctorName || "el médico"}
            {validatedAtLabel && ` · ${validatedAtLabel}`}
          </p>
        </div>
        <FinalReportDownload consultationId={consultationId} />
        <Link className="text-sm text-primary underline" href="/consultations">
          Volver a consultas
        </Link>
      </section>
      {"medicalResult" in validation && <MedicalResultView result={validation.medicalResult} />}
      {validation.sections
        .filter(
          (section) =>
            section.sectionKey === "resumenClinico" ||
            (!("medicalResult" in validation) &&
              ["triage", "pautasAlarma", "limitaciones"].includes(section.sectionKey)),
        )
        .map((section) => (
          <Card key={section.sectionKey}>
            <CardHeader>
              <CardTitle className="text-base">{section.label}</CardTitle>
            </CardHeader>
            <CardContent className="whitespace-pre-wrap break-words">
              <p className="mb-2 text-sm text-muted-foreground">{ACTION_BADGES[section.action].label}</p>
              {section.action === "rejected" ? (
                <p>Sin contenido final: sección rechazada.</p>
              ) : typeof section.final === "string" ? (
                <p>{section.final}</p>
              ) : analysis ? (
                <AnalysisSectionContent sectionKey={section.sectionKey} analysis={analysis} />
              ) : (
                <p>Consultá el detalle firmado; no hay síntesis interpretable disponible.</p>
              )}
            </CardContent>
          </Card>
        ))}
      <details className="rounded-xl border bg-card">
        <summary className="min-h-12 cursor-pointer p-4 font-medium">Detalle validado por sección</summary>
        <div className="space-y-4 p-4">
          {validation.sections.map((section) => {
            const badge = ACTION_BADGES[section.action]
            return (
              <Card key={section.sectionKey} className="border-slate-200 shadow-sm">
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <CardTitle className="text-base">{section.label}</CardTitle>
                    <Badge variant="outline" className={badge.className}>
                      {badge.label}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3 text-base leading-relaxed">
                  {section.action === "rejected" ? (
                    <div className="rounded-md border border-red-300 bg-red-50 p-3 text-red-800">
                      <p className="flex items-center gap-1 font-medium">
                        <X className="h-4 w-4" />
                        Sección rechazada por el médico — sin contenido final.
                      </p>
                      {section.note && (
                        <p className="mt-1">
                          <strong>Motivo:</strong> {section.note}
                        </p>
                      )}
                    </div>
                  ) : section.action === "edited" ? (
                    <>
                      <p className="whitespace-pre-wrap text-gray-700">{String(section.final ?? "")}</p>
                      {section.note && (
                        <p className="text-xs text-gray-500">
                          <strong>Nota del médico:</strong> {section.note}
                        </p>
                      )}
                    </>
                  ) : analysis ? (
                    // Aceptada: final = original, se renderiza estructurado desde ai_output.
                    <AnalysisSectionContent sectionKey={section.sectionKey} analysis={analysis} />
                  ) : (
                    <pre className="whitespace-pre-wrap rounded-md border bg-gray-50 p-3 text-xs text-gray-700">
                      {JSON.stringify(section.final, null, 2)}
                    </pre>
                  )}
                </CardContent>
              </Card>
            )
          })}
        </div>
      </details>
      {analysis && (
        <details className="rounded-xl border bg-card">
          <summary className="min-h-12 cursor-pointer p-4 font-medium">
            Original IA · fuente sin validar
          </summary>
          <div className="space-y-4 p-4">
            <p>
              Este original conserva también propuestas rechazadas. No representa el resultado médico final.
            </p>
            {validation.sections.map((section) => (
              <section key={section.sectionKey}>
                <h3 className="mb-2 font-semibold">{section.label}</h3>
                <AnalysisSectionContent sectionKey={section.sectionKey} analysis={analysis} />
              </section>
            ))}
          </div>
        </details>
      )}
      <Card className="border-slate-200 bg-slate-50/60 shadow-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <FileText className="h-4 w-4" />
            Detalle de la validación
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm text-gray-700">
          {validationNotes && (
            <p>
              <strong>Notas de validación:</strong> {validationNotes}
            </p>
          )}
          {validatedAtLabel && (
            <p>
              <strong>Validada el:</strong> {validatedAtLabel}
            </p>
          )}
          <p className="text-xs text-gray-500">
            La propuesta original de IA se conserva separada del resultado confirmado por el médico.
          </p>
        </CardContent>
      </Card>
    </div>
  )
}
