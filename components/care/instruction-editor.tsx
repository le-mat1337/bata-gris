"use client"
import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { useLocale, useTranslations } from "next-intl"
import {
  attachmentTypes,
  commandProblem,
  daysBetween,
  emptyContent,
  endFromDays,
  frequencyKeys,
  frequencyLabel,
  instructionCommandSchema,
  instructionDetailSchema,
  instructionReceiptSchema,
  MAX_ATTACHMENT_BYTES,
  MOMENT_KEYS,
  regimen,
  validDate,
  type CareInstruction,
  type InstructionCommand,
  type InstructionContent,
  type InstructionDetail,
  type InstructionProblem,
} from "@/lib/care/instructions"
import type { CarePatientSummary } from "@/lib/care/contracts"
import { formatDateTime } from "@/lib/i18n/format"
import { instructionTitle } from "./instruction-summary"
import { preparePhoto, PhotoPrepareError } from "@/lib/care/image-prepare"
import type { AssistReference } from "@/lib/care/assistance"
import { CareFieldGuide, type GuidedField } from "./field-guide"
import { CareReader, CareMessageAudio } from "./care-reader"
import { esNuevoMedico } from "@/lib/care/professional-match"
import { Check } from "lucide-react"
import { DateParts } from "./sections/ui"
import { lugarDe } from "@/lib/care/personal"

export type EditorTarget = {
  kind: InstructionContent["kind"]
  record?: CareInstruction
  action: InstructionCommand["action"]
  id?: string
  initial?: InstructionContent
  evidence?: AssistReference[]
  backup?: File
}
type Pending = { command: InstructionCommand; file: File | null; evidence: AssistReference[] }
export type EditorSaved = { id: string; action: InstructionCommand["action"]; checklist: boolean; note: string | null; addDoctor: string | null }
type Props = {
  target: EditorTarget
  patient: CarePatientSummary
  enabled: boolean
  professionals?: string[]
  // CU-10: médicos de «Turnos y médicos» del círculo; si el declarado no está, se ofrece sumarlo.
  circleDoctors?: string[] | null
  // Nota del otro rol (🩷 familiar / 🤍 cuidadora), visible pero escrita desde la otra cuenta.
  otherNote?: string | null
  onSaved: (saved: EditorSaved) => void
  onCancel: () => void
  onDenied: () => void
}
export function InstructionEditor({
  target,
  patient,
  enabled,
  professionals = [],
  circleDoctors = null,
  otherNote = null,
  onSaved,
  onCancel,
  onDenied,
}: Props) {
  const t = useTranslations("careInstructions")
  const tw = useTranslations("careWellbeing")
  const locale = useLocale()
  const [checklist, setChecklist] = useState(false)
  const [addDoctor, setAddDoctor] = useState(true)
  const [content, setContent] = useState<InstructionContent>(
    () => target.initial ?? target.record?.current.content ?? emptyContent(target.kind),
  )
  const [version, setVersion] = useState(target.record?.current.version ?? 0)
  const [attachment, setAttachment] = useState(target.record?.current.attachment ?? null)
  const [file, setFile] = useState<File | null>(target.backup ?? null),
    [reason, setReason] = useState("")
  const [review, setReview] = useState(false)
  const [phase, setPhase] = useState<"editing" | "saving" | "uncertain">("editing")
  const [error, setError] = useState(""),
    [conflict, setConflict] = useState<InstructionDetail | null>(null)
  const [absent, setAbsent] = useState(false)
  const [invalid, setInvalid] = useState<string | null>(null)
  const [preparing, setPreparing] = useState(false)
  const attachRun = useRef(0)
  const root = useRef<HTMLDivElement>(null)
  const pending = useRef<Pending | null>(null),
    running = useRef(false),
    alive = useRef(true),
    allowed = useRef(enabled)
  useLayoutEffect(() => {
    allowed.current = enabled
  }, [enabled])
  const heading = useRef<HTMLHeadingElement>(null),
    first = useRef<HTMLInputElement>(null),
    firstText = useRef<HTMLTextAreaElement>(null)
  const [id] = useState(() => target.id ?? target.record?.id ?? crypto.randomUUID())
  const [evidence, setEvidence] = useState<AssistReference[]>(target.evidence ?? [])
  const base = `/api/care/circles/${patient.circleId}/instructions`
  const editingContent = target.action === "create" || target.action === "correct"
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  useEffect(() => {
    if (review || conflict || phase === "uncertain") heading.current?.focus()
    else if (phase === "editing") (first.current ?? firstText.current)?.focus()
  }, [review, conflict, phase])
  // Camera photos usually exceed 3 MB: scale, orient and re-encode them on the device (drops EXIF/GPS).
  async function chooseAttachment(input: HTMLInputElement, selected: File | null) {
    const run = ++attachRun.current
    setFile(null)
    setError("")
    if (!selected) return
    const reject = (message: string) => {
      setError(message)
      input.value = ""
    }
    if (!attachmentTypes.includes(selected.type as (typeof attachmentTypes)[number])) return reject(t("errors.attachmentType"))
    if (selected.type === "application/pdf") {
      if (selected.size > MAX_ATTACHMENT_BYTES) return reject(t("errors.attachmentType"))
      setFile(selected)
      return
    }
    setPreparing(true)
    try {
      const prepared = await preparePhoto(selected)
      if (alive.current && run === attachRun.current) setFile(prepared)
    } catch (e) {
      if (alive.current && run === attachRun.current) reject(e instanceof PhotoPrepareError ? t(`photo.${e.code}`) : t("photo.prepareFailed"))
    } finally {
      if (alive.current && run === attachRun.current) setPreparing(false)
    }
  }
  function field(key: keyof InstructionContent, value: string) {
    setInvalid(null)
    setContent((c) => ({ ...c, [key]: value === "" ? null : value }))
  }
  function med(key: string, value: unknown) {
    setInvalid(null)
    setContent((c) => ({
      ...c,
      medication: c.medication
        ? {
            ...c.medication,
            [key]: value === "" && key !== "name" ? null : value,
          }
        : null,
    }))
  }
  function dates(key: "startDate" | "endDate" | "durationDays", value: string) {
    setInvalid(null)
    setContent((c) => {
      const m = { ...c.medication! }
      if (key === "durationDays") {
        m.durationDays = value ? Number(value) : null
        m.durationBasis = value ? "days" : null
        if (!value) m.endDate = null
      } else {
        m[key] = value || null
        if (key === "endDate") {
          m.durationBasis = value ? "end" : null
          if (!value) m.durationDays = null
        }
      }
      if (m.startDate && validDate(m.startDate)) {
        if (
          m.durationBasis === "days" &&
          m.durationDays &&
          Number.isInteger(m.durationDays) &&
          m.durationDays > 0 &&
          m.durationDays <= 36500
        )
          m.endDate = endFromDays(m.startDate, m.durationDays)
        else if (m.durationBasis === "end" && m.endDate && validDate(m.endDate))
          m.durationDays = daysBetween(m.startDate, m.endDate)
      } else if (m.durationBasis === "end") m.durationDays = null
      // Removing an input also removes its calculated counterpart, never fabricates today.
      if (!m.startDate && m.durationBasis === "days") m.endDate = null
      return { ...c, medication: m }
    })
  }
  function makeCommand(): InstructionCommand {
    return {
      operationId: crypto.randomUUID(),
      instructionId: id,
      expectedVersion: version,
      action: target.action,
      reviewed: true,
      content: editingContent ? content : null,
      attachmentId: editingContent ? (file ? crypto.randomUUID() : (attachment?.id ?? null)) : null,
      reason: editingContent ? null : reason,
    }
  }
  function startReview() {
    const c = makeCommand(),
      parsed = instructionCommandSchema.safeParse(c)
    // The specific rule comes first: the schema alone only knows "out of limits" (HAL-04/05).
    const problem: InstructionProblem | "limits" | null = commandProblem(c) ?? (!parsed.success ? "limits" : null)
    if (problem) {
      const fieldId = problem === "limits" ? null : (PROBLEM_FIELDS[problem] ?? null)
      setError(t(`problems.${problem}`))
      setInvalid(fieldId)
      requestAnimationFrame(() => {
        const el = fieldId ? root.current?.querySelector<HTMLElement>(`#${fieldId}`) : null
        if (el) el.focus()
        else root.current?.querySelector<HTMLElement>("[role=alert]")?.scrollIntoView({ block: "nearest" })
      })
      return
    }
    setInvalid(null)
    setError("")
    setReview(true)
  }
  async function request(url: string, init?: RequestInit) {
    // Errores internos: nunca se muestran (send/reconcile muestran su propio aviso).
    if (!allowed.current) throw Error("access-pending")
    const res = await fetch(url, {
      ...init,
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    })
    if (!alive.current) throw Error("context-closed")
    if (res.status === 401 || res.status === 404) {
      onDenied()
      throw Error("access-unavailable")
    }
    return res
  }
  async function latest() {
    const res = await request(`${base}/${id}`)
    if (!res.ok) throw Error("saved-version-unverified")
    return instructionDetailSchema.parse(await res.json())
  }
  async function send(value: Pending) {
    if (running.current || !allowed.current) return
    running.current = true
    setPhase("saving")
    setError("")
    setAbsent(false)
    try {
      if (value.file) {
        const form = new FormData()
        form.set("file", value.file)
        form.set("instructionId", id)
        const res = await request(`${base}/attachments/${value.command.attachmentId}`, {
          method: "POST",
          body: form,
        })
        if (!res.ok) {
          if (res.status < 500) {
            const data = await res.json()
            setError(data.error)
            setPhase("editing")
            pending.current = null
            return
          }
          throw Error()
        }
      }
      const res = await request(value.evidence.length ? `/api/care/circles/${patient.circleId}/assistance` : base, {
        method: value.evidence.length ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(value.evidence.length ? { target: "instruction", command: value.command, evidence: value.evidence } : value.command),
      })
      if (res.ok) {
        instructionReceiptSchema.parse(await res.json())
        if (alive.current) onSaved(saved())
        return
      }
      if (res.status === 409) {
        const data = await res.json()
        if (["version_conflict", "state_conflict", "archived"].includes(data.code)) {
          setConflict(await latest())
          setError(data.error)
        } else setError(data.error)
        pending.current = null
        setPhase("editing")
        return
      }
      if (res.status < 500) {
        const data = await res.json()
        setError(data.error)
        pending.current = null
        setPhase("editing")
        return
      }
      throw Error()
    } catch {
      if (alive.current) {
        setPhase("uncertain")
        setError(t("editor.uncertain"))
      }
    } finally {
      running.current = false
    }
  }
  async function reconcile() {
    if (!pending.current || running.current || !allowed.current) return
    running.current = true
    setError("")
    try {
      const res = await request(`${base}/operations/${pending.current.command.operationId}`)
      if (!res.ok) throw Error()
      const data = await res.json()
      if (data.pending === true) {
        setAbsent(true)
        setError(t("editor.notSavedYet"))
      } else {
        instructionReceiptSchema.parse(data)
        onSaved(saved())
      }
    } catch {
      if (alive.current)
        setError(t("editor.reconcileFailed"))
    } finally {
      running.current = false
    }
  }
  function saved(): EditorSaved {
    const nuevo = circleDoctors !== null && editingContent && esNuevoMedico(content.professional ?? "", circleDoctors)
    return { id, action: target.action, checklist: target.action === "create" && target.kind === "general" && checklist, note: content.note, addDoctor: nuevo && addDoctor ? (content.professional ?? "").trim() : null }
  }
  function confirm() {
    if (!review || !enabled || running.current || pending.current) return
    pending.current = { command: makeCommand(), file, evidence }
    void send(pending.current)
  }
  const m = content.medication,
    locked = !enabled || phase !== "editing" || Boolean(conflict)
  const fields: GuidedField[] = editingContent ? [
    {id:"receivedText",label:t("summary.receivedText"),value:content.receivedText || "",set:v=>field("receivedText",v),max:8000,required:!m},
    ...(m ? [
      {id:"name",label:t("editor.medName"),value:m.name,set:(v:string)=>med("name",v),max:200,required:true},
      {id:"dose",label:t("editor.guide.dose"),value:m.dose || "",set:(v:string)=>med("dose",v),max:200},
      {id:"unit",label:t("editor.unit"),value:m.unit || "",set:(v:string)=>med("unit",v),max:100},
      {id:"frequency",label:t("editor.guide.frequency"),value:m.frequency || "",set:(v:string)=>setContent(c=>({...c,medication:{...c.medication!,frequency:(v || null) as typeof m.frequency,customFrequency:v === "custom" ? c.medication!.customFrequency : null}})),options:[{value:"",label:t("summary.notInformedF")},...frequencyKeys.map((value)=>({value,label:frequencyLabel(value,t)}))],help:t("editor.guide.frequencyHelp")},
      ...(m.frequency === "custom" ? [{id:"customFrequency",label:t("editor.guide.customFrequency"),value:m.customFrequency || "",set:(v:string)=>med("customFrequency",v),max:500}] : []),
      {id:"moment",label:t("summary.moment"),value:m.moment || "",set:(v:string)=>med("moment",v),max:500,help:t("editor.guide.momentHelp")},
      {id:"startDate",label:t("editor.guide.start"),value:m.startDate || "",set:(v:string)=>dates("startDate",v),type:"date" as const,help:t("editor.guide.startHelp")},
      {id:"durationDays",label:t("editor.guide.days"),value:String(m.durationDays ?? ""),set:(v:string)=>dates("durationDays",v),type:"number" as const},
      {id:"endDate",label:t("editor.guide.end"),value:m.endDate || "",set:(v:string)=>dates("endDate",v),type:"date" as const},
      {id:"note",label:t("summary.sharedNote"),value:content.note || "",set:(v:string)=>field("note",v),max:2000},
    ] : []),
    {id:"source",label:t("summary.sourceDeclared"),value:content.source || "",set:v=>field("source",v),max:500},
    {id:"professional",label:t("summary.professionalDeclared"),value:content.professional || "",set:v=>field("professional",v),max:200},
    {id:"indicationDate",label:t("summary.indicationDate"),value:content.indicationDate || "",set:v=>field("indicationDate",v),type:"date"},
  ] : [{id:"reason",label:t("editor.guide.reason"),value:reason,set:setReason,max:1000,required:true}]
  // Notas del prototipo: 🩷 la del familiar (paciente) y 🤍 la de quien cuida. Cada cuenta escribe la propia.
  const own = patient.role === "patient"
  const ownNotePlaceholder = own ? t("editor.notePlaceholderPatient") : t("editor.notePlaceholderCarer")
  const longDate = (v: string) => formatDateTime(locale, new Date(v + "T12:00:00"), { day: "numeric", month: "long" })
  const fieldClass = "cuidado-field"
  const err = (fid: string) => ({ "aria-invalid": invalid === fid || undefined, "aria-describedby": invalid === fid ? `${id}-error` : undefined })
  return (
    <div
      ref={root}
      className="cuidado-card space-y-5 p-5"
      id={m ? "form-medicamento" : "form-indicacion"}
      role="region"
      aria-label={
        target.action === "create"
          ? t("editor.regionNew", { kind: target.kind, name: patient.name })
          : `${t(`actions.${target.action}`)} · ${patient.name}`
      }
    >
      <h2 tabIndex={-1} ref={heading} className="text-[1.125rem] font-medium focus:outline-none">
        {phase === "uncertain"
          ? t("editor.headings.uncertain")
          : conflict
            ? t("editor.headings.conflict")
            : review
              ? t("editor.headings.review")
              : target.action === "create"
                ? t("editor.headings.step1")
                : target.action === "correct"
                  ? t("editor.headings.correct", { title: instructionTitle(content, t) })
                  : t("editor.headings.change", { action: target.action, title: instructionTitle(content, t) })}
      </h2>
      <CareMessageAudio text={error} />
      {error && (
        <p role="alert" id={`${id}-error`} className="rounded-2xl bg-care-danger-soft p-3 text-[0.9375rem]">
          {error}
        </p>
      )}
      {conflict && (
        <div className="space-y-3">
          <p>
            {t("editor.conflictText", { version: conflict.current.version, name: conflict.current.reviewer.name, regimen: regimen(conflict.current.content, t) })}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="cuidado-btn-outline"
              onClick={() => {
                if (conflict.current.state === "archived" || !editingContent) {
                  onCancel()
                  return
                }
                setContent(conflict.current.content)
                setAttachment(conflict.current.attachment)
                setFile(null)
                setVersion(conflict.current.version)
                setConflict(null)
                setReview(false)
                setError("")
              }}
            >
              {t("editor.useSaved")}
            </button>
            {editingContent && conflict.current.state !== "archived" && (
              <button
                type="button"
                className="cuidado-btn"
                onClick={() => {
                  setVersion(conflict.current.version)
                  setConflict(null)
                  setReview(false)
                  setError(t("editor.keptMine"))
                }}
              >
                {t("editor.keepMine")}
              </button>
            )}
          </div>
        </div>
      )}
      {phase === "uncertain" && (
        <div className="flex flex-wrap gap-2">
          <button type="button" className="cuidado-btn" disabled={!enabled} onClick={() => void reconcile()}>
            {t("editor.checkResult")}
          </button>
          {absent && (
            <button type="button" className="cuidado-btn-outline" disabled={!enabled} onClick={() => pending.current && void send(pending.current)}>
              {t("editor.retry")}
            </button>
          )}
        </div>
      )}
      {!conflict && phase !== "uncertain" && review && (
        <div className="space-y-3 rounded-2xl bg-care-purple-soft p-4">
          <p className="font-medium">
            {target.kind === "medication" || !editingContent ? instructionTitle(content, t) : (content.receivedText ?? "")}
          </p>
          <p>{editingContent ? regimen(content, t) : `${t(`actions.${target.action}`)}: ${reason}`}</p>
          <p className="text-[0.9375rem] text-care-muted">
            {t("editor.reviewFor", { hasProfessional: content.professional ? "yes" : "no", professional: content.professional ?? "", name: patient.name })}
          </p>
          {circleDoctors !== null && editingContent && esNuevoMedico(content.professional ?? "", circleDoctors) && (
            <label className="flex items-start gap-3 rounded-xl bg-care-surface p-3 text-[0.9375rem]">
              <input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-care-purple" checked={addDoctor} disabled={locked} onChange={(e) => setAddDoctor(e.target.checked)} />
              <span>
                {t.rich("editor.addDoctor", {
                  professional: (content.professional ?? "").trim(),
                  name: (chunks) => <span className="font-medium [overflow-wrap:anywhere]">{chunks}</span>,
                })}
              </span>
            </label>
          )}
        </div>
      )}
      {!conflict && phase !== "uncertain" && (
        <fieldset disabled={locked || review} className={`min-w-0 space-y-5 ${review ? "hidden" : ""}`}>
          {editingContent && m && (
            <>
              <div>
                <label className="cuidado-label" htmlFor="med-nombre">
                  {t("editor.medName")}
                </label>
                <input ref={first} className={fieldClass} id="med-nombre" {...err("med-nombre")} placeholder={t("editor.medNamePlaceholder")} maxLength={200} value={m.name} onChange={(e) => med("name", e.target.value)} />
              </div>
              <div>
                <label className="cuidado-label" htmlFor="med-dosis">
                  {t("editor.dose")}
                </label>
                <input className={fieldClass} id="med-dosis" aria-describedby="med-dosis-ayuda" placeholder={t("editor.dosePlaceholder")} maxLength={200} value={m.dose ?? ""} onChange={(e) => med("dose", e.target.value)} />
                <p id="med-dosis-ayuda" className="cuidado-hint mt-1.5">
                  {t("editor.doseHelp")}
                </p>
              </div>
              <div role="group" aria-labelledby="med-frec-label" aria-describedby="med-frec-ayuda" id="med-frec-opts">
                <p className="cuidado-label" id="med-frec-label">
                  {t("summary.frequency")}
                </p>
                <p id="med-frec-ayuda" className="cuidado-hint mb-2">
                  {t("editor.frequencyHelp")}
                </p>
                <div className="flex flex-wrap gap-2">
                  {frequencyChips.map((key) => {
                    const on = m.frequency === key
                    return (
                      <button
                        type="button"
                        key={key}
                        className={`med-frec-btn cuidado-chip border ${on ? "border-care-purple bg-care-purple-soft text-care-purple-ink" : "border-care-line-strong bg-care-surface"}`}
                        aria-pressed={on}
                        onClick={() =>
                          setContent((c) => ({
                            ...c,
                            medication: {
                              ...c.medication!,
                              frequency: on ? null : key,
                              customFrequency: key === "custom" && !on ? c.medication!.customFrequency : null,
                            },
                          }))
                        }
                      >
                        {on && <Check className="h-4 w-4" aria-hidden="true" />}
                        {t(`editor.chips.${key}`)}
                      </button>
                    )
                  })}
                </div>
                {m.frequency === "custom" && (
                  <div className="mt-3">
                    <label className="cuidado-label" htmlFor="med-frec-custom">
                      {t("editor.customFrequency")}
                    </label>
                    <input className={fieldClass} id="med-frec-custom" {...err("med-frec-custom")} placeholder={t("editor.customFrequencyPlaceholder")} maxLength={500} value={m.customFrequency ?? ""} onChange={(e) => med("customFrequency", e.target.value)} />
                  </div>
                )}
              </div>
              <div>
                <label className="cuidado-label" htmlFor="med-momento">
                  {t("editor.moment")}
                </label>
                <select className={fieldClass} id="med-momento" value={m.moment ?? ""} onChange={(e) => med("moment", e.target.value)}>
                  <option value="">{t("editor.noMoment")}</option>
                  {MOMENTS.map(([value, key]) => (
                    <option key={value} value={value}>
                      {t(`moments.${key}`)}
                    </option>
                  ))}
                  {m.moment && !MOMENTS.some(([v]) => v === m.moment) && <option value={m.moment}>{m.moment}</option>}
                </select>
              </div>
              <div className="space-y-3">
                <DateParts key={`desde-${version}`} id="med-desde" legend={t("editor.from")} value={m.startDate} onChange={(v) => dates("startDate", v)} invalid={invalid === "med-desde"} describedBy={invalid === "med-desde" ? `${id}-error` : undefined} />
                <div>
                  <label className="cuidado-label" htmlFor="med-ndias">
                    {t("editor.days")}
                  </label>
                  <input className={`${fieldClass} num`} style={{ maxWidth: "10rem" }} id="med-ndias" {...err("med-ndias")} type="number" min="1" max="36500" placeholder={t("editor.daysPlaceholder")} value={m.durationDays ?? ""} onChange={(e) => dates("durationDays", e.target.value)} />
                </div>
                <DateParts key={`hasta-${version}`} id="med-hasta" legend={t("editor.endDate")} value={m.endDate} onChange={(v) => dates("endDate", v)} invalid={invalid === "med-hasta"} describedBy={invalid === "med-hasta" ? `${id}-error` : undefined} />
                <p id="med-duracion-display" className="min-h-5 text-[0.9375rem] text-care-green-ink">
                  {m.startDate && m.endDate && m.durationDays && m.endDate >= m.startDate
                    ? t("editor.durationRange", { count: m.durationDays, days: String(m.durationDays), start: longDate(m.startDate), end: longDate(m.endDate) })
                    : ""}
                </p>
              </div>
              <ProfessionalPicker label={t("editor.doctorMedication")} value={content.professional} options={professionals} onChange={(v) => field("professional", v)} placeholder={t("editor.doctorUnknown")} other={t("editor.doctorOther")} inputPlaceholder={t("editor.doctorName")} id="med-medico" />
              {!own && (
                <div>
                  <label className="cuidado-label" htmlFor="med-nota-otro">
                    {t("editor.patientNote")}
                  </label>
                  <textarea className={fieldClass} id="med-nota-otro" rows={2} readOnly value={otherNote ?? ""} placeholder={t("editor.patientNotePlaceholder")} />
                </div>
              )}
              <div>
                <label className="cuidado-label" htmlFor="med-nota">
                  {own ? t("editor.ownNotePatient") : t("editor.ownNoteCarer")}
                </label>
                <textarea className={fieldClass} id="med-nota" rows={2} maxLength={2000} placeholder={ownNotePlaceholder} value={content.note ?? ""} onChange={(e) => field("note", e.target.value)} />
              </div>
              {own && (
                <div>
                  <label className="cuidado-label" htmlFor="med-nota-otro">
                    {t("editor.carerNote")}
                  </label>
                  <textarea className={fieldClass} id="med-nota-otro" rows={2} readOnly value={otherNote ?? ""} placeholder={t("editor.carerNotePlaceholder")} />
                </div>
              )}
            </>
          )}
          {editingContent && !m && (
            <>
              <div>
                <label className="cuidado-label" htmlFor="fi-texto">
                  {t("editor.generalText")}
                </label>
                <input ref={first} className={fieldClass} id="fi-texto" {...err("fi-texto")} placeholder={t("editor.generalTextPlaceholder")} maxLength={8000} value={content.receivedText ?? ""} onChange={(e) => field("receivedText", e.target.value)} />
              </div>
              <ProfessionalPicker label={t("editor.doctorGeneral")} value={content.professional} options={professionals} onChange={(v) => field("professional", v)} placeholder={t("editor.doctorUnknown")} other={t("editor.doctorOther")} inputPlaceholder={t("editor.doctorGeneral")} id="fi-medico" />
              <DateParts key={`fi-${version}`} id="fi-fecha" legend={t("editor.indicationDateOptional")} value={content.indicationDate} onChange={(v) => field("indicationDate", v)} invalid={invalid === "fi-fecha"} describedBy={invalid === "fi-fecha" ? `${id}-error` : undefined} />
              {target.action === "create" && (
                <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-care-line-strong p-4">
                  <input type="checkbox" id="fi-checklist" className="mt-1 h-5 w-5 accent-[#5446B5]" checked={checklist} onChange={(e) => setChecklist(e.target.checked)} />
                  <span>
                    <span className="block font-medium">{t("editor.checklist")}</span>
                    <span className="block text-[0.9375rem] text-care-muted">{t("editor.checklistHelp")}</span>
                  </span>
                </label>
              )}
            </>
          )}
          {editingContent && (
            <div>
              <label className="cuidado-label" htmlFor="fi-archivo">
                {t("editor.attachment")}
              </label>
              <input className={`${fieldClass} text-[0.9375rem]`} id="fi-archivo" type="file" accept={attachmentTypes.join(",")} onChange={(e) => void chooseAttachment(e.target, e.target.files?.[0] ?? null)} />
              {preparing && (
                <p role="status" className="mt-2 text-[0.9375rem] text-care-muted">
                  {t("photo.preparing")}
                </p>
              )}
              {(file || attachment) && (
                <p className="mt-2 flex items-center gap-2 text-[0.9375rem]">
                  {file?.name ?? attachment?.name}
                  <button
                    type="button"
                    className="cuidado-btn-ghost h-11 px-3"
                    onClick={() => {
                      setFile(null)
                      setAttachment(null)
                      const input = document.getElementById("fi-archivo") as HTMLInputElement | null
                      if (input) input.value = ""
                    }}
                  >
                    {t("editor.removeAttachment")}
                  </button>
                </p>
              )}
            </div>
          )}
          {editingContent && (
            <details className="proto-more">
              <summary className="flex min-h-11 cursor-pointer items-center font-medium">{t("editor.more")}</summary>
              <div className="mt-3 space-y-4">
                {m && (
                  <div>
                    <label className="cuidado-label" htmlFor={`${id}-unidad`}>
                      {t("editor.unit")}
                    </label>
                    <input className={fieldClass} id={`${id}-unidad`} placeholder={t("editor.unitPlaceholder")} maxLength={100} value={m.unit ?? ""} onChange={(e) => med("unit", e.target.value)} />
                  </div>
                )}
                {m && (
                  <div>
                    <label className="cuidado-label" htmlFor={`${id}-texto`}>
                      {t("editor.receivedText")}
                    </label>
                    <textarea className={fieldClass} id={`${id}-texto`} rows={2} maxLength={8000} value={content.receivedText ?? ""} onChange={(e) => field("receivedText", e.target.value)} />
                  </div>
                )}
                <div>
                  <label className="cuidado-label" htmlFor={`${id}-fuente`}>
                    {t("editor.source")}
                  </label>
                  <input className={fieldClass} id={`${id}-fuente`} placeholder={t("editor.sourcePlaceholder")} maxLength={500} value={content.source ?? ""} onChange={(e) => field("source", e.target.value)} />
                </div>
                {m && <DateParts key={`ind-${version}`} id={`${id}-fecha`} legend={t("summary.indicationDate")} value={content.indicationDate} onChange={(v) => field("indicationDate", v)} />}
                <CareReader label={t("editor.reader.label")} sections={[{ title: t("editor.reader.title"), lines: [t("editor.reader.for", { name: patient.name, place: lugarDe(patient, tw) }), t(`actions.${target.action}`), t("editor.reader.shares")] }]} enabled={enabled} />
                <CareFieldGuide form="instruction" draftId={id} fields={fields} revisionKey={JSON.stringify({ content, reason, version })} disabled={locked} onEvidence={(r) => setEvidence((v) => [...v.filter((x) => x.operationId !== r.operationId), r])} />
              </div>
            </details>
          )}
          {!editingContent && (
            <div className="space-y-3">
              <p className="text-care-muted">{regimen(content, t)}</p>
              <div>
                <label className="cuidado-label" htmlFor="care-change-reason">
                  {target.action === "archive" ? t("editor.archiveReason") : t("editor.changeReason")}
                </label>
                <textarea
                  ref={firstText}
                  className={fieldClass}
                  id="care-change-reason"
                  rows={2}
                  maxLength={1000}
                  placeholder={target.action === "archive" ? t("editor.archiveReasonPlaceholder") : t("editor.changeReasonPlaceholder")}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </div>
            </div>
          )}
        </fieldset>
      )}
      {!conflict && phase !== "uncertain" && (
        <div className="flex flex-col-reverse gap-2 sm:flex-row">
          {review ? (
            <>
              <button type="button" className="cuidado-btn-outline" disabled={locked} onClick={() => setReview(false)}>
                {t("editor.backToEdit")}
              </button>
              <button type="button" className="cuidado-btn flex-1" disabled={locked} onClick={confirm}>
                {phase === "saving" ? t("editor.saving") : t("editor.confirmSave")}
              </button>
            </>
          ) : (
            <>
              <button type="button" className="cuidado-btn-outline" disabled={locked} onClick={onCancel}>
                {t("editor.cancel")}
              </button>
              <button type="button" className="cuidado-btn flex-1" disabled={locked || preparing} onClick={startReview}>
                {editingContent ? t("editor.review") : t("editor.reviewChange")}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  )
}

// The field each validation problem refers to, so it can be marked and focused.
const PROBLEM_FIELDS: Partial<Record<InstructionProblem, string>> = {
  medicationName: "med-nombre",
  customFrequency: "med-frec-custom",
  treatmentDates: "med-desde",
  endBeforeStart: "med-hasta",
  durationMismatch: "med-ndias",
  durationDays: "med-ndias",
  durationBasis: "med-ndias",
  receivedText: "fi-texto",
  indicationDate: "fi-fecha",
}
const frequencyChips = ["once_daily", "twice_daily", "three_daily", "every_8h", "every_12h", "custom"] as const
// Valor guardado (en español) → clave del rótulo (careInstructions.moments).
export const MOMENTS = Object.entries(MOMENT_KEYS) as [keyof typeof MOMENT_KEYS, (typeof MOMENT_KEYS)[keyof typeof MOMENT_KEYS]][]

// «Médico que lo indicó»: médicos ya cargados + «Otro (escribir)».
function ProfessionalPicker({
  label,
  value,
  options,
  onChange,
  placeholder,
  other,
  inputPlaceholder,
  id,
}: {
  label: string
  value: string | null
  options: string[]
  onChange: (value: string) => void
  placeholder: string
  other: string
  inputPlaceholder: string
  id: string
}) {
  const known = [...new Set(options.filter(Boolean))]
  const [writing, setWriting] = useState(Boolean(value && !known.includes(value)))
  return (
    <div>
      <label className="cuidado-label" htmlFor={`${id}-sel`}>
        {label}
      </label>
      <select
        className="cuidado-field"
        id={`${id}-sel`}
        value={writing ? "__otro__" : (value ?? "")}
        onChange={(e) => {
          if (e.target.value === "__otro__") {
            setWriting(true)
            onChange("")
          } else {
            setWriting(false)
            onChange(e.target.value)
          }
        }}
      >
        <option value="">{placeholder}</option>
        {known.map((n) => (
          <option key={n} value={n}>
            {n}
          </option>
        ))}
        <option value="__otro__">{other}</option>
      </select>
      {writing && (
        <div className="mt-3">
          <label className="cuidado-label" htmlFor={id}>
            {inputPlaceholder}
          </label>
          <input className="cuidado-field" id={id} maxLength={200} value={value ?? ""} onChange={(e) => onChange(e.target.value)} />
        </div>
      )}
    </div>
  )
}
