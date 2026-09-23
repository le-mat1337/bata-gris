"use client"

import { MedicalResultEditor } from "./medical-result-editor"
import { emptyMedicalResult, medicalResultText, type MedicalResult } from "@/lib/schemas/medical-result"
import { useCallback, useMemo, useState, type ReactNode } from "react"
import { usePartialReview } from "@/hooks/use-partial-review"
import { PartialReviewStatus } from "./partial-review-status"
import { packReview, unpackReview } from "@/lib/consultations/partial-review"
import type { PartialReviewResponse, ReviewToken } from "@/lib/schemas/partial-review"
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
import { isResolved, reviewStatus, reviewRequest } from "@/lib/consultations/review"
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

interface ClinicalValidationPanelProps {
  consultationId: string
  analysis: ClinicalAnalysis
  resultAvailable?: boolean
}

export function ClinicalValidationPanel({ consultationId, analysis, resultAvailable = false }: ClinicalValidationPanelProps) {
  const router = useRouter()
  const [sections, setSections] = useState<Record<SectionKey, SectionReviewState>>(
    () =>
      Object.fromEntries(REQUIRED_SECTION_KEYS.map((key) => [key, INITIAL_SECTION_STATE])) as Record<
        SectionKey,
        SectionReviewState
      >,
  )
  const [medicalResult, setMedicalResult] = useState<MedicalResult | undefined>(undefined)
  const [preview, setPreview] = useState<ClinicalValidationRequest | null>(null)
  const [collapsed, setCollapsed] = useState<Partial<Record<SectionKey, boolean>>>({})
  const [active, setActive] = useState<SectionKey | null>(null)
  const [validationNotes, setValidationNotes] = useState("")
  const [completedOnServer, setCompletedOnServer] = useState(false)
  const [previewToken, setPreviewToken] = useState<ReviewToken | null>(null)
  const [preparing, setPreparing] = useState(false)
  const partialContent = useMemo(() => packReview(analysis, sections, validationNotes, medicalResult), [analysis, sections, validationNotes, medicalResult])
  const applyPartial = useCallback((response: PartialReviewResponse) => {
    if (!response.content) { if (resultAvailable && response.state === "empty") setMedicalResult(emptyMedicalResult()); return }
    const recovered = unpackReview(response.content, response.originalTexts)
    setMedicalResult(recovered.medicalResult ?? undefined); setSections(recovered.sections); setValidationNotes(recovered.notes); setPreview(null); setPreviewToken(null)
  }, [resultAvailable])
  const onValidated = useCallback(() => setCompletedOnServer(true), [])
  const partial = usePartialReview({ id: consultationId, content: partialContent, apply: applyPartial,
    paused: preview !== null || preparing || completedOnServer, onValidated })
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
  useWorkProtection(!completedOnServer && (isSubmitting || preparing || partial.protected))

  const originalTexts = useMemo(
    () =>
      Object.fromEntries(
        REQUIRED_SECTION_KEYS.map((key) => [key, sectionOriginalToText(key, analysis)]),
      ) as Record<SectionKey, string>,
    [analysis],
  )

  const resolvedCount = REQUIRED_SECTION_KEYS.filter((key) => isResolved(sections[key])).length
  const allResolved = resolvedCount === REQUIRED_SECTION_KEYS.length

  const payload = reviewRequest(analysis, sections, validationNotes, medicalResult)
  const navigate = (key: SectionKey) => {
    setCollapsed((previous) => ({ ...previous, [key]: false }))
    setActive(key)
    requestAnimationFrame(() => {
      document.getElementById(`heading-${key}`)?.focus()
      document.getElementById(`review-${key}`)?.scrollIntoView({ block: "start" })
    })
  }
  const nextPending = () => {
    const start = active ? REQUIRED_SECTION_KEYS.indexOf(active) + 1 : 0
    const ordered = [...REQUIRED_SECTION_KEYS.slice(start), ...REQUIRED_SECTION_KEYS.slice(0, start)]
    const next = ordered.find((key) => !isResolved(sections[key]))
    if (next) navigate(next)
  }
  const showPreview = async () => {
    if (!payload || preparing || partial.busy) return
    setPreparing(true)
    const token = partial.mode === "disabled" ? null : await partial.save()
    setPreparing(false)
    if (partial.mode !== "disabled" && !token) return
    setPreviewToken(token)
    setPreview(payload)
    requestAnimationFrame(() => document.getElementById("preview-title")?.focus())
  }
  const handleConfirm = async () => {
    if (!preview || isSubmitting) return

    await run(`/api/consultations/${consultationId}/validate`, "PATCH", previewToken ? { reviewToken: previewToken, validation: preview } : preview)
    if (previewToken) await partial.read()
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

      <PartialReviewStatus review={partial} paused={preview !== null || preparing || isSubmitting} />
      <div hidden={preview !== null} className="space-y-6">
        {medicalResult ? <MedicalResultEditor consultationId={consultationId} value={medicalResult} onChange={setMedicalResult} analysis={analysis} acceptedTriage={sections.triage.action === "accepted"} disabled={isSubmitting || preparing || partial.destructive} /> : resultAvailable && <Button variant="outline" disabled={partial.mode !== "ready" || partial.busy} onClick={() => setMedicalResult(emptyMedicalResult())}>Convertir a resultado médico v2</Button>}
        <nav aria-label="Índice de revisión" className="rounded-xl border bg-card p-4">
          <p role="status" className="font-semibold">
            {resolvedCount}/9 secciones revisadas
          </p>
          <progress aria-label="Progreso de revisión" value={resolvedCount} max={9} className="my-3 w-full" />
          <Button type="button" variant="outline" onClick={nextPending} disabled={allResolved}>
            Siguiente pendiente
          </Button>
          <ol className="mt-3 grid gap-1 md:grid-cols-2">
            {REQUIRED_SECTION_KEYS.map((key, index) => (
              <li key={key}>
                <button
                  type="button"
                  onClick={() => navigate(key)}
                  className="min-h-11 w-full rounded-md p-2 text-left text-sm hover:bg-muted"
                  aria-current={active === key ? "step" : undefined}
                >
                  {index + 1}. {SECTION_LABELS[key]} — {reviewStatus(sections[key])}
                </button>
              </li>
            ))}
          </ol>
        </nav>
        {REQUIRED_SECTION_KEYS.map((sectionKey) => (
          <ValidationSectionCard
            key={sectionKey}
            sectionKey={sectionKey}
            label={SECTION_LABELS[sectionKey]}
            icon={SECTION_ICONS[sectionKey]}
            originalContent={<AnalysisSectionContent sectionKey={sectionKey} analysis={analysis} />}
            originalText={originalTexts[sectionKey]}
            state={sections[sectionKey]}
            keepOriginalVisible={["triage", "pautasAlarma", "limitaciones"].includes(sectionKey)}
            expanded={!collapsed[sectionKey]}
            onToggle={() => setCollapsed((prev) => ({ ...prev, [sectionKey]: !prev[sectionKey] }))}
            disabled={isSubmitting || preparing || partial.destructive}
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
                maxLength={5000}
                value={validationNotes}
                onChange={(event) => setValidationNotes(event.target.value)}
                placeholder="Observaciones generales del médico sobre esta validación"
                rows={3}
                disabled={isSubmitting || preparing || partial.destructive}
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
                {medicalResult && allResolved && !payload && " — completá los campos informados, cada diagnóstico y el fundamento del triage; si conservás triage IA, su sección debe estar aceptada"}
                {!allResolved && " — resolvé todas las secciones para poder confirmar"}
              </p>
              <Button
                id="preview-button"
                onClick={showPreview}
                disabled={!payload || isSubmitting || preparing || partial.busy || !["ready", "disabled"].includes(partial.mode)}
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
                    Ver vista previa
                  </>
                )}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
      {preview && (
        <section aria-labelledby="preview-title" className="space-y-6 break-words">
          <h2 id="preview-title" tabIndex={-1} className="text-2xl font-semibold">
            Vista previa local · sin confirmar
          </h2>
          <p>
            Estas son las decisiones que se enviarán. Esta vista no firma la consulta. {previewToken ? "La revisión pendiente está guardada; confirmar exige que esa versión siga vigente." : "La revisión se pierde al recargar."}
          </p>
          {"medicalResult" in preview && <p className="whitespace-pre-wrap break-words rounded border p-4">{medicalResultText(preview.medicalResult)}</p>}
          {preview.sections.map((section) => (
            <Card key={section.sectionKey}>
              <CardHeader>
                <CardTitle className="text-base">{SECTION_LABELS[section.sectionKey]}</CardTitle>
                <CardDescription>
                  {section.action === "accepted"
                    ? "Original IA aceptado para la versión final"
                    : section.action === "edited"
                      ? "Edición médica propuesta"
                      : "Rechazo propuesto · sin contenido final"}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-base leading-relaxed">
                {section.action === "accepted" ? (
                  <AnalysisSectionContent sectionKey={section.sectionKey} analysis={analysis} />
                ) : section.action === "edited" ? (
                  <p className="whitespace-pre-wrap">{String(section.final)}</p>
                ) : null}
                {section.note && (
                  <p className="whitespace-pre-wrap">
                    <strong>Motivo / nota:</strong> {section.note}
                  </p>
                )}
                {section.action !== "accepted" && (
                  <details>
                    <summary className="min-h-11 cursor-pointer py-2">Comparar con original IA</summary>
                    <AnalysisSectionContent sectionKey={section.sectionKey} analysis={analysis} />
                  </details>
                )}
              </CardContent>
            </Card>
          ))}
          {preview.validationNotes && (
            <p className="whitespace-pre-wrap">
              <strong>Notas de validación:</strong> {preview.validationNotes}
            </p>
          )}
          {error && (
            <Alert variant="destructive">
              <AlertDescription>
                {error} Las decisiones locales se conservan en esta pestaña.
              </AlertDescription>
            </Alert>
          )}
          <div className="flex flex-wrap gap-3">
            <Button
              variant="outline"
              disabled={isSubmitting || preparing || partial.destructive}
              onClick={() => {
                setPreview(null)
                requestAnimationFrame(() => document.getElementById("preview-button")?.focus())
              }}
            >
              Volver a revisar
            </Button>
            <Button onClick={handleConfirm} disabled={isSubmitting || preparing || partial.busy || (previewToken !== null && partial.mode !== "ready")}>
              {isSubmitting ? "Confirmando validación..." : "Confirmar validación médica"}
            </Button>
          </div>
        </section>
      )}
    </div>
  )
}
