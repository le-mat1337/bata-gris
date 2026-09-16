"use client"

import { useMemo, useState, type ReactNode } from "react"
import { useConsultationTransition } from "@/hooks/use-consultation-transition"
import { useWorkProtection } from "./work-protection"
import { useRouter } from "next/navigation"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { Alert, AlertDescription } from "@/components/ui/alert"
import {
  AlertTriangle,
  Brain,
  ClipboardCheck,
  HelpCircle,
  ListChecks,
  Loader2,
  ScrollText,
  ShieldAlert,
  Siren,
  Stethoscope,
} from "lucide-react"
import { AnalysisSectionContent } from "@/components/consultations/analysis-section-content"
import { sectionOriginalToText } from "@/lib/consultations/section-text"
import {
  ValidationSectionCard,
  INITIAL_SECTION_STATE,
  type SectionReviewState,
} from "@/components/consultations/validation-section-card"
import {
  REQUIRED_SECTION_KEYS,
  SECTION_LABELS,
  type ClinicalValidationRequest,
  type SectionKey,
} from "@/lib/schemas/clinical-validation"
import type { ClinicalAnalysis } from "@/lib/schemas/clinical-analysis"

/**
 * Pantalla de validación médica por sección (Sesión 7). Solo se renderiza para
 * consultas `ai_generated`: el médico debe resolver TODAS las secciones
 * (aceptar/editar/rechazar con motivo) antes de poder confirmar. Al confirmar
 * se llama PATCH /api/consultations/[id]/validate y se refresca el server
 * component (estado `validated`). No hay regeneración de IA desde acá.
 */

const SECTION_ICONS: Record<SectionKey, ReactNode> = {
  resumenClinico: <Brain className="h-4 w-4" />,
  datosClinicosEstructurados: <ListChecks className="h-4 w-4" />,
  triage: <Siren className="h-4 w-4" />,
  diagnosticosDiferenciales: <Stethoscope className="h-4 w-4" />,
  pautasAlarma: <ShieldAlert className="h-4 w-4" />,
  preguntasFaltantes: <HelpCircle className="h-4 w-4" />,
  sugerenciasMedicas: <ListChecks className="h-4 w-4" />,
  limitaciones: <AlertTriangle className="h-4 w-4" />,
  disclaimer: <ScrollText className="h-4 w-4" />,
}

function isResolved(state: SectionReviewState): boolean {
  if (state.action === "accepted") return true
  if (state.action === "edited") return state.editedText.trim().length > 0
  if (state.action === "rejected") return state.note.trim().length > 0
  return false
}

interface ClinicalValidationPanelProps {
  consultationId: string
  analysis: ClinicalAnalysis
}

export function ClinicalValidationPanel({ consultationId, analysis }: ClinicalValidationPanelProps) {
  const router = useRouter()
  const [sections, setSections] = useState<Record<SectionKey, SectionReviewState>>(
    () =>
      Object.fromEntries(REQUIRED_SECTION_KEYS.map((key) => [key, INITIAL_SECTION_STATE])) as Record<
        SectionKey,
        SectionReviewState
      >,
  )
  const [validationNotes, setValidationNotes] = useState("")
  const [completedOnServer, setCompletedOnServer] = useState(false)
  const {
    run,
    pending: isSubmitting,
    error,
  } = useConsultationTransition({
    id: consultationId,
    from: "ai_generated",
    completed: ["validated"],
    onCompleted: () => setCompletedOnServer(true),
  })
  useWorkProtection(
    !completedOnServer &&
      (isSubmitting ||
        !!validationNotes ||
        Object.values(sections).some(
          (section) => section.action !== null || !!section.editedText || !!section.note,
        )),
  )

  const originalTexts = useMemo(
    () =>
      Object.fromEntries(
        REQUIRED_SECTION_KEYS.map((key) => [key, sectionOriginalToText(key, analysis)]),
      ) as Record<SectionKey, string>,
    [analysis],
  )

  const resolvedCount = REQUIRED_SECTION_KEYS.filter((key) => isResolved(sections[key])).length
  const allResolved = resolvedCount === REQUIRED_SECTION_KEYS.length

  const handleConfirm = async () => {
    if (!allResolved || isSubmitting) return

    const payload: ClinicalValidationRequest = {
      sourceAiMetadata: {
        promptVersion: analysis.metadata.promptVersion,
        modelUsed: analysis.metadata.modelUsed,
      },
      sections: REQUIRED_SECTION_KEYS.map((sectionKey) => {
        const state = sections[sectionKey]
        if (state.action === "edited") {
          return {
            sectionKey,
            action: "edited" as const,
            final: state.editedText.trim(),
            ...(state.note.trim() ? { note: state.note.trim() } : {}),
          }
        }
        if (state.action === "rejected") {
          return { sectionKey, action: "rejected" as const, final: null, note: state.note.trim() }
        }
        // accepted: el servidor copia el original desde ai_output; no se manda contenido.
        return { sectionKey, action: "accepted" as const }
      }),
      ...(validationNotes.trim() ? { validationNotes: validationNotes.trim() } : {}),
    }

    await run(`/api/consultations/${consultationId}/validate`, "PATCH", payload)
  }

  if (completedOnServer)
    return (
      <Card>
        <CardHeader>
          <CardTitle>Validación guardada en el servidor</CardTitle>
          <CardDescription>
            La consulta ya está validada. Se mostrará la versión guardada, que puede provenir de otra pestaña.
            No se volverán a enviar las decisiones locales.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button onClick={() => router.refresh()}>Ver versión guardada</Button>
        </CardContent>
      </Card>
    )

  return (
    <div className="space-y-6">
      <Alert className="border-amber-300 bg-amber-50 text-amber-800">
        <AlertTriangle className="h-4 w-4" />
        <AlertDescription>
          <strong>Generado por IA — requiere validación médica.</strong> Este análisis es orientativo: no
          constituye diagnóstico ni prescripción y no reemplaza el criterio médico. Revisá cada sección y
          aceptala, editala o rechazala (con motivo) antes de confirmar la versión final.
        </AlertDescription>
      </Alert>

      {REQUIRED_SECTION_KEYS.map((sectionKey) => (
        <ValidationSectionCard
          key={sectionKey}
          sectionKey={sectionKey}
          label={SECTION_LABELS[sectionKey]}
          icon={SECTION_ICONS[sectionKey]}
          originalContent={<AnalysisSectionContent sectionKey={sectionKey} analysis={analysis} />}
          originalText={originalTexts[sectionKey]}
          state={sections[sectionKey]}
          disabled={isSubmitting}
          onChange={(next) => setSections((prev) => ({ ...prev, [sectionKey]: next }))}
        />
      ))}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ClipboardCheck className="h-4 w-4" />
            Confirmar validación médica
          </CardTitle>
          <CardDescription>
            La versión confirmada se guarda como salida validada por el médico. El análisis IA original se
            conserva sin modificaciones para trazabilidad.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="validation-notes">Notas de validación (opcional)</Label>
            <Textarea
              id="validation-notes"
              value={validationNotes}
              onChange={(event) => setValidationNotes(event.target.value)}
              placeholder="Observaciones generales del médico sobre esta validación"
              rows={3}
              disabled={isSubmitting}
            />
          </div>

          {error && (
            <Alert variant="destructive">
              <AlertTriangle className="h-4 w-4" />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-gray-600">
              {resolvedCount}/{REQUIRED_SECTION_KEYS.length} secciones revisadas
              {!allResolved && " — resolvé todas las secciones para poder confirmar"}
            </p>
            <Button
              onClick={handleConfirm}
              disabled={!allResolved || isSubmitting}
              className="bg-green-600 hover:bg-green-700"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Confirmando validación...
                </>
              ) : (
                <>
                  <ClipboardCheck className="mr-2 h-4 w-4" />
                  Confirmar validación médica
                </>
              )}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
