import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { CheckCircle2, FileDown, FileText, X } from "lucide-react"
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
  accepted: { label: "Aceptada por el médico", className: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  edited: { label: "Editada por el médico", className: "bg-teal-50 text-teal-700 border-teal-200" },
  rejected: { label: "Rechazada por el médico", className: "bg-red-50 text-red-700 border-red-200" },
}

interface ValidatedOutputViewProps {
  consultationId: string
  validation: ClinicalValidation
  /** ai_output parseado, para render estructurado de las secciones aceptadas; null si no valida. */
  analysis: ClinicalAnalysis | null
  validatedAt: string | null
  validationNotes: string | null
}

export function ValidatedOutputView({
  consultationId,
  validation,
  analysis,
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
    <div className="space-y-6">
      <Alert className="border-emerald-200 bg-emerald-50 text-emerald-800">
        <CheckCircle2 className="h-4 w-4" />
        <AlertDescription>
          <strong>Versión validada por el médico.</strong> Cada sección del análisis IA fue revisada y
          aceptada, editada o rechazada{validatedAtLabel && <> el {validatedAtLabel}</>}. Secciones:{" "}
          {counts.accepted} aceptadas · {counts.edited} editadas · {counts.rejected} rechazadas. El análisis
          IA original se conserva sin modificaciones para trazabilidad.
        </AlertDescription>
      </Alert>

      {/* El PDF se genera server-side desde la DB (sesión + RLS); el botón solo
          navega a la descarga. No se envía contenido validado desde el cliente. */}
      <div className="flex justify-end">
        <Button asChild variant="outline">
          <a href={`/api/consultations/${consultationId}/final-report`} download>
            <FileDown className="mr-2 h-4 w-4" />
            Descargar informe PDF
          </a>
        </Button>
      </div>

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
            <CardContent className="space-y-3 text-sm">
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
            Análisis IA de origen — modelo: {validation.sourceAiMetadata.modelUsed} · prompt:{" "}
            {validation.sourceAiMetadata.promptVersion} · validación: {validation.validationVersion}. La
            salida IA original (ai_output) permanece guardada e inmutable.
          </p>
        </CardContent>
      </Card>
    </div>
  )
}
