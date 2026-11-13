"use client"
import { useEffect, useState } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { useLocale, useTranslations } from "next-intl"
import { Camera, Check, ChevronRight, ClipboardList, FileText, History, List, Pause, Pencil, Pill, Play, Plus, Send, ShieldCheck, Trash2 } from "lucide-react"
import type { CarePatientSummary } from "@/lib/care/contracts"
import { frequencyLabel, momentText, type CareInstruction, type InstructionDetail, type InstructionsT } from "@/lib/care/instructions"
import type { AppLocale } from "@/lib/i18n/config"
import { capitalize, formatDateTime, formatDay } from "@/lib/i18n/format"
import { deliveryLabel } from "@/lib/care/deliveries"
import type { Translator } from "@/lib/i18n/types"
import { InstructionEditor, type EditorSaved, type EditorTarget } from "../instruction-editor"
import { CareInstructionIntake } from "../instruction-intake"
import { InstructionSummary, instructionTitle, timestamp } from "../instruction-summary"
import { ProfessionalNote } from "../professional-source"
import { CareProvenance } from "../provenance"
import { CareReader } from "../care-reader"
import { CareAssistanceProvider, CareAssistanceSettings, CareAssistanceSimulation } from "../assistance-provider"
import { useToast } from "../proto/shell"
import { useInstructions, type InstructionsState } from "../proto/use-instructions"
import { useFollow, type FollowState } from "../proto/use-follow"
import { useCircleItems, type CircleItemsState } from "../proto/items"
import { mismoMedico, opcionesMedicos } from "@/lib/care/professional-match"
import { firstName } from "../proto/people"
import { ChecklistConfirm } from "../proto/habit-confirm"
import { Card, CardTitle, Dl, Empty, ErrorBox, Note, OriginTag, PageHead, ScreenBody, Tag, btnSm } from "./ui"
import { circleBase } from "./hub"
import { lugarDe } from "@/lib/care/personal"

// Medicación e indicaciones (mockup 17): lista con la procedencia a la vista, detalle con la pauta, de
// dónde viene, notas e historia, y carga en dos pasos (completar y «Confirmá antes de guardar», CU-02).

type Kind = "medication" | "general"
const NOT_DAILY = new Set(["alarms", "followUp"])
const shortDate = (locale: AppLocale, v: string | null) => (v ? formatDateTime(locale, new Date(v + "T12:00:00"), { day: "numeric", month: "short" }) : "")

export function professionalsOf(records: CareInstruction[] | null) {
  return [...new Set((records ?? []).map((r) => r.current.content.professional).filter((p): p is string => Boolean(p)))]
}
const titleOf = (r: CareInstruction, t: InstructionsT, td: Translator<"careDeliveries">) => (r.current.professionalSource ? (r.current.content.kind === "general" ? (r.current.content.receivedText ?? deliveryLabel(td, r.current.professionalSource.field)) : deliveryLabel(td, r.current.professionalSource.field)) : r.current.content.kind === "general" ? (r.current.content.receivedText ?? instructionTitle(r.current.content, t)) : instructionTitle(r.current.content, t))
function lineOf(r: CareInstruction, t: InstructionsT, locale: AppLocale) {
  const c = r.current.content,
    m = c.medication
  if (!m) return r.current.professionalSource ? null : [c.indicationDate ? t("screen.since", { date: shortDate(locale, c.indicationDate) }) : null].filter(Boolean).join(" · ")
  const freq = m.frequency === "custom" ? m.customFrequency : m.frequency ? frequencyLabel(m.frequency, t) : null
  return [freq ? capitalize(locale, freq) : null, [m.dose, m.unit].filter(Boolean).join(" ") || null, momentText(m.moment, t), m.startDate ? t("screen.since", { date: shortDate(locale, m.startDate) }) : null, m.durationDays ? t("screen.days", { count: m.durationDays, days: String(m.durationDays) }) : null].filter(Boolean).join(" · ")
}
type Notes = { text: string; patient: boolean; who: string }[]
function notesOf(record: CareInstruction, notas: CircleItemsState, patient: CarePatientSummary): Notes {
  const c = record.current
  const roleNotes = (notas.items ?? []).filter((i) => i.data.instructionId === record.id && String(i.data.texto ?? "").trim())
  if (roleNotes.length)
    return (["paciente", "cuidador"] as const).flatMap((rol) => roleNotes.filter((i) => i.data.rol === rol).map((i) => ({ text: String(i.data.texto), patient: rol === "paciente", who: i.updater.name })))
  const legacy = c.content.note ? { text: c.content.note, author: c.noteAuthor } : c.familyNote ? { text: c.familyNote.text, author: c.familyNote.author } : null
  return legacy ? [{ text: legacy.text, patient: legacy.author?.name.trim().toLowerCase() === patient.name.trim().toLowerCase(), who: legacy.author?.name ?? "" }] : []
}
function NoteList({ notes }: { notes: Notes }) {
  const t = useTranslations("careInstructions")
  if (!notes.length) return null
  return (
    <ul className="mt-3 space-y-2">
      {notes.map((n, i) => (
        <li key={i} className={`rounded-xl p-3 ${n.patient ? "bg-care-rose-soft" : "bg-care-bg2"}`}>
          <p className="text-[0.9375rem] text-care-muted">{n.patient ? t("editor.patientNote") : t("screen.carerNoteBy", { hasName: n.who ? "yes" : "no", who: n.who ? firstName(n.who) : "" })}</p>
          <p className="care-literal">{n.text}</p>
        </li>
      ))}
    </ul>
  )
}

function ItemCard({ record, kind, follow, notas, patient, enabled, onEdit, onOrganize, organizing }: { record: CareInstruction; kind: Kind; follow: FollowState; notas: CircleItemsState; patient: CarePatientSummary; enabled: boolean; onEdit: (t: EditorTarget) => void; onOrganize: () => void; organizing: boolean }) {
  const t = useTranslations("careInstructions")
  const td = useTranslations("careDeliveries")
  const locale = useLocale()
  const router = useRouter()
  const c = record.current
  const paused = c.state === "suspended"
  const schedule = follow.schedules.find((s) => s.instructionId === record.id && !s.closedAt)
  const daily = kind === "general" && (!c.professionalSource || !NOT_DAILY.has(c.professionalSource.field))
  const line = lineOf(record, t, locale)
  const Icon = kind === "medication" ? Pill : ClipboardList
  return (
    <li className="cuidado-card p-5">
      <div className="flex items-start gap-3">
        <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-2xl ${paused ? "bg-care-bg2 text-care-muted" : kind === "medication" ? "bg-care-green-soft text-care-green-ink" : "bg-care-purple-soft text-care-purple-ink"}`} aria-hidden="true">
          <Icon className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="care-literal text-[1.0625rem] font-medium">{titleOf(record, t, td)}</h2>
          {line && <p className="text-care-muted">{line}</p>}
          {record.current.professionalSource && kind === "medication" && c.content.receivedText && <p className="care-literal text-care-muted">{c.content.receivedText}</p>}
          <div className="mt-2 flex flex-wrap gap-2">
            <OriginTag record={record} />
            {paused && (
              <Tag tone="amber" icon={Pause}>
                {t("screen.paused")}
              </Tag>
            )}
            {kind === "general" && (schedule ? <Tag tone="green">{t("screen.inChecklist", { date: shortDate(locale, schedule.config.start) })}</Tag> : <Tag>{t("screen.noDailyFollow")}</Tag>)}
          </div>
        </div>
      </div>
      {kind === "medication" && <NoteList notes={notesOf(record, notas, patient)} />}
      {organizing && (
        <div className="mt-3">
          <ChecklistConfirm record={record} follow={follow} onDone={onOrganize} onCancel={onOrganize} />
        </div>
      )}
      <div className="mt-4 flex flex-wrap gap-2 border-t border-care-line pt-3">
        <button type="button" className={`cuidado-btn-outline ${btnSm}`} onClick={() => router.push(`?ver=${record.id}`, { scroll: true })}>
          {t("screen.seeDetail")}
          <ChevronRight className="h-5 w-5" aria-hidden="true" />
        </button>
        {daily && c.state === "active" && !schedule && !organizing && (
          <button type="button" className={`cuidado-btn-outline ${btnSm}`} disabled={!enabled} onClick={onOrganize}>
            <List className="h-5 w-5" aria-hidden="true" />
            {t("screen.organizeChecklist")}
          </button>
        )}
        {c.state !== "archived" && (
          <button type="button" className={`cuidado-btn-outline ${btnSm}`} disabled={!enabled} onClick={() => onEdit({ kind, record, action: paused ? "resume" : "suspend" })}>
            {paused ? <Play className="h-5 w-5" aria-hidden="true" /> : <Pause className="h-5 w-5" aria-hidden="true" />}
            {paused ? t("screen.resume") : t("screen.pause")}
          </button>
        )}
        {c.state !== "archived" && (
          <button type="button" className={`cuidado-btn-ghost ${btnSm} !text-care-danger-ink hover:!bg-care-danger-soft`} disabled={!enabled} onClick={() => onEdit({ kind, record, action: "archive" })} aria-label={t("screen.removeLabel", { title: titleOf(record, t, td) })}>
            <Trash2 className="h-5 w-5" aria-hidden="true" />
            {t("screen.remove")}
          </button>
        )}
      </div>
    </li>
  )
}

const FILTERS = ["active", "suspended", "all"] as const

function Detail({ id, kind, patient, state, notas, doctors, enabled, onDenied, onEdit, back }: { id: string; kind: Kind; patient: CarePatientSummary; state: InstructionsState; notas: CircleItemsState; doctors: string[]; enabled: boolean; onDenied: () => void; onEdit: (t: EditorTarget) => void; back: string }) {
  const t = useTranslations("careInstructions")
  const td = useTranslations("careDeliveries")
  const locale = useLocale()
  const record = state.records?.find((r) => r.id === id)
  const [detail, setDetail] = useState<InstructionDetail | null>(null)
  const [error, setError] = useState("")
  const { readDetail } = state
  const recordId = record?.id,
    version = record?.current.version
  useEffect(() => {
    if (!recordId) return
    let alive = true
    readDetail(recordId)
      .then((d) => alive && setDetail(d))
      .catch((x) => alive && setError((x as Error).message))
    return () => {
      alive = false
    }
  }, [recordId, version, readDetail])
  if (!state.records) return <div className="cuidado-skel h-40" aria-hidden="true" />
  if (!record) return <ErrorBox>{t("screen.notFound")}</ErrorBox>
  const c = record.current,
    m = c.content.medication,
    prof = record.origin === "professional_delivery"
  const paused = c.state === "suspended"
  const notF = t("summary.notInformedF"),
    notM = t("summary.notInformedM")
  const day = (v: string | null) => formatDay(locale, v) || notF
  const title = titleOf(record, t, td)
  const pauta: [string, string][] = m
    ? [
        [t("screen.rows.frequency"), m.frequency === "custom" ? (m.customFrequency ?? notF) : m.frequency ? frequencyLabel(m.frequency, t) : notF],
        [t("screen.rows.dose"), [m.dose, m.unit].filter(Boolean).join(" ") || notF],
        [t("screen.rows.moment"), momentText(m.moment, t) || notM],
        [t("screen.rows.from"), m.startDate ? day(m.startDate) : notM],
        [t("screen.rows.duration"), m.durationDays ? t("screen.durationUntil", { count: m.durationDays, days: String(m.durationDays), hasEnd: m.endDate ? "yes" : "no", end: day(m.endDate) }) : m.endDate ? t("screen.until", { end: day(m.endDate) }) : notF],
        [t("screen.rows.state"), t(`states.${c.state}`)],
      ]
    : [[t("screen.rows.state"), t(`states.${c.state}`)], [t("summary.indicationDate"), day(c.content.indicationDate)]]
  const listen = [`${title}.`, ...pauta.map(([k, v]) => `${k}: ${v}.`), prof ? t("screen.publishedBy", { name: c.content.professional || t("screen.theProfessional") }) : t("screen.reviewedBy", { name: c.reviewer.name })]
  return (
    <>
      <PageHead
        title={title}
        sub={kind === "medication" ? t("screen.subMedication", { name: firstName(patient.name) }) : t("screen.subGeneral", { name: firstName(patient.name) })}
        back={{ href: back, label: kind === "medication" ? t("screen.medication") : t("screen.general") }}
        actions={
          record.origin === "manual_family" && c.state !== "archived" ? (
            <button type="button" className="cuidado-btn-outline" disabled={!enabled} onClick={() => onEdit({ kind, record, action: "correct" })}>
              <Pencil className="h-5 w-5" aria-hidden="true" />
              {t("screen.correct")}
            </button>
          ) : undefined
        }
      />
      <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
        <div className="min-w-0 space-y-5">
          <Card label="pauta" /* i18n-ignore: id de aria-labelledby */>
            <CardTitle id="pauta" icon={kind === "medication" ? Pill : ClipboardList}>
              {kind === "medication" ? t("screen.howToTake") : t("screen.whatInstructed")}
            </CardTitle>
            {!m && <p className="care-literal mt-3">{c.content.receivedText}</p>}
            <div className="mt-3">
              <Dl rows={pauta} />
            </div>
            <div className="mt-4">
              <CareReader label={t("screen.listen")} sections={[{ title, lines: listen }]} enabled={enabled} />
            </div>
          </Card>
          <Card label="proc" /* i18n-ignore: id de aria-labelledby */>
            <CardTitle id="proc" icon={ShieldCheck}>
              {t("screen.origin")}
            </CardTitle>
            <div className="mt-3 flex flex-wrap gap-2">
              <OriginTag record={record} />
            </div>
            <div className="mt-3">
              <Dl
                rows={[
                  [
                    prof ? t("screen.published") : t("summary.professionalDeclared"),
                    // CU-10: si el médico está en «Turnos y médicos», se llega a sus datos desde acá.
                    c.content.professional && doctors.some((d) => mismoMedico(d, c.content.professional)) ? (
                      <span className="flex flex-wrap items-baseline gap-x-2">
                        <span className="[overflow-wrap:anywhere]">{c.content.professional}</span>
                        <Link href={`/cuidado/${patient.circleId}/turnos#medicos`} className="text-[0.9375rem] font-normal text-care-purple-ink underline underline-offset-2">
                          {t("screen.seeDoctor")}
                        </Link>
                      </span>
                    ) : (
                      c.content.professional || notM
                    ),
                  ],
                  [t("screen.source"), c.content.source || notF],
                  [t("summary.indicationDate"), day(c.content.indicationDate)],
                  [t("screen.reviewed"), t("screen.reviewedValue", { name: c.reviewer.name, version: c.version })],
                ]}
              />
            </div>
            {record.deliveryStatus && record.deliveryStatus.state !== "available" && <p className="mt-3 rounded-2xl bg-care-amber-soft p-3 text-[0.9375rem]">{t("screen.sourceChanged", { state: record.deliveryStatus.state === "withdrawn" ? "withdrawn" : "replaced" })}</p>}
            {detail?.current.attachment && (
              <button type="button" className={`cuidado-btn-outline mt-4 ${btnSm}`} onClick={() => state.download(detail.current).catch((x) => setError((x as Error).message))}>
                <FileText className="h-5 w-5" aria-hidden="true" />
                {detail.current.attachment.name}
              </button>
            )}
            <p className="mt-3 text-[0.9375rem] text-care-muted">{prof ? t("screen.fromConsultation") : t("screen.familyEntry")}</p>
            {detail && <div className="mt-3">{prof ? <ProfessionalNote circleId={patient.circleId} instructionId={detail.id} revision={detail.current} enabled={enabled} onDenied={onDenied} onSaved={() => void state.reload()} /> : <CareProvenance target="instruction" id={detail.id} />}</div>}
          </Card>
        </div>
        <div className="min-w-0 space-y-5">
          {kind === "medication" && (
            <Card label="notas" /* i18n-ignore: id de aria-labelledby */>
              <CardTitle id="notas">{t("screen.notes")}</CardTitle>
              {notesOf(record, notas, patient).length ? <NoteList notes={notesOf(record, notas, patient)} /> : <p className="mt-2 text-care-muted">{t("screen.noNotes")}</p>}
            </Card>
          )}
          <Card label="hist" /* i18n-ignore: id de aria-labelledby */>
            <CardTitle id="hist" icon={History}>
              {t("screen.history")}
            </CardTitle>
            {error && <p role="alert" className="mt-3 text-care-danger-ink">{error}</p>}
            {!detail && !error && <div className="cuidado-skel mt-3 h-16" aria-hidden="true" />}
            {detail && (
              <ol className="mt-3 space-y-3">
                {detail.revisions.map((r) => (
                  <li key={r.version}>
                    <details>
                      <summary className="flex min-h-11 cursor-pointer items-center">
                        <span className="flex min-w-0 flex-col">
                          <span className="font-medium">
                            {t("screen.versionAction", { version: r.version, action: t(`actions.${r.action}`) })}
                          </span>
                          <span className="text-[0.9375rem] text-care-muted">
                            {r.reviewer.name} · {timestamp(r.reviewer.at, locale)}
                          </span>
                        </span>
                      </summary>
                      {r.reason && <p className="care-literal mt-1">{t("screen.changeReported", { reason: r.reason })}</p>}
                      <InstructionSummary content={r.content} revision={r} />
                    </details>
                  </li>
                ))}
                <li className="text-[0.9375rem] text-care-muted">
                  {t("screen.createdBy", { name: detail.creator.name, at: timestamp(detail.creator.at, locale) })}
                </li>
              </ol>
            )}
          </Card>
        </div>
      </div>
      {c.state !== "archived" && (
        <div className="flex flex-wrap gap-2">
          <button type="button" className={`cuidado-btn-outline ${btnSm}`} disabled={!enabled} onClick={() => onEdit({ kind, record, action: paused ? "resume" : "suspend" })}>
            {paused ? <Play className="h-5 w-5" aria-hidden="true" /> : <Pause className="h-5 w-5" aria-hidden="true" />}
            {paused ? t("screen.resume") : t("screen.pause")}
          </button>
          <button type="button" className={`cuidado-btn-ghost ${btnSm} !text-care-danger-ink hover:!bg-care-danger-soft`} disabled={!enabled} onClick={() => onEdit({ kind, record, action: "archive" })}>
            <Trash2 className="h-5 w-5" aria-hidden="true" />
            {t("screen.remove")}
          </button>
        </div>
      )}
    </>
  )
}

export function InstructionsScreen({ kind, patient, enabled, onDenied }: { kind: Kind; patient: CarePatientSummary; enabled: boolean; onDenied: () => void }) {
  const t = useTranslations("careInstructions")
  const td = useTranslations("careDeliveries")
  const tw = useTranslations("careWellbeing")
  const toast = useToast()
  const router = useRouter()
  const params = useSearchParams()
  const ver = params.get("ver")
  const state = useInstructions(patient, enabled, onDenied)
  const follow = useFollow(patient, enabled, onDenied)
  const notas = useCircleItems(patient, "nota_rol", enabled)
  // CU-10: los médicos de «Turnos y médicos» son las primeras opciones de «Médico que lo indicó».
  const medicos = useCircleItems(patient, "medico", enabled)
  const doctors = (medicos.items ?? []).map((d) => (typeof d.data.nombre === "string" ? d.data.nombre : "")).filter(Boolean)
  const [editor, setEditor] = useState<EditorTarget | null>(params.get("nuevo") === "1" ? { kind, action: "create" } : null)
  const [intake, setIntake] = useState(false)
  const [organize, setOrganize] = useState<string | null>(null)
  const [filter, setFilter] = useState<"active" | "suspended" | "all">("all")
  const base = `${circleBase(patient)}/${kind === "medication" ? "medicacion" : "indicaciones"}`
  const rol = patient.role === "patient" ? "paciente" : "cuidador"
  const noteOf = (id: string | undefined, r: string) => (id ? (notas.items ?? []).find((i) => i.data.instructionId === id && i.data.rol === r) : undefined)
  const all = (state.records ?? []).filter((r) => r.current.content.kind === kind && r.current.state !== "archived")
  const count = (f: "active" | "suspended") => all.filter((r) => r.current.state === f).length
  const list = filter === "all" ? [...all].sort((a, b) => Number(a.current.state !== "active") - Number(b.current.state !== "active")) : all.filter((r) => r.current.state === filter)
  const label = kind === "medication" ? t("screen.medication") : t("screen.general")
  async function saved(s: EditorSaved) {
    setEditor(null)
    await state.reload()
    if (s.addDoctor)
      await medicos
        .write(null, { nombre: s.addDoctor, especialidad: "", telefono: "", mail: "", direccion: "" })
        .catch(() => toast(t("screen.toasts.doctorFailed", { name: s.addDoctor ?? "" }), "error"))
    if (kind === "medication") {
      toast(s.action === "create" ? t("screen.toasts.medSaved") : s.action === "archive" ? t("screen.toasts.medRemoved") : s.action === "suspend" ? t("screen.toasts.medPaused") : t("screen.toasts.changeSaved"))
      // La nota propia también queda como nota de su rol (la compartida sigue en la indicación).
      if ((s.action === "create" || s.action === "correct") && (s.note ?? "") !== String(noteOf(s.id, rol)?.data.texto ?? ""))
        await notas.write(noteOf(s.id, rol) ?? null, { instructionId: s.id, rol, texto: s.note ?? "" }).catch(() => toast(t("screen.toasts.noteFailed"), "error"))
      return
    }
    // El checklist pedido al cargar se organiza recién después de confirmar zona y ocasiones.
    if (s.checklist) {
      setOrganize(s.id)
      if (ver) router.push(base)
      toast(t("screen.toasts.checklistNext"), "info")
      return
    }
    toast(s.action === "create" ? t("screen.toasts.instructionSaved") : s.action === "archive" ? t("screen.toasts.instructionRemoved") : t("screen.toasts.changeSaved"))
  }
  const editorView = editor && (
    <>
      <PageHead
        title={editor.action === "create" ? (kind === "medication" ? t("screen.newMedication") : t("screen.newGeneral")) : t(`actions.${editor.action}`)}
        sub={editor.action === "create" ? t("screen.editorSub") : editor.record ? titleOf(editor.record, t, td) : undefined}
        back={{ href: ver ? `${base}?ver=${ver}` : base, label: ver ? t("screen.detail") : label }}
      />
      <InstructionEditor
        key={`${editor.record?.id ?? "new"}:${editor.action}`}
        target={editor}
        patient={patient}
        enabled={enabled}
        professionals={opcionesMedicos(doctors, professionalsOf(state.records))}
        circleDoctors={medicos.items ? doctors : null}
        otherNote={kind === "medication" ? String(noteOf(editor.record?.id, rol === "paciente" ? "cuidador" : "paciente")?.data.texto ?? "") || null : null}
        onDenied={onDenied}
        onCancel={() => setEditor(null)}
        onSaved={(s) => void saved(s)}
      />
    </>
  )
  return (
    <CareAssistanceProvider circle={patient.circleId} enabled={enabled} onDenied={onDenied} settings={false}>
      <ScreenBody>
        {editorView ||
          (ver ? (
            <Detail id={ver} kind={kind} patient={patient} state={state} notas={notas} doctors={doctors} enabled={enabled} onDenied={onDenied} onEdit={setEditor} back={base} />
          ) : intake ? (
            <>
              <PageHead title={t("screen.intakeTitle")} sub={t("screen.forPlace", { name: patient.name, place: lugarDe(patient, tw) })} back={{ href: base, label }} />
              <CareAssistanceSimulation />
              <Card>
                <CareInstructionIntake patient={patient} enabled={enabled} onDenied={onDenied} onSaved={() => void state.reload()} onClose={() => setIntake(false)} />
              </Card>
            </>
          ) : (
            <>
              <PageHead
                title={label}
                sub={patient.name}
                actions={
                  <>
                    <button type="button" className="cuidado-btn" disabled={!enabled} onClick={() => setEditor({ kind, action: "create" })}>
                      <Plus className="h-5 w-5" aria-hidden="true" />
                      {kind === "medication" ? t("screen.addMedication") : t("screen.addGeneral")}
                    </button>
                    <button type="button" className="cuidado-btn-outline" disabled={!enabled} onClick={() => setIntake(true)}>
                      <Camera className="h-5 w-5" aria-hidden="true" />
                      {t("screen.fromPhoto")}
                    </button>
                  </>
                }
              />
              {state.error && <ErrorBox onRetry={() => void state.reload()}>{state.error}</ErrorBox>}
              {!state.records && !state.error && <div className="cuidado-skel h-32" aria-hidden="true" />}
              {state.records && all.length > 0 && (
                <fieldset>
                  <legend className="cuidado-label">{t("screen.show")}</legend>
                  <div className="flex flex-wrap gap-2">
                    {FILTERS.map((key) => (
                      <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)} className={`cuidado-chip border ${filter === key ? "border-care-purple bg-care-purple-soft text-care-purple-ink" : "border-care-line-strong bg-care-surface"}`}>
                        {filter === key && <Check className="h-4 w-4" aria-hidden="true" />}
                        {t(`screen.filters.${key}`)} ({key === "all" ? all.length : count(key)})
                      </button>
                    ))}
                  </div>
                </fieldset>
              )}
              {state.records && all.length === 0 && <Empty>{kind === "medication" ? t("screen.emptyMedication") : t("screen.emptyGeneral")}</Empty>}
              {list.length > 0 && (
                <ul className="grid gap-4 lg:grid-cols-2">
                  {list.map((r) => (
                    <ItemCard key={r.id} record={r} kind={kind} follow={follow} notas={notas} patient={patient} enabled={enabled} onEdit={setEditor} organizing={organize === r.id} onOrganize={() => setOrganize((v) => (v === r.id ? null : r.id))} />
                  ))}
                </ul>
              )}
              <Note>{t("screen.originNote")}</Note>
              {kind === "general" && <Note>{t("screen.checklistNote")}</Note>}
              {kind === "medication" && (
                <Link href={`${circleBase(patient)}/integrantes`} className="cuidado-btn-outline w-full sm:w-auto">
                  <Send className="h-5 w-5" aria-hidden="true" />
                  {t("screen.share")}
                </Link>
              )}
            </>
          ))}
        <CareAssistanceSettings />
      </ScreenBody>
    </CareAssistanceProvider>
  )
}
