"use client"
import { GuidedTransfer } from "./guided-transfer"
import { GuidedSectionCard } from "./guided-section-card"

import {
  EVALUATION_GROUPS,
  EVALUATION_LABELS,
  MEDICAL_SECTION_FIELDS,
  medicalPendingTargets,
  nextReviewTarget,
  type EvaluationGroup,
  type ReviewTarget,
} from "@/lib/consultations/evaluation-navigation"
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
  guidedAvailable?: boolean
  resultAvailable?: boolean
  carePlanAvailable?: boolean
  initialCarePlan?: CarePlan
  initialFollowUpNote?: string | null
  legacyFollowUp?: ReactNode
}

export function ClinicalValidationPanel({
  consultationId,
  analysis,
  guidedAvailable = false,
  resultAvailable = false,
  carePlanAvailable = false,
  initialCarePlan,
  initialFollowUpNote,
  legacyFollowUp,
}: ClinicalValidationPanelProps) {
  const router = useRouter()
  const [operationPending, setOperationPending] = useState(false)
  const [group, setGroup] = useState<EvaluationGroup>("summary")
  const groups = EVALUATION_GROUPS
  const freshResult = useCallback(
    () => ({
      ...emptyMedicalResult(),
      ...(initialFollowUpNote
        ? {
            seguimiento: {
              estado: "informado" as const,
              valor: initialFollowUpNote,
            },
          }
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
  const [active, setActive] = useState<SectionKey | null>("resumenClinico")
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
      const first =
        REQUIRED_SECTION_KEYS.find(
          (key) => recovered.sections[key].draft || recovered.sections[key].rejectionDraft !== undefined,
        ) ??
        nextReviewTarget(
          recovered.sections,
          medicalPendingTargets(recovered.medicalResult ?? undefined, analysis, recovered.sections),
          null,
        )
      if (first === "followup") setGroup("followup")
      else if (first) {
        setActive(first)
        setGroup(EVALUATION_GROUPS.find((g) => (g.keys as readonly string[]).includes(first))!.id)
      }
      setValidationNotes(recovered.notes)
      setPreview(null)
      setPreviewToken(null)
    },
    [resultAvailable, carePlanAvailable, initialCarePlan, freshResult, analysis],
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

  const payload = reviewRequest(analysis, sections, validationNotes, medicalResult)
  const medicalPending = medicalPendingTargets(medicalResult, analysis, sections)
  const activeGroup = groups.find((g) => g.id === group)!
  const activeSection =
    active && (activeGroup.keys as readonly string[]).includes(active)
      ? active
      : (activeGroup.keys.find((k) => !isResolved(sections[k])) ?? activeGroup.keys[0])
  const navigate = (key: ReviewTarget) => {
    if (key === "followup") setGroup("followup")
    else {
      setActive(key)
      setGroup(groups.find((g) => (g.keys as readonly string[]).includes(key))!.id)
    }
    requestAnimationFrame(() => {
      const heading = document.getElementById(key === "followup" ? "followup-title" : `heading-${key}`)
      heading?.focus({ preventScroll: true })
      document
        .getElementById("evaluation-navigation")
        ?.scrollIntoView({ block: "start", behavior: "instant" })
    })
  }
  const next = nextReviewTarget(
    sections,
    medicalPending,
    group === "followup" ? "followup" : (activeSection ?? null),
  )
  const nextPending = () => {
    if (next) navigate(next)
  }
  const chooseGroup = (id: EvaluationGroup) => {
    const target = groups.find((g) => g.id === id)!
    if (id === "followup") navigate("followup")
    else
      navigate(
        target.keys.find((k) => !isResolved(sections[k]) || medicalPending.includes(k)) ?? target.keys[0]!,
      )
  }
  const controlsDisabled = isSubmitting || preparing || partial.destructive || partial.mode === "loading"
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
    <div className="evaluation-workspace space-y-6">
      <div hidden={preview !== null} className="space-y-4">
        <section
          id="evaluation-navigation"
          className="evaluation-navigation rounded-xl border bg-white p-4"
          aria-label="Navegación de evaluación"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-2xl font-bold">Evaluación médica</h2>
              <p role="status" className="mt-1 text-sm text-muted-foreground">
                {resolvedCount} de 9 secciones revisadas
                {medicalPending.length > 0 && " · Resultado médico pendiente"}
              </p>
            </div>
            <Button variant="outline" onClick={nextPending} disabled={!next || controlsDisabled}>
              Siguiente pendiente
            </Button>
          </div>
          <div
            role="progressbar"
            aria-label="Progreso de revisión"
            aria-valuenow={resolvedCount}
            aria-valuemin={0}
            aria-valuemax={9}
            className="my-3 h-1.5 overflow-hidden rounded-full bg-slate-100"
          >
            <div
              className="h-full bg-primary transition-[width]"
              style={{ width: `${(resolvedCount / 9) * 100}%` }}
            />
          </div>
          <nav aria-label="Grupos de evaluación" className="flex flex-wrap gap-1">
            {groups.map((g) => (
              <Button
                key={g.id}
                variant={group === g.id ? "secondary" : "ghost"}
                disabled={controlsDisabled}
                aria-pressed={group === g.id}
                onClick={() => chooseGroup(g.id)}
              >
                {g.label}
                {g.keys.length > 0 && (
                  <span className="ml-1 text-xs">
                    {g.keys.filter((k) => isResolved(sections[k])).length}/{g.keys.length}
                  </span>
                )}
                {g.id === "followup" && medicalResult?.carePlan && (
                  <span className="ml-1 text-xs">
                    {medicalPending.includes("followup") ? "Pendiente" : "Completo"}
                  </span>
                )}
              </Button>
            ))}
          </nav>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t pt-2 text-sm">
            <span className="text-muted-foreground">
              IA orientativa · Cada propuesta requiere tu decisión.
            </span>
            <button
              type="button"
              className="min-h-9 text-left text-amber-800 underline"
              onClick={() => navigate("triage")}
            >
              Alertas ({analysis.analysis.triage.redFlags.length})
            </button>
            <button
              type="button"
              className="min-h-9 text-left text-amber-800 underline"
              onClick={() => navigate("preguntasFaltantes")}
            >
              Datos por completar ({analysis.analysis.preguntasFaltantes.length})
            </button>
            <button
              type="button"
              className="min-h-9 text-left text-primary underline"
              onClick={() => navigate("limitaciones")}
            >
              Limitaciones ({analysis.analysis.limitaciones.length})
            </button>
          </div>
        </section>
        <div id="evaluation-content" className="scroll-mt-4 space-y-4">
          {activeSection && (
            <>
              <nav
                aria-label="Secciones del grupo"
                className="flex gap-2 overflow-x-auto overscroll-x-contain pb-1 sm:grid sm:grid-cols-2 xl:grid-cols-3"
              >
                {activeGroup.keys.map((key) => {
                  const state = sections[key]
                  const valid = isResolved(state)
                  return (
                    <button
                      type="button"
                      key={key}
                      disabled={controlsDisabled}
                      aria-current={activeSection === key ? "step" : undefined}
                      onClick={() => navigate(key)}
                      className={`w-44 shrink-0 sm:w-auto min-w-0 rounded-lg border p-3 text-left text-sm ${activeSection === key ? "border-primary bg-accent" : "bg-white hover:bg-slate-50"}`}
                    >
                      <span className="font-semibold">{EVALUATION_LABELS[key]}</span>
                      <span className={`mt-1 block text-xs ${valid ? "text-teal-800" : "text-amber-800"}`}>
                        {valid
                          ? state.action === "accepted"
                            ? "Aceptada"
                            : state.action === "edited"
                              ? "Editada"
                              : "Descartada"
                          : state.action === "edited"
                            ? "Edición incompleta"
                            : state.action === "rejected"
                              ? "Falta motivo"
                              : "Pendiente"}
                        {medicalPending.includes(key) && " · Completar mi evaluación"}
                      </span>
                      {valid && (
                        <span className="mt-1 block truncate text-xs text-muted-foreground">
                          {state.action === "accepted"
                            ? originalTexts[key]
                            : state.action === "edited"
                              ? state.editedText
                              : state.note}
                        </span>
                      )}
                    </button>
                  )
                })}
              </nav>
            </>
          )}
          {REQUIRED_SECTION_KEYS.map((key) => (
            <div key={key} hidden={activeSection !== key}>
              <div
                className={medicalResult && MEDICAL_SECTION_FIELDS[key] ? "evaluation-comparison" : "min-w-0"}
              >
                {guidedAvailable ||
                sections[key].guided ||
                sections[key].draft ||
                sections[key].rejectionDraft !== undefined ? (
                  <GuidedSectionCard
                    sectionKey={key}
                    label={EVALUATION_LABELS[key]}
                    icon={SECTION_ICONS[key]}
                    analysis={analysis}
                    state={sections[key]}
                    onChange={(value) => setSections((previous) => ({ ...previous, [key]: value }))}
                    disabled={controlsDisabled}
                  />
                ) : (
                  <ValidationSectionCard
                    key={key}
                    sectionKey={key}
                    label={EVALUATION_LABELS[key]}
                    icon={SECTION_ICONS[key]}
                    originalContent={<AnalysisSectionContent sectionKey={key} analysis={analysis} />}
                    originalText={originalTexts[key]}
                    state={sections[key]}
                    guided
                    expanded
                    onToggle={() => {}}
                    disabled={controlsDisabled}
                    onChange={(value) => setSections((previous) => ({ ...previous, [key]: value }))}
                  />
                )}
                {medicalResult && MEDICAL_SECTION_FIELDS[key] && (
                  <div className="min-w-0 space-y-3">
                    {guidedAvailable && (
                      <GuidedTransfer
                        sectionKey={key}
                        analysis={analysis}
                        state={sections[key]}
                        value={medicalResult}
                        onChange={setMedicalResult}
                        disabled={controlsDisabled}
                      />
                    )}
                    <MedicalResultEditor
                      key={`medical-${key}`}
                      consultationId={consultationId}
                      section={key}
                      value={medicalResult}
                      onChange={setMedicalResult}
                      analysis={analysis}
                      acceptedTriage={sections.triage.action === "accepted"}
                      disabled={controlsDisabled}
                    />
                  </div>
                )}
              </div>
            </div>
          ))}
          {!medicalResult && resultAvailable && (
            <Button
              variant="outline"
              disabled={partial.mode !== "ready" || partial.busy}
              onClick={() => setMedicalResult(freshResult())}
            >
              Preparar resultado médico
            </Button>
          )}
          <div hidden={group !== "followup"} className="space-y-4">
            <h3 id="followup-title" tabIndex={-1} className="text-xl font-semibold">
              Seguimiento y derivación
            </h3>
            {medicalResult?.carePlan ? (
              <fieldset disabled={controlsDisabled}>
                <CarePlanEditor
                  value={medicalResult}
                  onChange={setMedicalResult}
                  suggested={analysis.analysis.triage.scoreNumerico >= 3}
                />
              </fieldset>
            ) : (
              <>
                {medicalResult && (
                  <MedicalResultEditor
                    consultationId={consultationId}
                    group="followup"
                    value={medicalResult}
                    onChange={setMedicalResult}
                    analysis={analysis}
                    acceptedTriage={sections.triage.action === "accepted"}
                    disabled={controlsDisabled}
                  />
                )}
                {legacyFollowUp}
              </>
            )}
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
          </div>
        </div>

        <div className="space-y-3 rounded-xl border bg-white p-4">
          <details>
            <summary className="min-h-11 py-2 font-medium">Notas de revisión (opcional)</summary>
            <Label htmlFor="validation-notes">Notas de validación</Label>
            <Textarea
              id="validation-notes"
              maxLength={5000}
              value={validationNotes}
              onChange={(event) => setValidationNotes(event.target.value)}
              rows={3}
              disabled={isSubmitting || preparing || partial.destructive || partial.mode === "loading"}
            />
          </details>

          {error && (
            <Alert variant="destructive">
              <AlertTriangle className="h-4 w-4" />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <PartialReviewStatus
            review={partial}
            analysis={analysis}
            paused={preview !== null || preparing || isSubmitting}
            compact
          />
        </div>
        <div className="consultation-actions rounded-xl border !bg-white">
          <div className="min-w-48 flex-1">
            <p role="status" className="mr-auto text-sm font-medium">
              {partial.busy
                ? "Guardando o comprobando…"
                : partial.mode === "blocked"
                  ? "Guardado sin confirmar"
                  : partial.mode === "disabled"
                    ? "Solo en esta pestaña"
                    : partial.dirty
                      ? "Cambios sin guardar"
                      : partial.remote?.state === "active"
                        ? "Revisión guardada"
                        : "Revisión pendiente"}
            </p>
            <p className="text-sm text-gray-600">
              {resolvedCount}/{REQUIRED_SECTION_KEYS.length} secciones revisadas
              {medicalPending.length > 0 && (
                <button
                  type="button"
                  className="ml-2 !min-h-6 text-primary underline"
                  onClick={() => navigate(medicalPending[0])}
                >
                  Completar {EVALUATION_LABELS[medicalPending[0]].toLowerCase()}
                </button>
              )}
              {operationPending && " — guardá o descartá los cambios del episodio antes de finalizar"}
            </p>
          </div>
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
                  chooseGroup(g.id)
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
                  <CardTitle className="text-base">{EVALUATION_LABELS[section.sectionKey]}</CardTitle>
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
                <Button
                  variant="outline"
                  className="mt-2"
                  disabled={isSubmitting}
                  onClick={() => {
                    setPreview(null)
                    void partial.read()
                  }}
                >
                  Comparar revisión guardada
                </Button>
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
