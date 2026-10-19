"use client"
import { careDateTime } from "@/lib/care/datetime"
import { ConsultationScheduling } from "@/components/scheduling/consultation-scheduling"
import { useLayoutEffect, useRef, useState } from "react"
import Link from "next/link"
import { ArrowLeft, Check, ClipboardList, Download, FileText, LoaderCircle, Plus, Sparkles, TriangleAlert } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { PatientDataModal } from "@/components/patients/patient-data-modal"
import { useDeviceCalendar } from "@/components/home/use-device-calendar"
import { useVoiceConsultation } from "@/hooks/use-voice-consultation"
import { documentSections, sameSources, TRIAGE, type ConsultationDocument, type Priority, type Snapshot } from "@/lib/voice/contracts"
import type { PatientDetails } from "@/lib/patients/details"
import { ConsultationPatientCard, ConsultationSources } from "./consultation-context-panel"
import { DiagnosisReview } from "./diagnosis-review"
import { ConsultationProgress } from "./consultation-progress"
import { RecoverableRecorder, type RecorderProgress } from "./recoverable-recorder"
import { useWorkProtection } from "./work-protection"

export function VoiceWorkspace({ id, patient: initialPatient }: { id: string; patient: PatientDetails }) {
  const [patient, setPatient] = useState(initialPatient)
  const [patientModalOpen, setPatientModalOpen] = useState(false)
  const patientTrigger = useRef<HTMLButtonElement | null>(null)
  const calendar = useDeviceCalendar()
  const openPatient = (trigger: HTMLButtonElement) => {
    patientTrigger.current = trigger
    setPatientModalOpen(true)
  }
  const patientModal = patientModalOpen && calendar && <PatientDataModal
    key={patient.id}
    id={patient.id}
    mode="read"
    day={calendar.day}
    onClose={() => setPatientModalOpen(false)}
    onSaved={setPatient}
    returnFocus={() => patientTrigger.current?.focus()}
  />
  const work = useVoiceConsultation(id), { record, document, update } = work
  const [audioActive, setAudioActive] = useState(false), [manual, setManual] = useState(false), [preparing, setPreparing] = useState(false)
  const [audioProgress, setAudioProgress] = useState<RecorderProgress>("ready")
  const [editingContext, setEditingContext] = useState(false)
  const [addingDiagnosis, setAddingDiagnosis] = useState(false)
  const [recovered, setRecovered] = useState(false), [captureHere, setCaptureHere] = useState(false)
  const workspace = useRef<HTMLDivElement>(null), footer = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const root = workspace.current, bar = footer.current
    if (!root) return
    const measure = () => root.style.setProperty("--voice-footer-height", `${bar?.getBoundingClientRect().height ?? 0}px`)
    measure()
    if (!bar) return
    const observer = new ResizeObserver(measure)
    observer.observe(bar)
    return () => observer.disconnect()
  }, [record?.consultation_id, record?.final, record?.ai_state, manual, record?.document.summary])
  useWorkProtection(work.dirty || work.busy || work.uncertain)
  if (!record) return <>{patientModal}<div className="voice-flow voice-workspace-grid mx-auto w-full max-w-[1800px] px-3 py-3 sm:px-6"><div className="voice-patient-rail"><ConsultationPatientCard patient={patient} onOpen={openPatient} /></div><section className="voice-loading space-y-3 rounded-2xl border bg-white p-5">{work.error ? <><p role="alert">{work.error}</p><Button variant="outline" onClick={() => void work.reload(true)}>Reintentar</Button></> : <p role="status">Cargando consulta y antecedentes…</p>}</section></div></>
  const processing = ["queued", "processing"].includes(record.ai_state)
  const review = manual || record.ai_state !== "idle" || !!record.document.summary || !!record.final
  const blocked = work.busy || work.conflict || work.uncertain || preparing || addingDiagnosis || work.saveFailed
  const needsRecovery = !!record.capture_id && !captureHere && !recovered && !record.capture_sealed && record.ai_state === "idle"
  const field = (key: keyof ConsultationDocument, value: unknown) => update({ ...document, [key]: value })
  const generate = async (segmentCount: number) => {
    setPreparing(true)
    try { if (await work.command({ kind: "generate", segmentCount })) { setManual(false); setEditingContext(false) } } finally { setPreparing(false) }
  }
  const reviewing = review && (!processing || manual)
  const savingChanges = !work.saveFailed && !work.conflict && !work.uncertain && work.activeOperation === "save"
  const pendingChanges = work.dirty && !savingChanges && !work.saveFailed && !work.conflict && !work.uncertain
  const finalizing = work.activeOperation === "finalize"
  const contextChanged = record.generation > 0 && !sameSources(record.selected_sources, record.sources)
  const contextEditing = !record.final && (editingContext || contextChanged)
  const contextReadOnly = !!record.final || processing || (record.generation > 0 && !contextEditing)
  const latestSelection = record.selected_sources.map(ref => {
    const latest = record.available_sources.find(source => source.id === ref.id)
    return latest ? { id: latest.id, revision: latest.revision } : ref
  })
  const sourcesOutdated = !sameSources(latestSelection, record.selected_sources)
  const usableAudio = () => !manual && record.capture_expires_at && Date.parse(record.capture_expires_at) > Date.now() ? record.segments.length : 0
  const contextPanel = <ConsultationSources sources={contextReadOnly && (record.final || record.generation > 0) ? record.final?.sources ?? record.sources : record.available_sources} selected={record.final?.sources ?? (contextReadOnly && record.generation > 0 ? record.sources : record.selected_sources)} disabled={blocked || processing} readOnly={contextReadOnly} used={record.generation > 0}
    onSelect={selected => work.command({ kind: "context", selected })}
    onEdit={!record.final && !processing && record.generation > 0 ? () => setEditingContext(true) : undefined}
    editing={contextEditing && !processing} changed={contextChanged}
    outdated={!record.final && !processing && sourcesOutdated}
    onRefresh={async () => { if (await work.command({ kind: "context", selected: latestSelection })) setEditingContext(record.generation > 0) }}
    onCancel={async () => { if (!contextChanged || await work.command({ kind: "cancel_context" })) setEditingContext(false) }}
    onGenerate={() => { if (window.confirm("¿Volver a preparar la consulta con estos antecedentes? El nuevo resultado reemplazará el borrador actual.")) void generate(usableAudio()) }} />
  return <>{patientModal}<div ref={workspace} style={{ paddingBottom: "calc(var(--voice-footer-height, 0px) + 1rem)" }} className="voice-flow voice-workspace-grid mx-auto w-full max-w-[1800px] px-3 py-3 sm:px-6">
    <header className="voice-header min-w-0">
      <div className="min-w-0">
        <Link href="/consultations" className="voice-header-back inline-flex min-h-11 items-center gap-2 text-sm text-muted-foreground"><ArrowLeft aria-hidden="true" className="size-4" />Consultas</Link>
        <ConsultationProgress phase={record.final ? "saved" : finalizing ? "finalizing" : preparing ? "preparing" : reviewing ? manual ? "manual" : "review" : processing ? "preparing" : audioProgress} />
      </div>
    </header>
    <aside aria-label="Ficha y antecedentes" className="voice-patient-rail"><ConsultationPatientCard patient={patient} onOpen={openPatient} /><div className="voice-sources">{contextPanel}</div></aside>
    <div className="voice-main">
    {work.error && <div role="alert" className="rounded-xl border status-warning p-4"><p>{work.error}</p>{(work.uncertain || work.saveFailed) && <Button className="mt-3" variant="outline" disabled={work.busy} onClick={() => void work.retry()}>{work.uncertain ? "Comprobar operación" : "Reintentar guardado"}</Button>}{work.conflict && <Button className="mt-3" variant="outline" onClick={() => { if (window.confirm("¿Cargar la versión guardada? Copiá antes los cambios que quieras conservar.")) void work.reload(true) }}>Cargar versión guardada</Button>}</div>}
    {record.final ? <>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border status-success p-4"><p className="flex items-center gap-2 font-medium text-green-900"><Check className="size-5" />Consulta guardada en el historial</p><a href={`/api/consultations/${id}/final-report`} download className="inline-flex items-center gap-2 text-sm underline"><Download className="size-4" />Descargar PDF</a></div>
      <SavedDocument snapshot={record.final} />
      <div className="flex flex-wrap gap-3"><Link href="/consultations/new" className="inline-flex min-h-11 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground"><Plus className="mr-2 size-4" />Siguiente paciente</Link><Button variant="outline" disabled={blocked} onClick={() => void work.command({ kind: "amend" })}>Corregir consulta</Button></div>
    </> : <>
      {needsRecovery && !manual ? <section className="space-y-3 rounded-2xl border tone-brand tone-surface p-5"><h2 className="text-xl font-semibold">Retomar grabación</h2><p>Vamos a recuperar el audio guardado. El audio que no llegó a subirse antes de cerrar no se puede recuperar.</p><Button disabled={blocked} onClick={async () => { if (await work.command({ kind: "recover" })) setRecovered(true) }}>Recuperar audio guardado</Button><Button variant="ghost" onClick={() => setManual(true)}>Continuar por escrito</Button></section> : !manual && !reviewing && !processing && record.ai_state !== "completed" && <div className="sticky top-0 z-20 -mx-1 bg-background/95 px-1 pb-2 pt-1 backdrop-blur"><RecoverableRecorder id={id} record={record} disabled={blocked} begin={async captureId => { const ok = await work.command({ kind: "capture", captureId, consent: true }); if (ok) setCaptureHere(true); return ok }} finished={generate} onActive={setAudioActive} onProgress={setAudioProgress} /></div>}
      {!review && !audioActive && !needsRecovery && <Button variant="ghost" disabled={blocked} onClick={() => setManual(true)}><FileText className="mr-2 size-4" />Escribir consulta</Button>}
      {audioActive && <Button variant="ghost" onClick={() => { if (window.confirm("¿Continuar por escrito? Se conservará el audio ya guardado. El audio pendiente de subir se descartará.")) setManual(true) }}>Continuar por escrito</Button>}
      {processing && <div className="rounded-2xl border tone-analysis tone-surface p-5" role="status"><p className="flex items-center gap-2 font-medium"><Sparkles className="size-5" />Preparando tu consulta…</p><p className="mt-2 text-sm">Transcripción, antecedentes y análisis en curso. Podés salir y retomar desde consultas pendientes.</p><Button className="mt-3" variant="ghost" onClick={async () => { if (await work.command({ kind: "save", document })) setManual(true) }}>Completar manualmente</Button></div>}
      {record.ai_state === "failed" && <div className="rounded-xl border status-warning p-4"><p className="font-medium">El análisis no está disponible</p><p className="mt-1 text-sm">Podés completar el documento y guardar la consulta, o reintentar con el material disponible.</p><div className="mt-3 flex flex-wrap gap-2"><Button tone="analysis" variant="outline" disabled={blocked || audioActive} onClick={() => setManual(true)}>Completar por escrito</Button><Button tone="analysis" variant="outline" disabled={blocked || audioActive} onClick={async () => { if (!record.segments.length || manual || (record.capture_expires_at && Date.parse(record.capture_expires_at) <= Date.now())) await generate(0); else if (await work.command({ kind: "retry" })) await generate(record.segments.length) }}>Reintentar análisis</Button></div></div>}
      {reviewing && <section className="space-y-3" aria-label="Revisión de la consulta">
        <div className="px-1"><h2 className="text-lg font-semibold">Revisar consulta</h2><p className="text-sm text-muted-foreground">Revisá el documento antes de guardarlo.</p></div>
        <fieldset disabled={work.conflict || work.uncertain || finalizing} className="min-w-0 space-y-4">
          <section className="voice-section voice-section-colored tone-brand"><h3 className="voice-section-title"><FileText className="size-5" />Relato clínico</h3>
          <TextField label="Motivo de consulta" value={document.reason} onChange={v => field("reason", v)} compact />
          <TextField label="Resumen clínico" value={document.summary} onChange={v => field("summary", v)} />
          <TextField label="Hallazgos" value={document.findings} onChange={v => field("findings", v)} />
          </section>
          <DiagnosisReview key={`${id}:${record.generation}`} diagnoses={document.diagnoses} onChange={diagnoses => field("diagnoses", diagnoses)} adding={addingDiagnosis} onAddingChange={setAddingDiagnosis} />
          <section className="voice-section voice-section-colored tone-account"><h3 className="voice-section-title"><ClipboardList className="size-5" />Indicaciones y seguimiento</h3>
          <TextField label="Recomendaciones sugeridas" value={document.recommendations} onChange={v => field("recommendations", v)} />
          <TextField label="Tratamiento indicado por el médico" value={document.doctorTreatment} onChange={v => field("doctorTreatment", v)} />
          {document.medicationOptions.length > 0 && <div className="space-y-3"><h3 className="font-semibold">Opciones farmacológicas sin posología</h3>{document.medicationOptions.map((option, index) => <div key={index} className="space-y-2 rounded-lg border p-3"><TextField label={`Opción ${index + 1}`} compact value={option.name} onChange={v => field("medicationOptions", document.medicationOptions.map((o, i) => i === index ? { ...o, name: v } : o))} /><TextField label={`Fundamento de opción ${index + 1}`} maxLength={2000} value={option.rationale} onChange={v => field("medicationOptions", document.medicationOptions.map((o, i) => i === index ? { ...o, rationale: v } : o))} />{option.references.map(r => <a className="block break-words text-sm text-primary underline" key={r.url} href={r.url} target="_blank" rel="noreferrer">{r.title}</a>)}<Button variant="ghost" onClick={() => field("medicationOptions", document.medicationOptions.filter((_, i) => i !== index))}>Quitar opción</Button></div>)}</div>}
          <TextField label="Pautas de alarma" value={document.alarms} onChange={v => field("alarms", v)} />
          <TextField label="Seguimiento" value={document.followUp} onChange={v => field("followUp", v)} />
          </section>
          <div className={`voice-section ${document.triage.level ? TRIAGE[document.triage.level].className : "bg-slate-50"}`}><h3 className="voice-section-title"><TriangleAlert className="size-5" />Prioridad orientativa</h3><p className="text-sm">Escala de cinco niveles inspirada en Manchester.</p>
            <label className="block text-sm">Prioridad<select aria-label="Prioridad" className="mt-1 block w-full rounded-md border bg-white p-2 text-foreground" value={document.triage.level ?? ""} onChange={e => field("triage", { ...document.triage, level: e.target.value ? Number(e.target.value) as Priority : null })}><option value="">Información insuficiente</option>{Object.entries(TRIAGE).map(([level, t]) => <option key={level} value={level}>{level} · {t.color} · {t.label}</option>)}</select></label>
            <TextField label="Fundamento de la prioridad" maxLength={2000} value={document.triage.rationale} onChange={v => field("triage", { ...document.triage, rationale: v })} />
            <TextField label="Datos faltantes para evaluar la prioridad" value={document.triage.missing.join("\n")} onChange={v => field("triage", { ...document.triage, missing: v ? v.split("\n") : [] })} />
            <details className="text-sm"><summary className="cursor-pointer">Ver escala y tiempos de referencia</summary><ul className="mt-2 space-y-1">{Object.entries(TRIAGE).map(([n, t]) => <li key={n}>{n} · {t.color} · {t.label}: {t.reference}</li>)}</ul><p className="mt-2">Son referencias de la escala, no tiempos de espera indicados para este paciente. Esta aproximación del MVP no implementa el protocolo Manchester validado.</p></details>
          </div>
          {!!document.limitations.length && <div className="rounded-lg bg-muted/40 p-4"><h3 className="font-medium">Información a tener en cuenta</h3><ul className="mt-2 list-inside list-disc space-y-1 text-sm">{document.limitations.map((s, i) => <li key={i}>{s}</li>)}</ul></div>}
        </fieldset>
        {!processing && !contextEditing && <Button tone="analysis" variant="outline" disabled={blocked || audioActive || (!document.summary.trim() && !record.segments.length)} onClick={() => { if (!record.ai_output || window.confirm("¿Volver a preparar la consulta? El nuevo resultado reemplazará el borrador actual.")) void generate(usableAudio()) }}><Sparkles className="mr-2 size-4" />{record.ai_output ? "Volver a preparar con IA" : "Preparar con IA"}</Button>}
      </section>}

    </>}
    {record.revisions.length > 0 && <Link href={`/consultations/${id}/care-deliveries`} className="inline-flex min-h-11 items-center rounded-md border px-4 text-sm font-medium">Entregar al cuidado · publicaciones</Link>}
    <ConsultationScheduling id={id} patientId={patient.id} confirmed={!!record.final} />
    {record.revisions.some(s => s.revision !== record.final?.revision) && <details className="rounded-xl border p-4"><summary className="cursor-pointer font-medium">Versiones confirmadas anteriores</summary>{record.revisions.filter(s => s.revision !== record.final?.revision).map(s => <details key={s.revision} className="mt-3"><summary className="cursor-pointer">Versión {s.revision} · {careDateTime(s.confirmedAt)}</summary><SavedDocument snapshot={s} /></details>)}</details>}
    </div>
      {reviewing && !record.final && <footer ref={footer} className="voice-finalize-bar fixed inset-x-0 bottom-0 z-30 border-t bg-white px-3 py-2 pb-[max(.5rem,env(safe-area-inset-bottom))] shadow-lg sm:px-6"><div className="mx-auto flex max-w-[1752px] flex-wrap items-center justify-between gap-x-4 gap-y-2"><div><p role="status" className="text-sm font-medium">{addingDiagnosis ? "Agregá o cancelá el diagnóstico pendiente" : finalizing ? "Finalizando consulta…" : work.saveFailed || work.conflict || work.uncertain ? "Cambios sin guardar" : savingChanges ? "Guardando cambios" : pendingChanges ? "Cambios pendientes" : "Borrador guardado"}</p><p className="text-xs text-muted-foreground">Al finalizar confirmás que revisaste el documento completo.</p></div><Button tone="success" className="w-full sm:w-auto" disabled={blocked || work.dirty || audioActive || contextChanged || (processing && !manual) || !document.summary.trim()} onClick={() => { if (!work.dirty && !work.busy && !work.saveFailed) void work.command({ kind: "finalize", reviewed: true }) }}>{savingChanges || finalizing ? <LoaderCircle className="mr-2 size-4 motion-safe:animate-spin" /> : pendingChanges ? <FileText className="mr-2 size-4" /> : <Check className="mr-2 size-4" />}{finalizing ? "Finalizando consulta…" : savingChanges ? "Guardando cambios" : pendingChanges ? "Cambios pendientes" : work.saveFailed ? "Cambios sin guardar" : "Finalizar consulta"}</Button></div></footer>}
  </div></>
}
function TextField({ label, value, onChange, compact = false, maxLength = 12000 }: { label: string; value: string; onChange: (value: string) => void; compact?: boolean; maxLength?: number }) {
  return <label className="block space-y-1.5"><span className="text-sm font-medium">{label}</span><Textarea autoResize aria-label={label} value={value} maxLength={compact ? 2000 : maxLength} rows={compact ? 1 : 2} className="bg-white text-foreground" onChange={e => onChange(e.target.value)} /></label>
}
export function SavedDocument({ snapshot }: { snapshot: Snapshot }) {
  return <article className="space-y-4"><p className="text-sm text-muted-foreground">Versión {snapshot.revision} · Confirmada por {snapshot.doctor.name} · {careDateTime(snapshot.confirmedAt)}</p>{snapshot.aiState !== "completed" && <p className="text-sm">Análisis IA no completado; documento revisado manualmente.</p>}{documentSections(snapshot.document).filter(([, text]) => text.trim()).map(([label, text]) => <section key={label} className={`voice-section ${label === "Diagnósticos" ? "voice-section-colored tone-analysis" : ["Motivo de consulta", "Resumen clínico", "Hallazgos"].includes(label) ? "voice-section-colored tone-brand" : label === "Prioridad orientativa" ? snapshot.document.triage.level ? TRIAGE[snapshot.document.triage.level].className : "bg-slate-50" : "voice-section-colored tone-account"}`}><h3 className="voice-section-title">{label}</h3><p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed">{text}</p></section>)}</article>
}
