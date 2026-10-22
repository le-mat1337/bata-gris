"use client"
import { ConsultationScheduling } from "@/components/scheduling/consultation-scheduling"
import { useLayoutEffect, useRef, useState } from "react"
import Link from "next/link"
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
import { momentInWords } from "@/lib/ui-patient"
import { cn } from "@/lib/utils"
import { ConsultationHeader, type ConsultationPhase } from "./consultation-header"
import { ReadField, ReviewIndex, ReviewSection, sectionMarks } from "./review-document"
import { FinalReportDownload } from "./final-report-download"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { PatientDataModal } from "@/components/patients/patient-data-modal"
import { useDeviceCalendar } from "@/components/home/use-device-calendar"
import { useVoiceConsultation } from "@/hooks/use-voice-consultation"
import {
  documentSections,
  sameSources,
  TRIAGE,
  type ConsultationDocument,
  type Snapshot,
} from "@/lib/voice/contracts"
import type { PatientDetails } from "@/lib/patients/details"
import {
  ConsultationContextBar,
  ConsultationPatientCard,
  ConsultationSources,
} from "./consultation-context-panel"
import { CONSULTATIONS_BACK, type BackTarget } from "@/lib/ui-back"
import { DiagnosisReview } from "./diagnosis-review"
import { RecoverableRecorder, type RecorderProgress } from "./recoverable-recorder"
import { useWorkProtection } from "./work-protection"
import { confirmAction } from "@/components/ui/confirm-dialog"
import { PriorityBadge } from "@/components/ui/priority-badge"
import { PrioritySelector } from "./priority-selector"

export function VoiceWorkspace({
  id,
  patient: initialPatient,
  back = CONSULTATIONS_BACK,
}: {
  id: string
  patient: PatientDetails
  back?: BackTarget
}) {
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
            <h1 className="text-title-sm">Consulta</h1>
          </header>
          <aside aria-label="Ficha y antecedentes" className="voice-rail">
            <ConsultationPatientCard patient={patient} onOpen={openPatient} />
          </aside>
          <section className="voice-main space-y-3 rounded-card border border-line bg-surface p-5 shadow-card">
            {work.error ? (
              <div role="alert" className="space-y-3">
                <p className="font-medium text-danger-ink">{work.error}</p>
                <Button variant="outline" onClick={() => void work.reload(true)}>
                  Reintentar
                </Button>
              </div>
            ) : (
              <>
                <p role="status" className="sr-only">
                  Cargando consulta y antecedentes…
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
          title: "¿Volver a preparar la consulta con estos antecedentes?",
          description: "El nuevo resultado reemplazará el borrador actual.",
          confirmLabel: "Volver a preparar",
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
      ? new Intl.DateTimeFormat("es-AR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(
          new Date(record.capture_expires_at),
        )
      : null
  const blockReason = addingDiagnosis
    ? null
    : contextChanged
      ? "Volvé a preparar o cancelá el cambio de antecedentes para finalizar."
      : audioActive
        ? "Esperá a que termine de guardarse el audio para finalizar."
        : !document.summary.trim()
          ? "Completá el resumen clínico para finalizar."
          : null
  const regenerate = () => {
    void (async () => {
      if (
        record.ai_output &&
        !(await confirmAction({
          title: "¿Volver a preparar la consulta?",
          description: "El nuevo resultado reemplazará el borrador actual.",
          confirmLabel: "Volver a preparar",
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
        <aside aria-label="Ficha y antecedentes" className="voice-rail space-y-4">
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
                  {work.uncertain ? "Comprobar operación" : "Reintentar guardado"}
                </Button>
              )}
              {work.conflict && (
                <Button
                  variant="outline"
                  onClick={() => {
                    void confirmAction({
                      title: "¿Cargar la versión guardada?",
                      description: "Copiá antes los cambios que quieras conservar.",
                      confirmLabel: "Cargar versión guardada",
                      tone: "danger",
                    }).then((ok) => {
                      if (ok) void work.reload(true)
                    })
                  }}
                >
                  Cargar versión guardada
                </Button>
              )}
            </div>
          )}
          {record.final ? (
            <>
              <section className="space-y-3 rounded-card border border-ok-border bg-ok-soft p-5">
                <p className="flex items-center gap-2 text-body font-semibold text-ok-ink">
                  <Check aria-hidden="true" className="size-5" />
                  Guardada en el historial
                </p>
                <SnapshotMeta snapshot={record.final} />
                <div className="flex flex-wrap gap-2">
                  <Button asChild>
                    <Link href="/consultations/new">
                      <Plus aria-hidden="true" />
                      Siguiente paciente
                    </Link>
                  </Button>
                  <FinalReportDownload consultationId={id} label="Descargar PDF" />
                  {record.revisions.length > 0 && (
                    <Button asChild variant="outline">
                      <Link href={`/consultations/${id}/care-deliveries`}>
                        <Heart aria-hidden="true" />
                        Entregar al cuidado
                      </Link>
                    </Button>
                  )}
                  <Button variant="outline" disabled={blocked} onClick={() => void work.command({ kind: "amend" })}>
                    <Pencil aria-hidden="true" />
                    Corregir consulta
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
                    <p className="font-semibold">Estás corrigiendo la versión {Math.max(...record.revisions.map((r) => r.revision))}</p>
                    <p>
                      La versión confirmada se conserva en el historial. Al finalizar se guarda la versión{" "}
                      {Math.max(...record.revisions.map((r) => r.revision)) + 1}.
                    </p>
                  </div>
                </div>
              )}
              {needsRecovery && !manual ? (
                <section className="space-y-3 rounded-card border border-brand-border bg-brand-soft p-5 sm:p-6">
                  <h2 className="text-section">Retomar grabación</h2>
                  <p className="text-body">
                    {savedSeconds >= 60
                      ? `Hay ${Math.floor(savedSeconds / 60)} ${Math.floor(savedSeconds / 60) === 1 ? "minuto" : "minutos"} de audio guardado de esta consulta.`
                      : "Hay audio guardado de esta consulta."}{" "}
                    Podés recuperarlo y seguir grabando, o continuar por escrito.
                  </p>
                  <p className="text-body-sm text-ink-muted">
                    El audio que no llegó a guardarse antes de cerrar no se puede recuperar.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      disabled={blocked}
                      onClick={async () => {
                        if (await work.command({ kind: "recover" })) setRecovered(true)
                      }}
                    >
                      <RefreshCw aria-hidden="true" />
                      Recuperar audio guardado
                    </Button>
                    <Button variant="outline" onClick={() => setManual(true)}>
                      <Pencil aria-hidden="true" />
                      Continuar por escrito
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
                  ¿Sin micrófono o preferís no grabar?
                  <Button variant="ghost" tone="brand" className="px-2" disabled={blocked} onClick={() => setManual(true)}>
                    <Pencil aria-hidden="true" />
                    Escribir consulta
                  </Button>
                </p>
              )}
              {audioActive && (
                <p className="flex flex-wrap items-center gap-x-1 text-body-sm text-ink-muted">
                  ¿Preferís terminarla por escrito?
                  <Button
                    variant="ghost"
                    tone="brand"
                    className="px-2"
                    onClick={() => {
                      void confirmAction({
                        title: "¿Continuar por escrito?",
                        description: "Se conservará el audio ya guardado. El audio pendiente de subir se descartará.",
                        confirmLabel: "Continuar por escrito",
                      }).then((ok) => {
                        if (ok) setManual(true)
                      })
                    }}
                  >
                    <Pencil aria-hidden="true" />
                    Continuar por escrito
                  </Button>
                </p>
              )}
              {processing && (
                <section role="status" className="space-y-4 rounded-card border border-brand-border bg-brand-soft p-5 sm:p-6">
                  <h2 className="flex items-center gap-3 text-section">
                    <LoaderCircle aria-hidden="true" className="size-5 text-brand-ink motion-safe:animate-spin" />
                    Preparando tu consulta
                  </h2>
                  <p className="text-body">
                    Transcribimos el audio y preparamos el documento con los antecedentes elegidos. Suele tardar unos minutos.
                  </p>
                  <p className="text-body-sm text-ink-muted">
                    Podés salir: la consulta queda en «Por terminar». Si te quedás en esta pantalla, el documento aparece solo
                    cuando esté listo.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="outline"
                      onClick={async () => {
                        if (await work.command({ kind: "save", document })) setManual(true)
                      }}
                    >
                      <Pencil aria-hidden="true" />
                      Completar manualmente
                    </Button>
                    <Button asChild variant="ghost" tone="brand">
                      <Link href="/consultations">Ir a Consultas</Link>
                    </Button>
                  </div>
                </section>
              )}
              {record.ai_state === "failed" && !manual && (
                <section role="alert" className="space-y-3 rounded-card border border-caution-border bg-caution-soft p-5 sm:p-6">
                  <h2 className="flex items-center gap-3 text-section">
                    <TriangleAlert aria-hidden="true" className="size-5 text-caution-ink" />
                    No pudimos preparar el documento
                  </h2>
                  <p className="text-body">
                    {audioUntil
                      ? `El audio guardado sigue disponible hasta el ${audioUntil}. Podés reintentar o completar el documento a mano.`
                      : "Podés reintentar con el material disponible o completar el documento a mano."}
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
                      Reintentar preparación
                    </Button>
                    <Button variant="outline" disabled={blocked || audioActive} onClick={() => setManual(true)}>
                      <Pencil aria-hidden="true" />
                      Completar por escrito
                    </Button>
                  </div>
                </section>
              )}
              {reviewing && (
                <section className="space-y-5" aria-label="Revisión de la consulta">
                  <ReviewIndex marks={marks} />
                  {manual && !record.ai_output && (
                    <p className="flex items-start gap-2 rounded-card border border-line bg-surface p-4 text-body-sm">
                      <Pencil aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-ink-muted" />
                      Escribís la consulta sin audio. Completá al menos el resumen clínico; podés pedir a la IA que prepare el
                      documento a partir de lo escrito.
                    </p>
                  )}
                  {!!document.limitations.length && (
                    <div className="flex items-start gap-2 rounded-card border border-brand-border bg-brand-soft p-4 text-body-sm">
                      <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-brand-ink" />
                      <div>
                        <h2 className="font-semibold">Antes de revisar, la IA avisa:</h2>
                        <ul className="mt-1 list-disc space-y-1 pl-5">
                          {document.limitations.map((s, i) => (
                            <li key={i}>{s}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  )}
                  <fieldset disabled={work.conflict || work.uncertain || finalizing} className="min-w-0 space-y-5">
                    <legend className="sr-only">Documento de la consulta</legend>
                    <ReviewSection id="relato" title="Relato clínico" mark={marks.relato}>
                      <TextField label="Motivo de consulta" value={document.reason} onChange={(v) => field("reason", v)} compact />
                      <TextField label="Resumen clínico" value={document.summary} onChange={(v) => field("summary", v)} />
                      <TextField label="Hallazgos" value={document.findings} onChange={(v) => field("findings", v)} />
                    </ReviewSection>
                    <DiagnosisReview
                      key={`${id}:${record.generation}`}
                      diagnoses={document.diagnoses}
                      onChange={(diagnoses) => field("diagnoses", diagnoses)}
                      adding={addingDiagnosis}
                      onAddingChange={setAddingDiagnosis}
                      mark={marks.diagnosticos}
                    />
                    <ReviewSection id="indicaciones" title="Indicaciones" mark={marks.indicaciones}>
                      <TextField
                        label="Recomendaciones sugeridas"
                        value={document.recommendations}
                        onChange={(v) => field("recommendations", v)}
                      />
                      <div className="space-y-1.5 rounded-control border-l-4 border-ok bg-ok-soft/40 p-3">
                        <TextField
                          label="Tratamiento indicado por el médico"
                          hint="Lo que indicaste vos. Se registra aparte de las sugerencias."
                          value={document.doctorTreatment}
                          onChange={(v) => field("doctorTreatment", v)}
                        />
                      </div>
                      {document.medicationOptions.length > 0 && (
                        <div className="space-y-2">
                          <h3 className="text-block">Opciones farmacológicas sin posología</h3>
                          <p className="text-body-sm text-ink-muted">Sugeridas con su fuente. Verificalas antes de indicar.</p>
                          {document.medicationOptions.map((option, index) => (
                            <div key={index} className="space-y-3 rounded-control border border-line p-4">
                              <TextField label={`Opción ${index + 1}`} compact value={option.name} onChange={(v) => medication(index, { name: v })} />
                              <TextField
                                label={`Fundamento de opción ${index + 1}`}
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
                                Quitar opción
                              </Button>
                            </div>
                          ))}
                        </div>
                      )}
                    </ReviewSection>
                    <ReviewSection id="seguimiento" title="Alarmas y seguimiento" mark={marks.seguimiento}>
                      <TextField label="Pautas de alarma" value={document.alarms} onChange={(v) => field("alarms", v)} />
                      <TextField label="Seguimiento" value={document.followUp} onChange={(v) => field("followUp", v)} />
                    </ReviewSection>
                    <ReviewSection
                      id="prioridad"
                      title="Prioridad orientativa"
                      mark={marks.prioridad}
                      extra={<PriorityBadge level={document.triage.level} />}
                    >
                      <p className="text-body-sm text-ink-muted">
                        Escala de cinco niveles inspirada en Manchester. No es Manchester formal.
                      </p>
                      <PrioritySelector value={document.triage.level} onChange={(level) => field("triage", { ...document.triage, level })} />
                      <TextField
                        label="Fundamento de la prioridad"
                        maxLength={2000}
                        value={document.triage.rationale}
                        onChange={(v) => field("triage", { ...document.triage, rationale: v })}
                      />
                      <TextField
                        label="Datos faltantes para evaluar la prioridad"
                        hint="Uno por línea."
                        value={document.triage.missing.join("\n")}
                        onChange={(v) => field("triage", { ...document.triage, missing: v ? v.split("\n") : [] })}
                      />
                      <details className="text-body-sm">
                        <summary className="inline-flex min-h-11 cursor-pointer items-center font-semibold text-brand-ink">
                          Ver escala y tiempos de referencia
                        </summary>
                        <ul className="space-y-1">
                          {Object.entries(TRIAGE).map(([n, t]) => (
                            <li key={n}>
                              {n} · {t.color} · {t.label}: {t.reference}
                            </li>
                          ))}
                        </ul>
                        <p className="mt-2 text-ink-muted">
                          Son referencias de la escala, no tiempos de espera indicados para este paciente. Esta aproximación del MVP
                          no implementa el protocolo Manchester validado.
                        </p>
                      </details>
                    </ReviewSection>
                  </fieldset>
                  {!processing && !contextEditing && (
                    <div className="flex flex-col gap-3 rounded-card border border-dashed border-line-strong p-4 sm:flex-row sm:items-center">
                      <p className="min-w-0 flex-1 text-body-sm text-ink-muted">
                        {record.ai_output
                          ? "¿Cambió algo del audio o de los antecedentes? Volver a preparar reemplaza este borrador; te pedimos confirmación."
                          : "La IA puede preparar el documento a partir del audio guardado o de lo que escribiste."}
                      </p>
                      <Button
                        variant="outline"
                        disabled={blocked || audioActive || (!document.summary.trim() && !record.segments.length)}
                        onClick={regenerate}
                      >
                        <Sparkles aria-hidden="true" />
                        {record.ai_output ? "Volver a preparar con IA" : "Preparar con IA"}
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
                Versiones confirmadas anteriores ·{" "}
                {record.revisions.filter((s) => s.revision !== record.final?.revision).length}
              </summary>
              <div className="mt-3 space-y-3">
                {record.revisions
                  .filter((s) => s.revision !== record.final?.revision)
                  .map((s) => (
                    <details key={s.revision} className="rounded-control border border-line p-3">
                      <summary className="flex min-h-11 cursor-pointer items-center text-body-sm font-semibold">
                        Versión {s.revision} · {momentInWords(s.confirmedAt)}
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
                  {addingDiagnosis
                    ? "Agregá o cancelá el diagnóstico pendiente"
                    : finalizing
                      ? "Finalizando consulta…"
                      : unsaved
                        ? "Cambios sin guardar"
                        : savingChanges
                          ? "Guardando cambios"
                          : pendingChanges
                            ? "Cambios pendientes"
                            : "Borrador guardado"}
                </p>
                {blockReason && !finalizing ? (
                  <p className="text-meta font-semibold text-caution-ink">{blockReason}</p>
                ) : (
                  <p className="text-meta text-ink-muted">
                    Al finalizar confirmás que revisaste el documento completo. Queda en el historial y podés corregirlo
                    después.
                  </p>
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
                Finalizar consulta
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
  return (
    <div className="space-y-1">
      <p className="text-body-sm tabular-nums">
        Versión {snapshot.revision} · Confirmada por {snapshot.doctor.name} el {momentInWords(snapshot.confirmedAt)}
      </p>
      {snapshot.aiState !== "completed" && (
        <p className="text-body-sm text-ink-muted">Análisis de IA no completado: documento revisado manualmente.</p>
      )}
    </div>
  )
}

const DIAGNOSIS_TAG = {
  confirmado: { tone: "success", label: "Confirmado", dashed: false },
  provisional: { tone: "brand", label: "Presuntivo", dashed: true },
  descartado: { tone: "neutral", label: "Descartado", dashed: false },
} as const

/** Documento confirmado en lectura (mockup 09b): mismas secciones que la revisión. `index` agrega el índice fijo. */
export function SavedDocument({ snapshot, index = false, page = false }: { snapshot: Snapshot; index?: boolean; page?: boolean }) {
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
      <p className="text-body-sm text-ink-muted">Sin datos registrados.</p>
    )
  }
  const sections = (
    <>
      <ReviewSection id="relato" title="Relato clínico">
        {fields([
          ["Motivo de consulta", d.reason],
          ["Resumen clínico", d.summary],
          ["Hallazgos", d.findings],
        ])}
      </ReviewSection>
      <ReviewSection id="diagnosticos" title="Diagnósticos">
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
                        {tag.label}
                      </StatusTag>
                    </div>
                    {x.basis.trim() && <p className="whitespace-pre-wrap break-words text-body-sm text-ink-muted">{x.basis}</p>}
                  </li>
                )
              })}
          </ul>
        ) : (
          <p className="text-body-sm text-ink-muted">Sin diagnósticos registrados.</p>
        )}
      </ReviewSection>
      <ReviewSection id="indicaciones" title="Indicaciones">
        {fields([
          ["Recomendaciones sugeridas", d.recommendations],
          ["Tratamiento indicado por el médico", d.doctorTreatment],
          [
            "Opciones farmacológicas sin posología",
            d.medicationOptions
              .map((x) => `${x.name}: ${x.rationale}${x.references.length ? `\nFuentes: ${x.references.map((r) => `${r.title} (${r.url})`).join("; ")}` : ""}`)
              .join("\n\n"),
          ],
        ])}
      </ReviewSection>
      <ReviewSection id="seguimiento" title="Alarmas y seguimiento">
        {fields([
          ["Pautas de alarma", d.alarms],
          ["Seguimiento", d.followUp],
        ])}
      </ReviewSection>
      <ReviewSection id="prioridad" title="Prioridad orientativa">
        <PriorityBadge level={d.triage.level} />
        {fields([
          ["Fundamento", d.triage.rationale],
          ["Datos faltantes", d.triage.missing.join("; ")],
        ])}
      </ReviewSection>
      {d.limitations.length > 0 && (
        <ReviewSection id="limitaciones" title="Limitaciones">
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
      <article className="space-y-5" aria-label="Documento confirmado">
        <ReviewIndex page={page} />
        {sections}
      </article>
    )
  // Versiones anteriores: sin identificadores de sección, para no repetirlos en la página.
  return (
    <article className="mt-3 space-y-3" aria-label={`Versión ${snapshot.revision}`}>
      {documentSections(d)
        .filter(([, text]) => text.trim())
        .map(([label, text]) => (
          <ReadField key={label} label={label}>
            {text}
          </ReadField>
        ))}
    </article>
  )
}
