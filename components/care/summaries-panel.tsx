"use client"
import { careDateTime, sentence } from "@/lib/care/datetime"
import { useCallback, useEffect, useRef, useState } from "react"
import { useLocale, useTranslations } from "next-intl"
import type { CarePatientSummary } from "@/lib/care/contracts"
import { newsCategoryLabel, newsWhenText } from "@/lib/care/news"
import { formatDay } from "@/lib/i18n/format"
import {
  summaryListSchema,
  summaryRecordSchema,
  type SummaryList,
  type SummaryRecord,
  type SummaryCommand,
  type SummaryPeriod,
} from "@/lib/care/summaries"
import { CareSummaryViewer } from "./summary-viewer"
import { CareRequestError, useCareIO } from "./use-care-io"
import { CareReader, CareMessageAudio } from "./care-reader"
import { CareFieldGuide, type GuidedField } from "./field-guide"
import { Check, Info, Send } from "lucide-react"
import { DateParts } from "./sections/ui"
import { newsSpeech } from "@/lib/care/assistance-presentation"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog"
import { lugarDe } from "@/lib/care/personal"
// Período rápido: código de la RPC → clave del rótulo (panel.presets).
const PRESETS = [
  ["seven", "seven"],
  ["thirty", "thirty"],
  ["previous_month", "previousMonth"],
  ["custom", "custom"],
] as const
// Zonas ofrecidas: el valor es el id IANA (no se traduce) y el rótulo sale de messages (panel.zones).
const ZONES = [
  ["America/Argentina/Tucuman", "tucuman"],
  ["America/Mexico_City", "mexicoCity"],
  ["Europe/Madrid", "madrid"],
] as const
export function CareSummariesPanel({
  patient,
  enabled,
  onDenied,
}: {
  patient: CarePatientSummary
  enabled: boolean
  onDenied: () => void
}) {
  const t = useTranslations("careSummaries"),
    ta = useTranslations("careAssist"),
    tw = useTranslations("careWellbeing"),
    locale = useLocale(),
    day = (v: string | null | undefined) => formatDay(locale, v),
    at = (v: string | null | undefined) => careDateTime(v, undefined, locale)
  const base = `/api/care/circles/${patient.circleId}/summaries`,
    io = useCareIO(base, enabled, onDenied)
  const [list, setList] = useState<SummaryList | null>(null),
    [record, setRecord] = useState<SummaryRecord | null>(null)
  const [period, setPeriod] = useState<SummaryPeriod>({
    preset: "seven",
    from: null,
    to: null,
    zone: "America/Argentina/Tucuman",
    olderQuestions: true,
  })
  const [periodDraft] = useState(()=>crypto.randomUUID())
  const [selected, setSelected] = useState<string[]>([]),
    [previous, setPrevious] = useState<string | null>(null),
    [recipient, setRecipient] = useState("")
  const [replaces, setReplaces] = useState<string | null>(null),
    [modal, setModal] = useState(false),
    [reviewed, setReviewed] = useState(false)
  const [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [uncertain, setUncertain] = useState<SummaryCommand | null>(null)
  const [withdraw, setWithdraw] = useState<string | null>(null),
    [reason, setReason] = useState("")
  const lock = useRef(false),
    readEpoch = useRef(0),
    shareButton = useRef<HTMLButtonElement>(null)
  const reload = useCallback(async () => {
    let cursor: string | null = null
    const all: SummaryList["summaries"] = []
    let result: SummaryList
    do {
      result = summaryListSchema.parse(
        await io(cursor ? `?cursor=${cursor}` : ""),
      )
      all.push(...result.summaries)
      cursor = result.next
    } while (cursor)
    setList({ ...result, summaries: all.sort((a, b) => b.version - a.version) })
  }, [io])
  useEffect(() => {
    if (!enabled) return
    const refresh = () =>
      void reload().catch(() => setMessage(t("panel.reloadFailed")))
    void Promise.resolve().then(refresh)
    const timer = setInterval(refresh, 15000)
    return () => clearInterval(timer)
  }, [enabled, reload, t])
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- An uncertain permission closes the publication confirmation.
    if (!enabled) setModal(false)
  }, [enabled])
  async function load(id: string, preview = false) {
    const token = ++readEpoch.current
    const next = summaryRecordSchema.parse(
      await io(`?id=${id}${preview ? "&preview=true" : ""}`),
    )
    if (token !== readEpoch.current) return
    setRecord(next)
    setSelected(next.document.news.map((n) => n.id))
    setReviewed(false)
  }
  async function send(command: SummaryCommand) {
    if (lock.current || !enabled) return
    lock.current = true
    setBusy(true)
    setUncertain(command)
    setMessage("")
    try {
      const result = await io("", command)
      if (command.action === "preview" || command.action === "save")
        await load(result.id, command.action === "preview")
      setModal(false)
      setWithdraw(null)
      setMessage(t(`panel.done.${command.action}`))
      await reload()
      setUncertain(null)
    } catch (e) {
      if (e instanceof CareRequestError && e.status >= 400 && e.status < 500)
        setUncertain(null)
      setMessage(e instanceof Error ? e.message : t("panel.uncertain"))
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  const disabled = !enabled || busy || Boolean(uncertain)
  const displayed =
    record && record.version === 0
      ? {
          ...record,
          document: {
            ...record.document,
            news: record.document.news.filter((n) => selected.includes(n.id)),
            selection: {
              eligible: record.document.news.length,
              included: selected.length,
              excluded: record.document.news.length - selected.length,
            },
          },
        }
      : record
  const chosen = list?.recipients.find((r) => r.id === recipient)
  const presets = PRESETS.map(([v, k]) => [v, t(`panel.presets.${k}`)] as const)
  const zones = [...ZONES.map(([v, k]) => [v, t(`panel.zones.${k}`)] as const), ["UTC", "UTC"] as const]
  const periodFields:GuidedField[]=[
    {id:"preset",label:t("panel.periodLabel"),value:period.preset,required:true,set:v=>{setPeriod(p=>({...p,preset:v as SummaryPeriod["preset"],from:null,to:null}));setPrevious(null)},options:presets.map(([value,label])=>({value,label}))},
    ...(period.preset==="custom"?[
      {id:"from",label:t("panel.from"),value:period.from || "",set:(v:string)=>setPeriod(p=>({...p,from:v || null})),type:"date" as const,required:true},
      {id:"to",label:t("panel.to"),value:period.to || "",set:(v:string)=>setPeriod(p=>({...p,to:v || null})),type:"date" as const,required:true},
    ]:[]),
    {id:"zone",label:t("panel.zoneLabel"),value:period.zone,set:v=>setPeriod(p=>({...p,zone:v})),required:true,options:zones.map(([value,label])=>({value,label}))},
    {id:"olderQuestions",label:t("panel.olderLabel"),value:period.olderQuestions?"yes":"no",set:v=>setPeriod(p=>({...p,olderQuestions:v==="yes"})),required:true,options:[{value:"yes",label:t("panel.olderInclude")},{value:"no",label:t("panel.olderExclude")}]},
  ]
  // Tres pasos (mockup 19): período → qué incluir (vista previa, versión 0) → compartir (versión guardada).
  const step = !record ? 1 : record.version === 0 ? 2 : 3
  const STEPS = [t("panel.steps.period"), t("panel.steps.include"), t("panel.steps.share")]
  const sm = "min-h-11 px-4 text-[0.9375rem]"
  const zoneOptions = zones.some(([z]) => z === period.zone) ? zones : ([...zones, [period.zone, period.zone]] as const)
  const chip = (on: boolean) => `cuidado-chip border ${on ? "border-care-purple bg-care-purple-soft text-care-purple-ink" : "border-care-line-strong bg-care-surface"}`
  const pick = (legend: string, options: readonly (readonly [string, string])[], value: string, set: (v: string) => void) => (
    <fieldset>
      <legend className="cuidado-label">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map(([v, l]) => (
          <button key={v} type="button" aria-pressed={value === v} className={chip(value === v)} onClick={() => set(v)}>
            {value === v && <Check className="h-4 w-4" aria-hidden="true" />}
            {l}
          </button>
        ))}
      </div>
    </fieldset>
  )
  return (
    <div className="space-y-5" id="resumen">
      <section className="cuidado-card space-y-5 p-5" aria-label={t("panel.prepare")}>
        <ol className="flex flex-wrap gap-x-5 gap-y-2" aria-label={t("panel.stepOf", { step, total: 3 })}>
          {STEPS.map((s, i) => {
            const n = i + 1, done = n < step, on = n === step
            return (
              <li key={s} className={`flex items-center gap-2 ${on ? "font-medium text-care-ink" : "text-care-muted"}`}>
                <span aria-hidden="true" className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-[0.8125rem] ${on ? "bg-care-purple text-white" : done ? "bg-care-green-soft text-care-green-ink" : "bg-care-bg2"}`}>
                  {done ? <Check className="h-4 w-4" /> : n}
                </span>
                {s}
                <span className="sr-only">{done ? t("panel.stepDone") : on ? t("panel.stepCurrent") : ""}</span>
              </li>
            )
          })}
        </ol>
        {step === 1 && (
          <form
            className="space-y-5"
            onSubmit={(e) => {
              e.preventDefault()
              void send({ action: "preview", operationId: crypto.randomUUID(), id: crypto.randomUUID(), period })
            }}
          >
            <p className="text-care-muted">
              {t("panel.intro", { name: patient.name, place: lugarDe(patient, tw) })}
            </p>
            <fieldset disabled={disabled} className="space-y-5">
              <CareFieldGuide form="summary" draftId={periodDraft} fields={periodFields} revisionKey={JSON.stringify(period)} zone={period.zone} disabled={disabled} />
              {pick(t("panel.periodLabel"), presets, period.preset, (v) => {
                setPeriod((p) => ({ ...p, preset: v as SummaryPeriod["preset"], from: null, to: null }))
                setPrevious(null)
              })}
              {period.preset === "custom" && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <DateParts id="res-desde" legend={t("panel.from")} value={period.from ?? ""} onChange={(v) => setPeriod((p) => ({ ...p, from: v || null }))} />
                  <DateParts id="res-hasta" legend={t("panel.to")} value={period.to ?? ""} onChange={(v) => setPeriod((p) => ({ ...p, to: v || null }))} />
                </div>
              )}
              {pick(t("panel.zoneLabel"), zoneOptions, period.zone, (v) => setPeriod((p) => ({ ...p, zone: v })))}
              <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-care-line-strong p-4">
                <input type="checkbox" className="mt-1 h-5 w-5 accent-[#5446B5]" checked={period.olderQuestions} onChange={(e) => setPeriod((p) => ({ ...p, olderQuestions: e.target.checked }))} />
                <span>{t("panel.olderCheckbox")}</span>
              </label>
              <p className="text-[0.9375rem] text-care-muted">{t("panel.limits")}</p>
              <CareReader label={t("panel.reader.periodLabel")} enabled={!disabled} sections={[{title:t("panel.prepare"),lines:[`${patient.name}. ${lugarDe(patient, tw)}.`,`${t("panel.reader.periodChosen", { label: String(periodFields[0].options?.find(o=>o.value===period.preset)?.label) })} ${period.preset==="custom"?t("panel.reader.customRange", { from: period.from || t("panel.reader.notChosen"), to: period.to || t("panel.reader.notChosen") }):t("panel.reader.serverRange")}`,t("panel.reader.zone", { zone: period.zone }),t("panel.reader.steps")]}]}/>
              <button className="cuidado-btn w-full sm:w-auto">{t("panel.preparePreview")}</button>
            </fieldset>
          </form>
        )}
        {step === 2 && record && (
          <div className="space-y-4">
            <div className="rounded-2xl bg-care-bg2 p-4">
              <p className="text-[0.9375rem] text-care-muted">{t("panel.steps.period")}</p>
              <p className="font-medium">{t("panel.periodRange", { from: day(record.document.period.from), to: day(record.document.period.to) })}</p>
              <button type="button" className="cuidado-btn-ghost -ml-3 mt-1 text-[0.9375rem]" disabled={disabled} onClick={() => setRecord(null)}>
                {t("panel.changePeriod")}
              </button>
            </div>
            <h2 className="text-[1.0625rem] font-medium">{t("panel.steps.include")}</h2>
            <p className="text-[0.9375rem] text-care-muted">
              {t("panel.selectedCount", { selected: selected.length, total: record.document.news.length })}
            </p>
            <CareReader label={t("panel.reader.newsLabel")} enabled={!disabled} sections={record.document.news.map(n=>({title:t("panel.reader.newsTitle", { included: selected.includes(n.id) ? "yes" : "no", category: newsCategoryLabel(t, n.current.content.category) }),lines:newsSpeech(n.current.content,{assist:ta,summaries:t},locale).flatMap(s=>s.lines)}))}/>
            <div className="space-y-2">
              {record.document.news.map((n) => {
                const on = selected.includes(n.id)
                return (
                  <label key={n.id} className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-4 ${on ? "border-care-purple bg-care-purple-soft" : "border-care-line-strong bg-care-surface"}`}>
                    <input
                      type="checkbox"
                      className="mt-1 h-5 w-5 accent-[#5446B5]"
                      disabled={disabled}
                      checked={on}
                      onChange={(e) => {
                        setSelected((ids) => (e.target.checked ? [...ids, n.id] : ids.filter((id) => id !== n.id)))
                        setReviewed(false)
                      }}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[0.9375rem] font-medium">{t("panel.newsCategory", { category: newsCategoryLabel(t, n.current.content.category), older: n.section === "older_question" ? "yes" : "no" })}</span>
                      <span className="care-literal block">{n.current.content.text}</span>
                      <span className="block text-[0.9375rem] text-care-muted">{newsWhenText(n.current.content, t, locale)}</span>
                    </span>
                  </label>
                )
              })}
              {!record.document.news.length && <p className="text-care-muted">{t("panel.noNews")}</p>}
            </div>
            {displayed && <details className="rounded-2xl border border-care-line px-4"><summary className="flex min-h-11 cursor-pointer items-center font-medium">{t("panel.seeSummary")}</summary><div className="pb-4"><CareSummaryViewer key={displayed.id} record={displayed} enabled={enabled} onDenied={onDenied} look="cuidado" /></div></details>}
            <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-care-line-strong p-4">
              <input type="checkbox" className="mt-1 h-5 w-5 accent-[#5446B5]" disabled={disabled} checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} />
              <span>{t("panel.reviewedCheck")}</span>
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <button type="button" className="cuidado-btn sm:flex-1" disabled={disabled || !reviewed} onClick={() => void send({ action: "save", operationId: crypto.randomUUID(), id: crypto.randomUUID(), previewId: record.id, selected, previousId: previous, reviewed: true })}>
                {t("panel.saveVersion")}
              </button>
              <button type="button" className="cuidado-btn-outline" disabled={disabled} onClick={() => setRecord(null)}>
                {t("panel.backToPeriod")}
              </button>
            </div>
            <p className="flex items-start gap-2 text-[0.9375rem] text-care-muted"><Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{t("panel.saveHint")}</p>
          </div>
        )}
        {step === 3 && record && (
          <div className="space-y-4">
            <div className="rounded-2xl bg-care-bg2 p-4">
              <p className="font-medium">{t("panel.versionRange", { version: record.version, from: day(record.document.period.from), to: day(record.document.period.to) })}</p>
              <p className="text-[0.9375rem] text-care-muted">{t("panel.itemsChosen", { count: record.document.news.length })}</p>
            </div>
            <details className="rounded-2xl border border-care-line px-4"><summary className="flex min-h-11 cursor-pointer items-center font-medium">{t("panel.viewVersion")}</summary><div className="pb-4"><CareSummaryViewer key={record.id} record={record} enabled={enabled} onDenied={onDenied} exportUrl={`${base}?id=${record.id}`} look="cuidado" /></div></details>
            <CareReader label={t("panel.reader.versionLabel")} enabled={!disabled} sections={[{title:t("panel.reader.versionTitle"),lines:[t("panel.reader.versionRange", { version: record.version, from: record.document.period.from, to: record.document.period.to }),t("panel.reader.recipient", { name: chosen?.name || t("panel.reader.noRecipient") }),t("panel.reader.shareNote"),...(list?.recipients.map(r=>t("panel.reader.enabledRecipient", { name: r.name })) || [])]}]}/>
            {list?.recipients.length ? (
              pick(t("panel.whichDoctor"), list.recipients.map((r) => [r.id, r.name] as const), recipient, (v) => { setRecipient(v); setReplaces(null) })
            ) : (
              <p className="rounded-2xl bg-care-amber-soft p-3 text-[0.9375rem]">{t("panel.noRecipients")}</p>
            )}
            {list?.recipients.length ? <p className="cuidado-hint -mt-2">{t("panel.recipientsHint")}</p> : null}
            {recipient && (list?.publications.some((p) => p.authorizationId === recipient && p.state === "active" && p.summaryId !== record.id)) && (
              pick(t("panel.replaces"), [["", t("panel.keepPublications")] as const, ...list!.publications.filter((p) => p.authorizationId === recipient && p.state === "active" && p.summaryId !== record.id).map((p) => [p.id, t("panel.publicationOption", { version: p.version, at: at(p.at) })] as const)], replaces ?? "", (v) => setReplaces(v || null))
            )}
            <div className="flex flex-col gap-2 sm:flex-row">
              <button type="button" className="cuidado-btn sm:flex-1" ref={shareButton} disabled={disabled || !chosen} onClick={() => setModal(true)}>
                <Send className="h-5 w-5" aria-hidden="true" />
                {t("panel.share")}
              </button>
              <button
                type="button"
                className="cuidado-btn-outline"
                disabled={disabled}
                onClick={() => {
                  setPrevious(record.id)
                  setPeriod({ ...record.document.period, preset: "custom" })
                  setRecord(null)
                  setMessage(t("panel.newVersionHint"))
                }}
              >
                {t("panel.newVersion")}
              </button>
            </div>
            <p className="flex items-start gap-2 text-[0.9375rem] text-care-muted"><Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{t("panel.shareHint")}</p>
          </div>
        )}
        {message && <p className="rounded-2xl bg-care-bg2 px-4 py-3 text-[0.9375rem]" role="status">{message}</p>}
        <CareMessageAudio text={message}/>
        {uncertain && (
          <button type="button" className={`cuidado-btn-outline ${sm}`} disabled={!enabled || busy} onClick={() => void send(uncertain)}>
            {t("panel.checkRequest")}
          </button>
        )}
      </section>
      <section className="cuidado-card p-5" aria-labelledby="res-versiones">
        <details open={Boolean(withdraw)}>
          <summary className="flex min-h-11 cursor-pointer items-center font-medium" id="res-versiones">{t("panel.history.title", { count: (list?.summaries.length ?? 0) + (list?.publications.length ?? 0) })}</summary>
          <div className="space-y-4 pt-2">
            <div>
              <h3 className="font-medium">{t("panel.history.saved")}</h3>
              {list && !list.summaries.length && <p className="text-care-muted">{t("panel.history.noSaved")}</p>}
              <ul className="divide-y divide-care-line">
                {list?.summaries.map((s) => (
                  <li key={s.id}>
                    <button type="button" className="flex min-h-12 w-full flex-col items-start justify-center py-2 text-left hover:underline" disabled={disabled} onClick={() => { setMessage(""); void load(s.id).catch(() => setMessage(t("panel.history.loadFailed"))) }}>
                      <span>{t("panel.history.savedItem", { version: s.version, from: day(s.from), to: day(s.to) })}</span>
                      <span className="text-[0.9375rem] text-care-muted">{s.name} · {at(s.at)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="font-medium">{t("panel.history.publications")}</h3>
              <p className="text-[0.9375rem] text-care-muted">{t("panel.history.withdrawNote")}</p>
              {list && !list.publications.length && <p className="text-care-muted">{t("panel.history.noPublications")}</p>}
              <ul className="divide-y divide-care-line">
                {list?.publications.map((p) => (
                  <li key={p.id} className="space-y-1 py-3">
                    <p>{t("panel.history.publication", { version: p.version, recipient: p.recipient, state: p.state })}</p>
                    <p className="text-[0.9375rem] text-care-muted">{t("panel.history.publicationDetail", { from: day(p.from), to: day(p.to), name: p.name, at: at(p.at) })}</p>
                    {p.affected && <p className="rounded-2xl bg-care-amber-soft p-3 text-[0.9375rem]">{t("panel.history.affected")}</p>}
                    {p.state !== "withdrawn" && (
                      <button type="button" className={`cuidado-btn-outline ${sm}`} disabled={disabled} onClick={() => { setWithdraw(p.id); setReason("") }}>
                        {t("panel.history.withdraw")}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
              {withdraw && (
                <form className="mt-3 space-y-3 rounded-2xl bg-care-danger-soft p-4" onSubmit={(e) => { e.preventDefault(); void send({ action: "withdraw", operationId: crypto.randomUUID(), id: withdraw, expectedVersion: 1, reason }) }}>
                  <div>
                    <label className="cuidado-label" htmlFor="res-retiro">{t("panel.history.reasonLabel")}</label>
                    <textarea id="res-retiro" className="cuidado-field" aria-label={t("panel.history.reasonAria")} required value={reason} maxLength={1000} onChange={(e) => setReason(e.target.value)} />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button className={`cuidado-btn ${sm}`} disabled={disabled}>{t("panel.history.confirmWithdraw")}</button>
                    <button type="button" className={`cuidado-btn-outline ${sm}`} onClick={() => setWithdraw(null)}>{t("panel.cancel")}</button>
                  </div>
                </form>
              )}
            </div>
            <button type="button" className={`cuidado-btn-ghost ${sm}`} disabled={disabled} onClick={() => void reload().catch(() => setMessage(t("panel.history.refreshFailed")))}>
              {t("panel.history.refresh")}
            </button>
          </div>
        </details>
      </section>
      <Dialog open={modal && enabled} onOpenChange={setModal}>
        <DialogContent
          className="cuidado-dialog"
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            if (enabled) shareButton.current?.focus()
          }}
        >
          <DialogHeader>
            <DialogTitle className="cuidado-title text-[1.375rem]">{t("panel.dialog.title")}</DialogTitle>
            <DialogDescription className="text-care-muted">
              {t("panel.dialog.description", { name: patient.name, place: lugarDe(patient, tw), from: day(record?.document.period.from), to: day(record?.document.period.to), recipient: chosen?.name ?? "", version: record?.version ?? "" })}
            </DialogDescription>
          </DialogHeader>
          <CareReader label={t("panel.reader.confirmLabel")} enabled={enabled && modal} sections={[{title:t("panel.reader.confirmTitle"),lines:[t("panel.reader.confirmVersion", { name: patient.name, place: lugarDe(patient, tw), version: String(record?.version) }),t("panel.reader.confirmRange", { from: String(record?.document.period.from), to: String(record?.document.period.to), recipient: String(chosen?.name) }),t("panel.reader.confirmNote")]}]}/>
          <p className="text-[0.9375rem]">
            {t("panel.dialog.body", { cutoff: sentence(careDateTime(record?.document.cutoff, record?.document.period.zone, locale)) })}
          </p>
          {record && (
            <details className="rounded-2xl border border-care-line px-4"><summary className="flex min-h-11 cursor-pointer items-center font-medium">{t("panel.viewVersion")}</summary><div className="pb-4"><CareSummaryViewer record={record} enabled={enabled} onDenied={onDenied} look="cuidado" /></div></details>
          )}
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <button type="button" className="cuidado-btn-outline" disabled={busy} onClick={() => setModal(false)}>
              {t("panel.cancel")}
            </button>
            <button
              type="button"
              className="cuidado-btn sm:flex-1"
              disabled={disabled || !chosen}
              onClick={() =>
                record &&
                void send({ action: "publish", operationId: crypto.randomUUID(), id: crypto.randomUUID(), summaryId: record.id, authorizationId: recipient, replacesId: replaces, reviewed: true })
              }
            >
              {t("panel.dialog.confirm")}
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
