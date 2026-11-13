"use client"
import { ConsultationScheduling } from "@/components/scheduling/consultation-scheduling"
import { useLayoutEffect, useRef, useState } from "react"
import Link from "next/link"
import { useTranslations } from "next-intl"
import {
  ArrowLeft,
  Check,
  CircleAlert,
  FileText,
  Heart,
  History,
  Info,
  LoaderCircle,
  Pencil,
  Plus,
  RefreshCw,
  Sparkles,
  TriangleAlert,
  X,
} from "lucide-react"
import { Skeleton } from "@/components/ui/skeleton"
import { StatusTag } from "@/components/ui/status-tag"
import { SAMPLE_RATE } from "@/lib/voice/audio"
import { momentText, untilText } from "@/lib/consultations/format"
import { useFormat } from "@/lib/i18n/use-format"
import { cn } from "@/lib/utils"
import { ConsultationHeader, type ConsultationPhase } from "./consultation-header"
import { ReadField, ReviewIndex, ReviewSection, sectionMarks } from "./review-document"
import { FinalReportDownload } from "./final-report-download"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { PatientDataModal } from "@/components/patients/patient-data-modal"
import { useDeviceCalendar } from "@/components/home/use-device-calendar"
import { useVoiceConsultation } from "@/hooks/use-voice-consultation"
import { sameSources, type ConsultationDocument, type Snapshot } from "@/lib/voice/contracts"
import { documentSectionTexts } from "@/lib/voice/sections"
import { PRIORITY_LEVELS, priorityColor, priorityLabel, priorityReference } from "@/lib/ui-priority"
import type { PatientDetails } from "@/lib/patients/details"
import {
  ConsultationContextBar,
  ConsultationPatientCard,
  ConsultationSources,
} from "./consultation-context-panel"
import { consultationsBack, type BackTarget } from "@/lib/ui-back"
import { DiagnosisReview } from "./diagnosis-review"
import { RecoverableRecorder, type RecorderProgress } from "./recoverable-recorder"
import { useWorkProtection } from "./work-protection"
import { confirmAction } from "@/components/ui/confirm-dialog"
import { PriorityBadge } from "@/components/ui/priority-badge"
import { PrioritySelector } from "./priority-selector"

export function VoiceWorkspace({
  id,
  patient: initialPatient,
  back: backTo,
}: {
  id: string
  patient: PatientDetails
  back?: BackTarget
}) {
  const t = useTranslations("consultations")
  const tv = useTranslations("voice")
  const tShell = useTranslations("staffShell")
  const back = backTo ?? consultationsBack(tShell)
  const { locale } = useFormat()
  const [patient, setPatient] = useState(initialPatient)
  const [patientModalOpen, setPatientModalOpen] = useState(false)
  const patientTrigger = useRef<HTMLButtonElement | null>(null)
  const calendar = useDeviceCalendar()
  const openPatient = (trigger: HTMLButtonElement) => {
    patientTrigger.current = trigger
    setPatientModalOpen(true)
  }
  const patientModal = patientModalOpen && calendar && (
    <PatientDataModal
      key={patient.id}
      id={patient.id}
      mode="read"
      context="consulta"
      day={calendar.day}
      onClose={() => setPatientModalOpen(false)}
      onSaved={setPatient}
      returnFocus={() => patientTrigger.current?.focus()}
    />
  )
  const work = useVoiceConsultation(id),
    { record, document, update } = work
  const [audioActive, setAudioActive] = useState(false),
    [manual, setManual] = useState(false),
    [preparing, setPreparing] = useState(false)
  const [audioProgress, setAudioProgress] = useState<RecorderProgress>("ready")
  const [editingContext, setEditingContext] = useState(false)
  const [addingDiagnosis, setAddingDiagnosis] = useState(false)
  const [recovered, setRecovered] = useState(false),
    [captureHere, setCaptureHere] = useState(false)
  // Momento de apertura: alcanza para decir hasta cuándo se conserva el audio sin un reloj en cada render.
  const [openedAt] = useState(() => Date.now())
  const footer = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    // En la raíz del documento: el aviso del shell también deja libre la barra fija.
    const root = window.document.documentElement,
      bar = footer.current
    const measure = () =>
      root.style.setProperty("--voice-footer-height", `${bar?.getBoundingClientRect().height ?? 0}px`)
    measure()
    if (!bar) return () => root.style.removeProperty("--voice-footer-height")
    const observer = new ResizeObserver(measure)
    observer.observe(bar)
    return () => {
      observer.disconnect()
      root.style.removeProperty("--voice-footer-height")
    }
  }, [record?.consultation_id, record?.final, record?.ai_state, manual, record?.document.summary])
  useWorkProtection(work.dirty || work.busy || work.uncertain)
  const contextBar = <ConsultationContextBar patient={patient} back={back} onOpen={openPatient} />
  if (!record)
    return (
      <>
        {patientModal}
        {contextBar}
        <div className="voice-flow voice-grid mx-auto w-full max-w-workspace px-4 py-4 sm:px-6 lg:py-6">
          <header className="voice-head space-y-3">
            <Link
              href={back.href}
              className="hidden min-h-11 items-center gap-2 text-body-sm font-semibold text-brand-ink hover:underline lg:inline-flex"
            >
              <ArrowLeft aria-hidden="true" className="size-4" />
              {back.label}
            </Link>
            <h1 className="text-title-sm">{t("workspace.title")}</h1>
          </header>
          <aside aria-label={t("workspace.railLabel")} className="voice-rail">
            <ConsultationPatientCard patient={patient} onOpen={openPatient} />
          </aside>
          <section className="voice-main space-y-3 rounded-card border border-line bg-surface p-5 shadow-card">
            {work.error ? (
              <div role="alert" className="space-y-3">
                <p className="font-medium text-danger-ink">{work.error}</p>
                <Button variant="outline" onClick={() => void work.reload(true)}>
                  {t("workspace.retry")}
                </Button>
              </div>
            ) : (
              <>
                <p role="status" className="sr-only">
                  {t("workspace.loading")}
                </p>
                <Skeleton className="h-6 w-1/3" />
                <Skeleton className="h-24 w-full" />
                <Skeleton className="h-4 w-1/2" />
              </>
            )}
          </section>
        </div>
      </>
    )
  const processing = ["queued", "processing"].includes(record.ai_state)
  const review = manual || record.ai_state !== "idle" || !!record.document.summary || !!record.final
  const blocked =
    work.busy || work.conflict || work.uncertain || preparing || addingDiagnosis || work.saveFailed
  const needsRecovery =
    !!record.capture_id && !captureHere && !recovered && !record.capture_sealed && record.ai_state === "idle"
  const field = (key: keyof ConsultationDocument, value: unknown) => update({ ...document, [key]: value })
  const generate = async (segmentCount: number) => {
    setPreparing(true)
    try {
      if (await work.command({ kind: "generate", segmentCount })) {
        setManual(false)
        setEditingContext(false)
      }
    } finally {
      setPreparing(false)
    }
  }
  const reviewing = review && (!processing || manual)
  const savingChanges =
    !work.saveFailed && !work.conflict && !work.uncertain && work.activeOperation === "save"
  const pendingChanges = work.dirty && !savingChanges && !work.saveFailed && !work.conflict && !work.uncertain
  const finalizing = work.activeOperation === "finalize"
  const unsaved = work.saveFailed || work.conflict || work.uncertain
  const contextChanged = record.generation > 0 && !sameSources(record.selected_sources, record.sources)
  const contextEditing = !record.final && (editingContext || contextChanged)
  const contextReadOnly = !!record.final || processing || (record.generation > 0 && !contextEditing)
  const latestSelection = record.selected_sources.map((ref) => {
    const latest = record.available_sources.find((source) => source.id === ref.id)
    return latest ? { id: latest.id, revision: latest.revision } : ref
  })
  const sourcesOutdated = !sameSources(latestSelection, record.selected_sources)
  const usableAudio = () =>
    !manual && record.capture_expires_at && Date.parse(record.capture_expires_at) > Date.now()
      ? record.segments.length
      : 0
  const contextPanel = (
    <ConsultationSources
      sources={
        contextReadOnly && (record.final || record.generation > 0)
          ? (record.final?.sources ?? record.sources)
          : record.available_sources
      }
      selected={
        record.final?.sources ??
        (contextReadOnly && record.generation > 0 ? record.sources : record.selected_sources)
      }
      disabled={blocked || processing}
      readOnly={contextReadOnly}
      used={record.generation > 0}
      onSelect={(selected) => work.command({ kind: "context", selected })}
      onEdit={
        !record.final && !processing && record.generation > 0 ? () => setEditingContext(true) : undefined
      }
      editing={contextEditing && !processing}
      changed={contextChanged}
      outdated={!record.final && !processing && sourcesOutdated}
      onRefresh={async () => {
        if (await work.command({ kind: "context", selected: latestSelection }))
          setEditingContext(record.generation > 0)
      }}
      onCancel={async () => {
        if (!contextChanged || (await work.command({ kind: "cancel_context" }))) setEditingContext(false)
      }}
      onGenerate={() => {
        void confirmAction({
          title: t("workspace.prepareAgainWithSources"),
          description: t("workspace.prepareAgainDescription"),
          confirmLabel: t("workspace.prepareAgain"),
        }).then((ok) => {
          if (ok) void generate(usableAudio())
        })
      }}
    />
  )
  const correcting = !record.final && record.revisions.length > 0
  const phase: ConsultationPhase = record.final
    ? "saved"
    : finalizing
      ? "finalizing"
      : preparing
        ? "preparing"
        : reviewing
          ? manual
            ? "manual"
            : record.ai_state === "failed"
              ? "failed"
              : "review"
          : processing
            ? "preparing"
            : needsRecovery && !manual
              ? "interrupted"
              : audioProgress
  const marks = sectionMarks(document, record.ai_output)
  const savedSeconds = record.segments.reduce((n, x) => n + x.samples / SAMPLE_RATE, 0)
  const audioUntil =
    record.capture_expires_at && Date.parse(record.capture_expires_at) > openedAt && record.segments.length
      ? untilText(locale, record.capture_expires_at)
      : null
  const blockReason = addingDiagnosis
    ? null
    : contextChanged
      ? t("workspace.blockContext")
      : audioActive
        ? t("workspace.blockAudio")
        : !document.summary.trim()
          ? t("workspace.blockSummary")
          : null
  const regenerate = () => {
    void (async () => {
      if (
        record.ai_output &&
        !(await confirmAction({
          title: t("workspace.prepareAgainTitle"),
          description: t("workspace.prepareAgainDescription"),
          confirmLabel: t("workspace.prepareAgain"),
        }))
      )
        return
      void generate(usableAudio())
    })()
  }
  const medication = (index: number, patch: Partial<ConsultationDocument["medicationOptions"][number]>) =>
    field(
      "medicationOptions",
      document.medicationOptions.map((o, i) => (i === index ? { ...o, ...patch } : o)),
    )
  return (
    <>
      {patientModal}
      {contextBar}
      <div className="voice-flow voice-grid mx-auto w-full max-w-workspace px-4 py-4 sm:px-6 lg:py-6">
        <ConsultationHeader phase={phase} back={back} correcting={correcting} />
        <aside aria-label={t("workspace.railLabel")} className="voice-rail space-y-4">
          <ConsultationPatientCard patient={patient} onOpen={openPatient} />
          {contextPanel}
        </aside>
        <div className="voice-main min-w-0 space-y-5">
          {work.error && (
            <div role="alert" className="space-y-3 rounded-card border border-danger-border bg-danger-soft p-4 text-body-sm">
              <p className="flex items-start gap-2 font-semibold text-danger-ink">
                <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                {work.error}
              </p>
              {(work.uncertain || work.saveFailed) && (
                <Button variant="outline" disabled={work.busy} onClick={() => void work.retry()}>
                  {work.uncertain ? t("workspace.checkOperation") : t("workspace.retrySave")}
                </Button>
              )}
              {work.conflict && (
                <Button
                  variant="outline"
                  onClick={() => {
                    void confirmAction({
                      title: t("workspace.loadSavedTitle"),
                      description: t("workspace.loadSavedDescription"),
                      confirmLabel: t("workspace.loadSaved"),
                      tone: "danger",
                    }).then((ok) => {
                      if (ok) void work.reload(true)
                    })
                  }}
                >
                  {t("workspace.loadSaved")}
                </Button>
              )}
            </div>
          )}
          {record.final ? (
            <>
              <section className="space-y-3 rounded-card border border-ok-border bg-ok-soft p-5">
                <p className="flex items-center gap-2 text-body font-semibold text-ok-ink">
                  <Check aria-hidden="true" className="size-5" />
                  {t("workspace.savedInHistory")}
                </p>
                <SnapshotMeta snapshot={record.final} />
                <div className="flex flex-wrap gap-2">
                  <Button asChild>
                    <Link href="/consultations/new">
                      <Plus aria-hidden="true" />
                      {t("workspace.nextPatient")}
                    </Link>
                  </Button>
                  <FinalReportDownload consultationId={id} />
                  {record.revisions.length > 0 && (
                    <Button asChild variant="outline">
                      <Link href={`/consultations/${id}/care-deliveries`}>
                        <Heart aria-hidden="true" />
                        {t("workspace.shareWithCare")}
                      </Link>
                    </Button>
                  )}
                  <Button variant="outline" disabled={blocked} onClick={() => void work.command({ kind: "amend" })}>
                    <Pencil aria-hidden="true" />
                    {t("workspace.amend")}
                  </Button>
                </div>
              </section>
              <SavedDocument snapshot={record.final} index />
            </>
          ) : (
            <>
              {correcting && (
                <div className="flex items-start gap-2 rounded-card border border-brand-border bg-brand-soft p-4 text-body-sm">
                  <Pencil aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-brand-ink" />
                  <div>
                    <p className="font-semibold">
                      {t("workspace.amending", { version: Math.max(...record.revisions.map((r) => r.revision)) })}
                    </p>
                    <p>{t("workspace.amendingNote", { next: Math.max(...record.revisions.map((r) => r.revision)) + 1 })}</p>
                  </div>
                </div>
              )}
              {needsRecovery && !manual ? (
                <section className="space-y-3 rounded-card border border-brand-border bg-brand-soft p-5 sm:p-6">
                  <h2 className="text-section">{t("workspace.resumeTitle")}</h2>
                  <p className="text-body">
                    {savedSeconds >= 60
                      ? t("workspace.savedMinutes", { minutes: Math.floor(savedSeconds / 60) })
                      : t("workspace.savedAudio")}{" "}
                    {t("workspace.resumeHint")}
                  </p>
                  <p className="text-body-sm text-ink-muted">{t("workspace.notRecoverable")}</p>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      disabled={blocked}
                      onClick={async () => {
                        if (await work.command({ kind: "recover" })) setRecovered(true)
                      }}
                    >
                      <RefreshCw aria-hidden="true" />
                      {t("workspace.recoverAudio")}
                    </Button>
                    <Button variant="outline" onClick={() => setManual(true)}>
                      <Pencil aria-hidden="true" />
                      {t("workspace.continueTyping")}
                    </Button>
                  </div>
                </section>
              ) : (
                !manual &&
                !reviewing &&
                !processing &&
                record.ai_state !== "completed" && (
                  <RecoverableRecorder
                    id={id}
                    record={record}
                    disabled={blocked}
                    begin={async (captureId) => {
                      const ok = await work.command({ kind: "capture", captureId, consent: true })
                      if (ok) setCaptureHere(true)
                      return ok
                    }}
                    finished={generate}
                    onActive={setAudioActive}
                    onProgress={setAudioProgress}
                  />
                )
              )}
              {!review && !audioActive && !needsRecovery && (
                <p className="flex flex-wrap items-center gap-x-1 text-body-sm text-ink-muted">
                  {t("workspace.noMicrophone")}
                  <Button variant="ghost" tone="brand" className="px-2" disabled={blocked} onClick={() => setManual(true)}>
                    <Pencil aria-hidden="true" />
                    {t("workspace.typeInstead")}
                  </Button>
                </p>
              )}
              {audioActive && (
                <p className="flex flex-wrap items-center gap-x-1 text-body-sm text-ink-muted">
                  {t("workspace.finishTyping")}
                  <Button
                    variant="ghost"
                    tone="brand"
                    className="px-2"
                    onClick={() => {
                      void confirmAction({
                        title: t("workspace.continueTypingTitle"),
                        description: t("workspace.continueTypingDescription"),
                        confirmLabel: t("workspace.continueTyping"),
                      }).then((ok) => {
                        if (ok) setManual(true)
                      })
                    }}
                  >
                    <Pencil aria-hidden="true" />
                    {t("workspace.continueTyping")}
                  </Button>
                </p>
              )}
              {processing && (
                <section role="status" className="space-y-4 rounded-card border border-brand-border bg-brand-soft p-5 sm:p-6">
                  <h2 className="flex items-center gap-3 text-section">
                    <LoaderCircle aria-hidden="true" className="size-5 text-brand-ink motion-safe:animate-spin" />
                    {t("workspace.preparingTitle")}
                  </h2>
                  <p className="text-body">{t("workspace.preparingBody")}</p>
                  <p className="text-body-sm text-ink-muted">{t("workspace.preparingLeave")}</p>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="outline"
                      onClick={async () => {
                        if (await work.command({ kind: "save", document })) setManual(true)
                      }}
                    >
                      <Pencil aria-hidden="true" />
                      {t("workspace.completeManually")}
                    </Button>
                    <Button asChild variant="ghost" tone="brand">
                      <Link href="/consultations">{t("workspace.goToConsultations")}</Link>
                    </Button>
                  </div>
                </section>
              )}
              {record.ai_state === "failed" && !manual && (
                <section role="alert" className="space-y-3 rounded-card border border-caution-border bg-caution-soft p-5 sm:p-6">
                  <h2 className="flex items-center gap-3 text-section">
                    <TriangleAlert aria-hidden="true" className="size-5 text-caution-ink" />
                    {t("workspace.failedTitle")}
                  </h2>
                  <p className="text-body">
                    {audioUntil
                      ? t("workspace.failedWithAudio", { until: audioUntil })
                      : t("workspace.failedWithoutAudio")}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      disabled={blocked || audioActive}
                      onClick={async () => {
                        if (
                          !record.segments.length ||
                          manual ||
                          (record.capture_expires_at && Date.parse(record.capture_expires_at) <= Date.now())
                        )
                          await generate(0)
                        else if (await work.command({ kind: "retry" })) await generate(record.segments.length)
                      }}
                    >
                      <RefreshCw aria-hidden="true" />
                      {t("workspace.retryPreparation")}
                    </Button>
                    <Button variant="outline" disabled={blocked || audioActive} onClick={() => setManual(true)}>
                      <Pencil aria-hidden="true" />
                      {t("workspace.completeTyping")}
                    </Button>
                  </div>
                </section>
              )}
              {reviewing && (
                <section className="space-y-5" aria-label={t("workspace.reviewLabel")}>
                  <ReviewIndex marks={marks} />
                  {manual && !record.ai_output && (
                    <p className="flex items-start gap-2 rounded-card border border-line bg-surface p-4 text-body-sm">
                      <Pencil aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-ink-muted" />
                      {t("workspace.manualNote")}
                    </p>
                  )}
                  {!!document.limitations.length && (
                    <div className="flex items-start gap-2 rounded-card border border-brand-border bg-brand-soft p-4 text-body-sm">
                      <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-brand-ink" />
                      <div>
                        <h2 className="font-semibold">{t("workspace.limitationsTitle")}</h2>
                        <ul className="mt-1 list-disc space-y-1 pl-5">
                          {document.limitations.map((s, i) => (
                            <li key={i}>{s}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  )}
                  <fieldset disabled={work.conflict || work.uncertain || finalizing} className="min-w-0 space-y-5">
                    <legend className="sr-only">{t("workspace.documentLegend")}</legend>
                    <ReviewSection id="relato" title={t("groups.relato")} mark={marks.relato}>
                      <TextField label={tv("sections.reason")} value={document.reason} onChange={(v) => field("reason", v)} compact />
                      <TextField label={tv("sections.summary")} value={document.summary} onChange={(v) => field("summary", v)} />
                      <TextField label={tv("sections.findings")} value={document.findings} onChange={(v) => field("findings", v)} />
                    </ReviewSection>
                    <DiagnosisReview
                      key={`${id}:${record.generation}`}
                      diagnoses={document.diagnoses}
                      onChange={(diagnoses) => field("diagnoses", diagnoses)}
                      adding={addingDiagnosis}
                      onAddingChange={setAddingDiagnosis}
                      mark={marks.diagnosticos}
                    />
                    <ReviewSection id="indicaciones" title={t("groups.indicaciones")} mark={marks.indicaciones}>
                      <TextField
                        label={tv("sections.recommendations")}
                        value={document.recommendations}
                        onChange={(v) => field("recommendations", v)}
                      />
                      <div className="space-y-1.5 rounded-control border-l-4 border-ok bg-ok-soft/40 p-3">
                        <TextField
                          label={tv("sections.doctorTreatment")}
                          hint={t("workspace.doctorTreatmentHint")}
                          value={document.doctorTreatment}
                          onChange={(v) => field("doctorTreatment", v)}
                        />
                      </div>
                      {document.medicationOptions.length > 0 && (
                        <div className="space-y-2">
                          <h3 className="text-block">{tv("sections.medicationOptions")}</h3>
                          <p className="text-body-sm text-ink-muted">{t("workspace.medicationHint")}</p>
                          {document.medicationOptions.map((option, index) => (
                            <div key={index} className="space-y-3 rounded-control border border-line p-4">
                              <TextField
                                label={t("workspace.option", { number: index + 1 })}
                                compact
                                value={option.name}
                                onChange={(v) => medication(index, { name: v })}
                              />
                              <TextField
                                label={t("workspace.optionRationale", { number: index + 1 })}
                                maxLength={2000}
                                value={option.rationale}
                                onChange={(v) => medication(index, { rationale: v })}
                              />
                              {option.references.map((r) => (
                                <a
                                  className="flex items-center gap-1.5 break-words text-body-sm text-brand-ink underline"
                                  key={r.url}
                                  href={r.url}
                                  target="_blank"
                                  rel="noreferrer"
                                >
                                  <FileText aria-hidden="true" className="size-4 shrink-0 text-ink-muted" />
                                  {r.title}
                                </a>
                              ))}
                              <Button
                                variant="ghost"
                                tone="brand"
                                className="-ml-3"
                                onClick={() => field("medicationOptions", document.medicationOptions.filter((_, i) => i !== index))}
                              >
                                <X aria-hidden="true" />
                                {t("workspace.removeOption")}
                              </Button>
                            </div>
                          ))}
                        </div>
                      )}
                    </ReviewSection>
                    <ReviewSection id="seguimiento" title={t("groups.seguimiento")} mark={marks.seguimiento}>
                      <TextField label={tv("sections.alarms")} value={document.alarms} onChange={(v) => field("alarms", v)} />
                      <TextField label={tv("sections.followUp")} value={document.followUp} onChange={(v) => field("followUp", v)} />
                    </ReviewSection>
                    <ReviewSection
                      id="prioridad"
                      title={tv("priority.title")}
                      mark={marks.prioridad}
                      extra={<PriorityBadge level={document.triage.level} />}
                    >
                      <p className="text-body-sm text-ink-muted">{t("workspace.priorityScale")}</p>
                      <PrioritySelector value={document.triage.level} onChange={(level) => field("triage", { ...document.triage, level })} />
                      <TextField
                        label={t("workspace.priorityRationale")}
                        maxLength={2000}
                        value={document.triage.rationale}
                        onChange={(v) => field("triage", { ...document.triage, rationale: v })}
                      />
                      <TextField
                        label={t("workspace.priorityMissing")}
                        hint={t("workspace.onePerLine")}
                        value={document.triage.missing.join("\n")}
                        onChange={(v) => field("triage", { ...document.triage, missing: v ? v.split("\n") : [] })}
                      />
                      <details className="text-body-sm">
                        <summary className="inline-flex min-h-11 cursor-pointer items-center font-semibold text-brand-ink">
                          {t("workspace.scaleToggle")}
                        </summary>
                        <ul className="space-y-1">
                          {PRIORITY_LEVELS.map((n) => (
                            <li key={n}>
                              {n} · {priorityColor(n, tv)} · {priorityLabel(n, tv)}: {priorityReference(n, tv)}
                            </li>
                          ))}
                        </ul>
                        <p className="mt-2 text-ink-muted">{t("workspace.scaleNote")}</p>
                      </details>
                    </ReviewSection>
                  </fieldset>
                  {!processing && !contextEditing && (
                    <div className="flex flex-col gap-3 rounded-card border border-dashed border-line-strong p-4 sm:flex-row sm:items-center">
                      <p className="min-w-0 flex-1 text-body-sm text-ink-muted">
                        {record.ai_output ? t("workspace.prepareAgainHint") : t("workspace.prepareHint")}
                      </p>
                      <Button
                        variant="outline"
                        disabled={blocked || audioActive || (!document.summary.trim() && !record.segments.length)}
                        onClick={regenerate}
                      >
                        <Sparkles aria-hidden="true" />
                        {record.ai_output ? t("workspace.prepareAgainAi") : t("workspace.prepareAi")}
                      </Button>
                    </div>
                  )}
                </section>
              )}
            </>
          )}
          <ConsultationScheduling id={id} patientId={patient.id} confirmed={!!record.final} />
          {record.revisions.some((s) => s.revision !== record.final?.revision) && (
            <details className="group rounded-card border border-line bg-surface p-4">
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-body-sm font-semibold">
                <History aria-hidden="true" className="size-4 text-ink-muted" />
                {t("workspace.previousVersions", {
                  count: record.revisions.filter((s) => s.revision !== record.final?.revision).length,
                })}
              </summary>
              <div className="mt-3 space-y-3">
                {record.revisions
                  .filter((s) => s.revision !== record.final?.revision)
                  .map((s) => (
                    <details key={s.revision} className="rounded-control border border-line p-3">
                      <summary className="flex min-h-11 cursor-pointer items-center text-body-sm font-semibold">
                        {t("workspace.versionAt", { revision: s.revision, moment: momentText(locale, s.confirmedAt) })}
                      </summary>
                      <SnapshotMeta snapshot={s} />
                      <SavedDocument snapshot={s} />
                    </details>
                  ))}
              </div>
            </details>
          )}
        </div>
        {reviewing && !record.final && (
          <footer
            ref={footer}
            className="voice-finalize-bar fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface px-3 py-2 pb-[max(.5rem,env(safe-area-inset-bottom))] shadow-bar sm:px-6"
          >
            <div className="mx-auto flex max-w-workspace flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <div className="min-w-0">
                {/* El estado del guardado vive acá; el botón conserva su nombre (rework L0). */}
                <p
                  role="status"
                  className={cn(
                    "flex items-center gap-2 text-body-sm font-semibold",
                    unsaved && !addingDiagnosis && !finalizing && "text-danger-ink",
                    addingDiagnosis && "text-caution-ink",
                  )}
                >
                  {addingDiagnosis ? (
                    <TriangleAlert className="size-4 shrink-0" aria-hidden="true" />
                  ) : finalizing || savingChanges ? (
                    <LoaderCircle className="size-4 shrink-0 motion-safe:animate-spin" aria-hidden="true" />
                  ) : unsaved ? (
                    <CircleAlert className="size-4 shrink-0" aria-hidden="true" />
                  ) : pendingChanges ? (
                    <span className="mx-1 size-2 shrink-0 rounded-full bg-ink-muted" aria-hidden="true" />
                  ) : (
                    <Check className="size-4 shrink-0 text-ok" aria-hidden="true" />
                  )}
                  {t(
                    addingDiagnosis
                      ? "workspace.saveState.addingDiagnosis"
                      : finalizing
                        ? "workspace.saveState.finalizing"
                        : unsaved
                          ? "workspace.saveState.unsaved"
                          : savingChanges
                            ? "workspace.saveState.saving"
                            : pendingChanges
                              ? "workspace.saveState.pending"
                              : "workspace.saveState.saved",
                  )}
                </p>
                {blockReason && !finalizing ? (
                  <p className="text-meta font-semibold text-caution-ink">{blockReason}</p>
                ) : (
                  <p className="text-meta text-ink-muted">{t("workspace.finalizeNote")}</p>
                )}
              </div>
              <Button
                tone="success"
                className="w-full sm:w-auto"
                aria-busy={finalizing || undefined}
                disabled={
                  blocked ||
                  work.dirty ||
                  audioActive ||
                  contextChanged ||
                  (processing && !manual) ||
                  !document.summary.trim()
                }
                onClick={() => {
                  if (!work.dirty && !work.busy && !work.saveFailed)
                    void work.command({ kind: "finalize", reviewed: true })
                }}
              >
                {finalizing ? (
                  <LoaderCircle className="size-4 motion-safe:animate-spin" aria-hidden="true" />
                ) : (
                  <Check className="size-4" aria-hidden="true" />
                )}
                {t("workspace.finalize")}
              </Button>
            </div>
          </footer>
        )}
      </div>
    </>
  )
}
function TextField({
  label,
  value,
  onChange,
  compact = false,
  maxLength = 12000,
  hint,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  compact?: boolean
  maxLength?: number
  hint?: string
}) {
  return (
    <label className="block space-y-1.5">
      <span className="block text-body-sm font-semibold">{label}</span>
      {hint && <span className="block text-body-sm text-ink-muted">{hint}</span>}
      <Textarea
        autoResize
        aria-label={label}
        value={value}
        maxLength={compact ? 2000 : maxLength}
        rows={compact ? 1 : 2}
        className="field-input"
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  )
}

function SnapshotMeta({ snapshot }: { snapshot: Snapshot }) {
  const t = useTranslations("consultations.savedDocument")
  const { locale } = useFormat()
  return (
    <div className="space-y-1">
      <p className="text-body-sm tabular-nums">
        {t("meta", { revision: snapshot.revision, doctor: snapshot.doctor.name, moment: momentText(locale, snapshot.confirmedAt) })}
      </p>
      {snapshot.aiState !== "completed" && <p className="text-body-sm text-ink-muted">{t("aiIncomplete")}</p>}
    </div>
  )
}

// Rótulo en voice.diagnosis.status.<estado> (ADR-042).
const DIAGNOSIS_TAG = {
  confirmado: { tone: "success", dashed: false },
  provisional: { tone: "brand", dashed: true },
  descartado: { tone: "neutral", dashed: false },
} as const

/** Documento confirmado en lectura (mockup 09b): mismas secciones que la revisión. `index` agrega el índice fijo. */
export function SavedDocument({ snapshot, index = false, page = false }: { snapshot: Snapshot; index?: boolean; page?: boolean }) {
  const t = useTranslations("consultations")
  const tv = useTranslations("voice")
  const d = snapshot.document
  const fields = (rows: [string, string][]) => {
    const present = rows.filter(([, text]) => text.trim())
    return present.length ? (
      present.map(([label, text]) => (
        <ReadField key={label} label={label}>
          {text}
        </ReadField>
      ))
    ) : (
      <p className="text-body-sm text-ink-muted">{t("savedDocument.noData")}</p>
    )
  }
  const sections = (
    <>
      <ReviewSection id="relato" title={t("groups.relato")}>
        {fields([
          [tv("sections.reason"), d.reason],
          [tv("sections.summary"), d.summary],
          [tv("sections.findings"), d.findings],
        ])}
      </ReviewSection>
      <ReviewSection id="diagnosticos" title={tv("sections.diagnoses")}>
        {d.diagnoses.filter((x) => x.name.trim()).length ? (
          <ul className="space-y-3">
            {d.diagnoses
              .filter((x) => x.name.trim())
              .map((x, i) => {
                const tag = DIAGNOSIS_TAG[x.status]
                return (
                  <li key={i} className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className={cn("text-body font-semibold", x.status === "descartado" && "text-ink-muted")}>{x.name}</p>
                      <StatusTag tone={tag.tone} dashed={tag.dashed}>
                        {tv(`diagnosis.status.${x.status}`)}
                      </StatusTag>
                    </div>
                    {x.basis.trim() && <p className="whitespace-pre-wrap break-words text-body-sm text-ink-muted">{x.basis}</p>}
                  </li>
                )
              })}
          </ul>
        ) : (
          <p className="text-body-sm text-ink-muted">{t("savedDocument.noDiagnoses")}</p>
        )}
      </ReviewSection>
      <ReviewSection id="indicaciones" title={t("groups.indicaciones")}>
        {fields([
          [tv("sections.recommendations"), d.recommendations],
          [tv("sections.doctorTreatment"), d.doctorTreatment],
          [
            tv("sections.medicationOptions"),
            d.medicationOptions
              .map(
                (x) =>
                  `${x.name}: ${x.rationale}${
                    x.references.length
                      ? `\n${t("savedDocument.sources", { sources: x.references.map((r) => `${r.title} (${r.url})`).join("; ") })}`
                      : ""
                  }`,
              )
              .join("\n\n"),
          ],
        ])}
      </ReviewSection>
      <ReviewSection id="seguimiento" title={t("groups.seguimiento")}>
        {fields([
          [tv("sections.alarms"), d.alarms],
          [tv("sections.followUp"), d.followUp],
        ])}
      </ReviewSection>
      <ReviewSection id="prioridad" title={tv("priority.title")}>
        <PriorityBadge level={d.triage.level} />
        {fields([
          [t("savedDocument.rationale"), d.triage.rationale],
          [t("savedDocument.missing"), d.triage.missing.join("; ")],
        ])}
      </ReviewSection>
      {d.limitations.length > 0 && (
        <ReviewSection id="limitaciones" title={tv("sections.limitations")}>
          <ul className="list-disc space-y-1 pl-5 text-body">
            {d.limitations.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ul>
        </ReviewSection>
      )}
    </>
  )
  if (index)
    return (
      <article className="space-y-5" aria-label={t("savedDocument.confirmed")}>
        <ReviewIndex page={page} />
        {sections}
      </article>
    )
  // Versiones anteriores: sin identificadores de sección, para no repetirlos en la página.
  return (
    <article className="mt-3 space-y-3" aria-label={t("savedDocument.version", { revision: snapshot.revision })}>
      {documentSectionTexts(d, tv)
        .filter(({ text }) => text.trim())
        .map(({ id, label, text }) => (
          <ReadField key={id} label={label}>
            {text}
          </ReadField>
        ))}
    </article>
  )
}
