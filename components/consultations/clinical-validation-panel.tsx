"use client"

import { MedicalResultView } from "./medical-result-view"
import { CarePlanEditor } from "./care-plan-editor"
import { emptyCarePlan, type CarePlan } from "@/lib/schemas/care-plan"
import { ClinicalOperations } from "./clinical-operations"
import { MedicalResultEditor } from "./medical-result-editor"
import { emptyMedicalResult, type MedicalResult } from "@/lib/schemas/medical-result"
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react"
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
import { isResolved, reviewRequest } from "@/lib/consultations/review"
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
  carePlanAvailable?: boolean
  initialCarePlan?: CarePlan
  initialFollowUpNote?: string | null
  legacyFollowUp?: ReactNode
}

export function ClinicalValidationPanel({
  consultationId,
  analysis,
  resultAvailable = false,
  carePlanAvailable = false,
  initialCarePlan,
  initialFollowUpNote,
  legacyFollowUp,
}: ClinicalValidationPanelProps) {
  const router = useRouter()
  const [operationPending, setOperationPending] = useState(false)
  const [group, setGroup] = useState<"summary" | "evaluation" | "conduct" | "followup">("summary")
  const groups = [
    {
      id: "summary",
      label: "Resumen y hallazgos",
      keys: [
        "resumenClinico",
        "datosClinicosEstructurados",
        "preguntasFaltantes",
        "limitaciones",
        "disclaimer",
      ],
    },
    { id: "evaluation", label: "Evaluación y diagnósticos", keys: ["diagnosticosDiferenciales", "triage"] },
    { id: "conduct", label: "Conducta", keys: ["sugerenciasMedicas", "pautasAlarma"] },
    { id: "followup", label: "Seguimiento", keys: [] },
  ] as const
  const freshResult = useCallback(
    () => ({
      ...emptyMedicalResult(),
      ...(initialFollowUpNote
        ? { seguimiento: { estado: "informado" as const, valor: initialFollowUpNote } }
        : {}),
      ...(carePlanAvailable ? { carePlan: initialCarePlan ?? emptyCarePlan() } : {}),
    }),
    [carePlanAvailable, initialCarePlan, initialFollowUpNote],
  )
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
  const partialContent = useMemo(
    () => packReview(analysis, sections, validationNotes, medicalResult),
    [analysis, sections, validationNotes, medicalResult],
  )
  const applyPartial = useCallback(
    (response: PartialReviewResponse) => {
      if (!response.content) {
        if (resultAvailable && response.state === "empty") setMedicalResult(freshResult())
        return
      }
      const recovered = unpackReview(response.content, response.originalTexts)
      setMedicalResult(
        recovered.medicalResult
          ? {
              ...recovered.medicalResult,
              ...(carePlanAvailable && !recovered.medicalResult.carePlan
                ? { carePlan: initialCarePlan ?? emptyCarePlan() }
                : {}),
            }
          : undefined,
      )
      setSections(recovered.sections)
      setValidationNotes(recovered.notes)
      setPreview(null)
      setPreviewToken(null)
    },
    [resultAvailable, carePlanAvailable, initialCarePlan, freshResult],
  )
  useEffect(() => {
    if (completedOnServer) router.refresh()
  }, [completedOnServer, router])
  const onValidated = useCallback(() => setCompletedOnServer(true), [])
  const partial = usePartialReview({
    id: consultationId,
    content: partialContent,
    apply: applyPartial,
    paused: preview !== null || preparing || completedOnServer,
    onValidated,
  })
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
    setGroup(groups.find((g) => (g.keys as readonly string[]).includes(key))!.id)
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

    await run(
      `/api/consultations/${consultationId}/validate`,
      "PATCH",
      previewToken ? { reviewToken: previewToken, validation: preview } : preview,
    )
  }

  if (completedOnServer) return <p role="status">Cargando el resultado médico guardado…</p>

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
        Sugerencias de IA · Revisá los datos faltantes y las limitaciones antes de decidir. Los diagnósticos e
        indicaciones requieren tu evaluación explícita.
      </div>
      <PartialReviewStatus review={partial} paused={preview !== null || preparing || isSubmitting} />
      <div hidden={preview !== null} className="space-y-6">
        <div className="rounded-xl border bg-white p-4">
          <div className="flex flex-wrap items-center gap-4">
            <h2 className="text-2xl font-bold">Evaluación médica</h2>
            <p role="status" className="text-sm">
              {resolvedCount} de 9 secciones revisadas
            </p>
            <progress
              aria-label="Progreso de revisión"
              value={resolvedCount}
              max={9}
              className="h-2 min-w-24 flex-1 accent-teal-700"
            />
            <Button variant="ghost" onClick={nextPending} disabled={allResolved}>
              Ir al siguiente pendiente
            </Button>
          </div>
          <nav aria-label="Grupos de evaluación" className="mt-4 flex flex-wrap gap-1">
            {groups.map((g) => (
              <Button
                key={g.id}
                variant={group === g.id ? "secondary" : "ghost"}
                aria-pressed={group === g.id}
                onClick={() => setGroup(g.id)}
              >
                {g.label}
                {g.keys.length > 0 && (
                  <span className="ml-2 text-xs">
                    {g.keys.filter((k) => isResolved(sections[k])).length}/{g.keys.length}
                  </span>
                )}
              </Button>
            ))}
          </nav>
        </div>
        {groups.map((g) => (
          <div key={g.id} hidden={group !== g.id}>
            <div className={g.id === "followup" ? "space-y-4" : "evaluation-comparison"}>
              {g.keys.length > 0 && (
                <div className="min-w-0 space-y-4">
                  <h3 className="font-semibold text-primary">Sugerencias de IA</h3>
                  {g.keys.map((sectionKey) => (
                    <ValidationSectionCard
                      key={sectionKey}
                      sectionKey={sectionKey}
                      label={
                        SECTION_LABELS[sectionKey] === "Disclaimer"
                          ? "Alcance de las sugerencias"
                          : SECTION_LABELS[sectionKey]
                      }
                      icon={SECTION_ICONS[sectionKey]}
                      originalContent={<AnalysisSectionContent sectionKey={sectionKey} analysis={analysis} />}
                      originalText={originalTexts[sectionKey]}
                      state={sections[sectionKey]}
                      keepOriginalVisible
                      expanded={!collapsed[sectionKey]}
                      onToggle={() => setCollapsed((prev) => ({ ...prev, [sectionKey]: !prev[sectionKey] }))}
                      disabled={
                        isSubmitting || preparing || partial.destructive || partial.mode === "loading"
                      }
                      onChange={(next) => setSections((prev) => ({ ...prev, [sectionKey]: next }))}
                    />
                  ))}
                </div>
              )}
              <div className="min-w-0 space-y-4">
                {medicalResult ? (
                  <>
                    {!(g.id === "followup" && medicalResult.carePlan) && (
                      <MedicalResultEditor
                        consultationId={consultationId}
                        group={g.id}
                        value={medicalResult}
                        onChange={setMedicalResult}
                        analysis={analysis}
                        acceptedTriage={sections.triage.action === "accepted"}
                        disabled={
                          isSubmitting || preparing || partial.destructive || partial.mode === "loading"
                        }
                      />
                    )}
                    {g.id === "followup" && medicalResult.carePlan && (
                      <fieldset
                        disabled={
                          isSubmitting || preparing || partial.destructive || partial.mode === "loading"
                        }
                      >
                        <CarePlanEditor
                          value={medicalResult}
                          onChange={setMedicalResult}
                          suggested={analysis.analysis.triage.scoreNumerico >= 3}
                        />
                      </fieldset>
                    )}
                  </>
                ) : resultAvailable ? (
                  <Button
                    variant="outline"
                    disabled={partial.mode !== "ready" || partial.busy}
                    onClick={() => setMedicalResult(freshResult())}
                  >
                    Preparar resultado médico
                  </Button>
                ) : (
                  <p className="rounded-lg bg-blue-50 p-3 text-sm">
                    Esta consulta usa la revisión por secciones. El resultado estructurado y el cierre
                    conjunto con seguimiento no están habilitados en este entorno.
                  </p>
                )}
                {g.id === "followup" && (
                  <>
                    {!medicalResult?.carePlan && legacyFollowUp}
                    {resultAvailable && (
                      <details className="rounded-lg border bg-white">
                        <summary className="p-4 font-medium">Vincular a un episodio o procedimiento</summary>
                        <div className="p-4">
                          <ClinicalOperations
                            id={consultationId}
                            validated={false}
                            onPendingChange={setOperationPending}
                          />
                        </div>
                      </details>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        ))}

        <Card>
          <CardContent className="space-y-4 pt-4">
            <details>
              <summary className="min-h-11 py-2 font-medium">Notas de revisión (opcional)</summary>
              <Label htmlFor="validation-notes">Notas de validación</Label>
              <Textarea id="validation-notes" maxLength={5000} value={validationNotes}
                onChange={event => setValidationNotes(event.target.value)} rows={3}
                disabled={isSubmitting || preparing || partial.destructive || partial.mode === "loading"} />
            </details>

            {error && (
              <Alert variant="destructive">
                <AlertTriangle className="h-4 w-4" />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            <div className="consultation-actions">
              <p className="text-sm text-gray-600">
                {resolvedCount}/{REQUIRED_SECTION_KEYS.length} secciones revisadas
                {medicalResult &&
                  allResolved &&
                  !payload &&
                  " — completá los campos informados, los diagnósticos, la clasificación final, seguimiento y derivación; si conservás la propuesta IA de clasificación, su sección debe estar aceptada"}
                {operationPending && " — guardá o descartá los cambios del episodio antes de finalizar"}
                {!allResolved && " — resolvé todas las secciones para poder confirmar"}
              </p>
              <Button
                variant="outline"
                disabled={partial.busy || partial.mode !== "ready" || preparing}
                onClick={() => void partial.save()}
              >
                Guardar revisión
              </Button>
              <Button
                id="preview-button"
                onClick={showPreview}
                disabled={
                  operationPending ||
                  !payload ||
                  isSubmitting ||
                  preparing ||
                  partial.busy ||
                  !["ready", "disabled"].includes(partial.mode)
                }
                className="bg-primary hover:bg-primary/90"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Confirmando validación...
                  </>
                ) : (
                  <>
                    <ClipboardCheck className="mr-2 h-4 w-4" />
                    Revisar y finalizar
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
            Revisar antes de finalizar
          </h2>
          <p>
            Estas son las decisiones que se enviarán. Esta vista no firma la consulta.{" "}
            {previewToken
              ? "La revisión pendiente está guardada; confirmar exige que esa versión siga vigente."
              : "La revisión se pierde al recargar."}
          </p>
          {"medicalResult" in preview && <MedicalResultView result={preview.medicalResult} />}
          <div className="flex flex-wrap gap-2">
            {groups.map((g) => (
              <Button
                key={g.id}
                variant="outline"
                disabled={isSubmitting}
                onClick={() => {
                  setPreview(null)
                  setGroup(g.id)
                }}
              >
                Corregir {g.label.toLowerCase()}
              </Button>
            ))}
          </div>
          <details className="rounded-lg border bg-white p-4">
            <summary className="font-medium">Ver las nueve decisiones revisadas</summary>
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
          </details>
          {preview.validationNotes && (
            <p className="whitespace-pre-wrap">
              <strong>Notas de validación:</strong> {preview.validationNotes}
            </p>
          )}
          {error && (
            <Alert variant="destructive">
              <AlertDescription>
                {error} Las decisiones locales se conservan en esta pestaña.
                <Button variant="outline" className="mt-2" disabled={isSubmitting} onClick={() => { setPreview(null); void partial.read() }}>Comparar revisión guardada</Button>
              </AlertDescription>
            </Alert>
          )}
          <div className="consultation-actions">
            <Button
              variant="outline"
              disabled={isSubmitting || preparing || partial.destructive || partial.mode === "loading"}
              onClick={() => {
                setPreview(null)
                requestAnimationFrame(() => document.getElementById("preview-button")?.focus())
              }}
            >
              Volver a revisar
            </Button>
            <Button
              onClick={handleConfirm}
              disabled={
                isSubmitting ||
                preparing ||
                partial.busy ||
                (previewToken !== null && partial.mode !== "ready")
              }
            >
              {isSubmitting ? "Confirmando validación..." : "Confirmar y finalizar consulta"}
            </Button>
          </div>
        </section>
      )}
    </div>
  )
}
