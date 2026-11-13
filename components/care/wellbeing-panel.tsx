"use client"
import { careDateTime, sentence } from "@/lib/care/datetime"
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react"
import Link from "next/link"
import { useLocale, useTranslations } from "next-intl"
import { CalendarDays, Check, ChevronLeft, Globe, History, Lock, Pencil, Plus, Trash2, X } from "lucide-react"
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog"
import { CareReader } from "./care-reader"
import { stopCareAudio } from "./care-audio"
import { useWellbeingIO } from "./use-wellbeing-io"
import { CareRequestError } from "./use-care-io"
import { shiftDay } from "@/lib/care/follow-up"
import { careVariantOf, careVariantSchema, effectiveCareLocale } from "@/lib/care/assistance"
import { zoneLabel } from "./proto/habit-confirm"
import { Card, CardTitle, DateParts, Note, btnSm } from "./sections/ui"
import { useFormat } from "@/lib/i18n/use-format"
import type { Translator } from "@/lib/i18n/types"
import type { AppLocale } from "@/lib/i18n/config"
import {
  checkinQuestions, checkinLines, checkinOption, likeLabel, personalQuestion, wellbeingSections,
  wellbeingCommandSchema, wellbeingContextSchema, wellbeingDetailSchema, wellbeingListSchema, wellbeingReceiptSchema, wellbeingProblem,
  type Checkin, type WellbeingCommand, type WellbeingContext, type WellbeingDetail, type WellbeingEntry, type WellbeingList,
} from "@/lib/care/wellbeing"

type Draft = { id: string; version: number; kind: "checkin" | "note"; day: string; zone: string; referenceDay: string; zoneVersion: number; checkin: Partial<Checkin>; text: string }
type T = Translator<"careWellbeing">
const ACTIONS = ["zone", "checkin_create", "checkin_correct", "note_create", "note_correct", "delete"] as const
// Acción del recibo o de la historia (viene del servidor): rótulo conocido o nada.
const actionLabel = (t: T, action: string) => ((ACTIONS as readonly string[]).includes(action) ? t(`panel.actions.${action as (typeof ACTIONS)[number]}`) : "")
// Espacio privado de la cuenta (CU-09). Un solo motor con tres vistas (rework L8): «hoy» (check-in y tus
// últimos días, en Bienestar), «notas» (notas privadas, en el Diario) y «ajustes» (zona e idioma, en Mi perfil
// de bienestar). La lógica de recibos, conflictos, corrección y eliminación es la misma en las tres.
type Mode = "hoy" | "notas" | "ajustes"
/** Respuestas de un día en una línea, tal como se eligieron (sin puntaje). */
export function checkinShort(t: T, locale: AppLocale, c: Checkin) {
  const lower = (text: string) => text.toLocaleLowerCase(locale)
  return [
    t("checkin.short.sleep", { answer: lower(checkinOption(t, "sleep", c.sleep)) }),
    checkinOption(t, "feeling", c.feeling),
    c.ownTime === "yes" ? (c.activity ? t("checkin.short.ownTimeWith", { activity: likeLabel(t, locale, c.activity) }) : t("checkin.short.ownTime")) : t("checkin.short.noOwnTime"),
    t("checkin.short.overwhelmed", { answer: lower(checkinOption(t, "overwhelmed", c.overwhelmed)) }),
  ].join(" · ")
}
export function WellbeingPanel({ context, enabled, onDenied, onContext, mode = "hoy", gustos = [], noteExtra, noteAside, onSaved }: { context: WellbeingContext; enabled: boolean; onDenied: () => void; onContext: (c: WellbeingContext) => void; mode?: Mode; gustos?: string[]; noteExtra?: (locked: boolean) => ReactNode; noteAside?: (entry: WellbeingEntry) => ReactNode; onSaved?: (command: WellbeingCommand) => void }) {
  const io = useWellbeingIO(enabled, onDenied)
  const t = useTranslations("careWellbeing"), tAssist = useTranslations("careAssist"), ti = useTranslations("careInstructions"), screen = useLocale(), fmt = useFormat()
  // Días de calendario a mediodía local, como hasta ahora: «Viernes, 13 de noviembre» · «Friday, November 13».
  const dayText = (day: string) => fmt.dateTime(day + "T12:00:00", { weekday: "long", day: "numeric", month: "long" })
  const dayName = (day: string) => fmt.capitalize(dayText(day))
  const [checks, setChecks] = useState<WellbeingList | null>(null), [notes, setNotes] = useState<WellbeingList | null>(null)
  const [todayRecord, setTodayRecord] = useState<WellbeingEntry | null>(null)
  const [periodEnd, setPeriodEnd] = useState(""), [noteCursor, setNoteCursor] = useState<string | null>(null), [noteTrail, setNoteTrail] = useState<(string | null)[]>([])
  const [selected, setSelected] = useState<string | null>(null), [detail, setDetail] = useState<WellbeingDetail | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null), [zone, setZone] = useState(context.zone ?? ""), [zones, setZones] = useState<string[]>(["UTC", "America/Argentina/Tucuman"])
  const [review, setReview] = useState<WellbeingCommand | null>(null), [pending, setPending] = useState<WellbeingCommand | null>(null)
  const [busy, setBusy] = useState(false), [uncertain, setUncertain] = useState(false), [message, setMessage] = useState(""), [loadError, setLoadError] = useState("")
  const [refresh, setRefresh] = useState(0), [loading, setLoading] = useState(true)
  const sending = useRef(false), generation = useRef(0), editor = useRef<HTMLElement>(null), reviewTrigger = useRef<HTMLButtonElement | null>(null)
  // `context.locale` es la variante regional guardada en la cuenta; la voz, las preguntas y las fechas usan el idioma
  // efectivo (en-US con la interfaz en inglés; si no, la variante, como hasta ahora). ADR-042.
  const variant = careVariantOf(context.locale), locale = effectiveCareLocale(screen, variant), dateLocale = locale
  const end = periodEnd || context.today, locked = busy || Boolean(pending)
  const editId = draft?.version ? draft.id : null
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Read browser-supported zones after hydration.
    setZones([...new Set(["UTC", "America/Argentina/Tucuman", context.zone ?? "UTC", ...Intl.supportedValuesOf("timeZone")])].sort())
    if (!context.zone) setZone(Intl.DateTimeFormat().resolvedOptions().timeZone)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps -- Browser zone is only an initial, explicitly confirmed suggestion.
  useEffect(() => {
    if (!enabled) return
    const ticket = ++generation.current
    let live = true
    async function load() {
      try {
        const [checkData, noteData, currentData] = await Promise.all([
          end ? io(`?view=checkin&to=${end}`) : Promise.resolve(null),
          io(`?view=note${noteCursor ? `&before=${noteCursor}` : ""}`),
          context.today && end !== context.today ? io(`?view=checkin&to=${context.today}`) : Promise.resolve(null),
        ])
        if (!live || ticket !== generation.current) return
        setTodayRecord((currentData ? wellbeingListSchema.parse(currentData) : checkData ? wellbeingListSchema.parse(checkData) : null)?.items.find(e => e.day === context.today) ?? null)
        setChecks(checkData ? wellbeingListSchema.parse(checkData) : null); setNotes(wellbeingListSchema.parse(noteData)); setLoadError("")
        const entryId = selected ?? editId
        if (entryId) {
          try {
            const result = wellbeingDetailSchema.parse(await io(`?view=detail&id=${entryId}`))
            if (live && ticket === generation.current) setDetail(result)
          } catch (e) {
            if (!live || ticket !== generation.current) return
            if (e instanceof CareRequestError && e.status === 404) {
              stopCareAudio(); setSelected(null); setDetail(null); setDraft(d => d?.id === entryId ? null : d); setReview(null)
              setPending(p => p && "id" in p && p.id === entryId ? null : p); setUncertain(false)
              setMessage(t("panel.recordGone"))
            } else throw e
          }
        }
      } catch { if (live && ticket === generation.current) { setLoadError(t("panel.loadError")); setChecks(null); setNotes(null); setDetail(null); stopCareAudio() } }
      finally { if (live && ticket === generation.current) setLoading(false) }
    }
    void load()
    return () => { live = false }
  }, [context.now, context.today, enabled, end, noteCursor, selected, editId, refresh, io, t])
  useEffect(() => {
    if (!draft && !pending) return
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault() }
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [draft, pending])
  useEffect(() => { if (draft) editor.current?.focus() }, [draft?.id]) // eslint-disable-line react-hooks/exhaustive-deps -- Only entering a new editor moves focus.
  const read = useCallback((label: string, lines: string[]) => <CareReader label={label} enabled={enabled} locale={locale} sections={[{ title: label, lines }]} />, [enabled, locale])
  function begin(kind: Draft["kind"], day = context.today!, entry?: WellbeingEntry) {
    if (locked || !context.zone || !context.today) return
    stopCareAudio(); setMessage(""); setReview(null)
    setDraft({ id: entry?.id ?? crypto.randomUUID(), version: entry?.version ?? 0, kind, day: entry?.day ?? day, zone: entry?.zone ?? context.zone, referenceDay: context.today, zoneVersion: context.zoneVersion,
      checkin: entry && !("text" in entry.content) ? entry.content : {}, text: entry && "text" in entry.content ? entry.content.text : "" })
    setSelected(entry?.id ?? null); if (!entry) setDetail(null)
  }
  function updateDraft(change: Partial<Draft>) { stopCareAudio(); setReview(null); setMessage(""); setDraft(d => d && { ...d, ...change }) }
  function prepare() {
    if (!draft || locked) return
    const common = { operationId: crypto.randomUUID(), reviewed: true as const, id: draft.id, expectedVersion: draft.version }
    const command = draft.kind === "checkin"
      ? { ...common, action: draft.version ? "checkin_correct" : "checkin_create", content: { ...draft.checkin, activity: draft.checkin.ownTime === "yes" ? draft.checkin.activity?.trim() || null : null }, ...(!draft.version && { day: draft.day, referenceDay: draft.referenceDay, zoneVersion: draft.zoneVersion }) }
      : { ...common, action: draft.version ? "note_correct" : "note_create", text: draft.text, ...(!draft.version && { referenceDay: draft.referenceDay, zoneVersion: draft.zoneVersion }) }
    const parsed = wellbeingCommandSchema.safeParse(command)
    if (!parsed.success) { setMessage(draft.kind === "checkin" ? t("panel.checkinIncomplete") : t("panel.noteInvalid")); return }
    const problem = wellbeingProblem(parsed.data)
    if (problem) { setMessage(t(problem)); return }
    // A typed date skips the native min/max: check the same window before opening the review (HAL-16).
    if (draft.kind === "checkin" && !draft.version && context?.today && context.earliestDay && (draft.day > context.today || draft.day < context.earliestDay)) {
      setMessage(t("errors.dateInvalid"))
      return
    }
    stopCareAudio(); setReview(parsed.data)
  }
  async function reloadContext() { const c = wellbeingContextSchema.parse(await io("?view=context")); onContext(c); return c }
  async function send(command: WellbeingCommand, recover = false) {
    if (sending.current || !enabled) return
    sending.current = true; setBusy(true); stopCareAudio(); setMessage(""); setPending(command)
    try {
      const result = wellbeingReceiptSchema.parse(await (recover ? io(`?view=receipt&operation=${command.operationId}`) : io("", command)))
      if (result.state === "pending") { setUncertain(true); setReview(null); setMessage(t("panel.receiptPending")); return }
      setUncertain(false); setPending(null); setReview(null); setDraft(null); onSaved?.(command)
      setMessage(result.current?.deleted ? t("panel.deletedConfirmed") : t("panel.savedConfirmed", { action: actionLabel(t, command.action) }))
      setDetail(null); setSelected(null); setNotes(null); setChecks(null); setLoading(true)
      try { await reloadContext(); setRefresh(n => n + 1) } catch { onDenied() }
    } catch (e) {
      if (e instanceof CareRequestError && [400, 404, 409, 413].includes(e.status)) {
        setPending(null); setUncertain(false); setReview(null); setMessage(e.message); setRefresh(n => n + 1)
        if (e.status === 404) { setDraft(null); setDetail(null); setSelected(null) }
      } else { setUncertain(true); setReview(null); setMessage(t("panel.uncertain")) }
    } finally { sending.current = false; setBusy(false) }
  }
  function openEntry(entry: WellbeingEntry) {
    if (locked || draft) return
    stopCareAudio(); setDetail(null); setSelected(entry.id); setMessage("")

  }
  const todayEntry = todayRecord?.day === context.today ? todayRecord : null
  const reviewLines = !review ? [] : review.action === "zone" ? [t("review.zone", { zone: review.zone })]
    : review.action === "delete" ? [t("review.delete")]
    : [t("review.dayZone", { day: String(draft?.day), zone: String(draft?.zone) }), ...(review.action.startsWith("checkin") && "content" in review ? checkinLines(t, screen, review.content) : "text" in review ? [review.text] : []), ...(draft?.version ? [t("review.correction")] : [])]
  const stale = Boolean(draft?.version && detail?.entry.id === draft.id && detail.entry.version !== draft.version)
  const btnO = `cuidado-btn-outline ${btnSm}`, btnG = `cuidado-btn-ghost ${btnSm}`, field = "cuidado-field"
  const status = <>
    {message && <p role="status" className="rounded-2xl bg-care-bg2 px-4 py-3 text-[0.9375rem]">{message}</p>}
    {uncertain && pending && <div role="alert" className="space-y-3 rounded-2xl bg-care-amber-soft p-4"><p>{t("panel.uncertainHint")}</p><div className="flex flex-wrap gap-2"><button type="button" className={`cuidado-btn ${btnSm}`} disabled={busy} onClick={() => void send(pending, true)}>{t("panel.checkResult")}</button><button type="button" className={btnO} disabled={busy} onClick={() => void send(pending)}>{t("panel.retrySame")}</button></div></div>}
    {loadError && <div role="alert" className="space-y-3 rounded-2xl bg-care-danger-soft p-4"><p>{loadError}</p><button type="button" className={btnO} onClick={() => setRefresh(n => n + 1)}>{t("panel.retryRead")}</button></div>}
  </>
  function reviewZone(e: { currentTarget: HTMLButtonElement }) { reviewTrigger.current = e.currentTarget; setReview({ action: "zone", zone, expectedVersion: context.zoneVersion, operationId: crypto.randomUUID(), reviewed: true }) }
  // i18n-ignore: «label» de Card es el id de aria-labelledby, no texto
  const zoneCard = (first: boolean) => <Card label="wb-zona">
    <CardTitle id="wb-zona" icon={Globe}>{first ? t("zone.firstTitle") : t("zone.title")}</CardTitle>
    <p className="mt-2">{first ? t("zone.firstText") : t("zone.current", { zone: context.zone ? zoneLabel(context.zone, ti) : t("zone.unconfirmed") })}</p>
    <div className="mt-3 space-y-1.5"><label className="cuidado-label" htmlFor="wb-zona-sel">{t("zone.label")}</label>
      <select id="wb-zona-sel" className={field} value={zone} onChange={e => { stopCareAudio(); setZone(e.target.value) }} disabled={locked || Boolean(draft)}><option value="">{t("zone.choose")}</option>{zones.map(z => <option key={z} value={z}>{z === context.zone ? t("zone.optionCurrent", { zone: zoneLabel(z, ti) }) : zoneLabel(z, ti)}</option>)}</select>
      {first && <p className="cuidado-hint">{t("zone.deviceHint")}</p>}</div>
    <button type="button" className={`${first ? "cuidado-btn" : "cuidado-btn-outline"} ${btnSm} mt-3`} disabled={!zone || locked || Boolean(draft)} onClick={reviewZone}><Globe className="h-5 w-5" aria-hidden="true" />{first ? t("zone.review") : t("zone.change")}</button>
  </Card>
  // i18n-ignore: «label» de Card es el id de aria-labelledby, no texto
  const detailCard = detail && <Card label="wb-detalle" className="space-y-3">
    <CardTitle id="wb-detalle" icon={Lock}>{detail.entry.kind === "checkin" ? t("detail.checkinTitle", { day: dayName(detail.entry.day) }) : t("detail.noteTitle")}</CardTitle>
    <p className="text-[0.9375rem] text-care-muted">{t("detail.meta", { day: dayName(detail.entry.day), zone: zoneLabel(detail.entry.zone, ti), version: detail.entry.version })}</p>
    {"text" in detail.entry.content ? <p className="care-literal whitespace-pre-wrap">{detail.entry.content.text}</p> : <ul className="space-y-1">{checkinLines(t, screen, detail.entry.content).map((line, i) => <li key={i} className="care-literal">{line}</li>)}</ul>}
    {noteAside && detail.entry.kind === "note" && noteAside(detail.entry)}
    <CareReader label={t("detail.listen")} enabled={enabled} locale={locale} sections={wellbeingSections(t, screen, detail.entry)} />
    <p className="text-[0.9375rem] text-care-muted">{t("detail.times", { created: sentence(careDateTime(detail.entry.createdAt, detail.entry.zone, dateLocale)), updated: sentence(careDateTime(detail.entry.updatedAt, detail.entry.zone, dateLocale)) })}</p>
    <div className="flex flex-wrap gap-2 border-t border-care-line pt-3"><button type="button" className={btnO} disabled={locked || Boolean(draft)} onClick={() => begin(detail.entry.kind, detail.entry.day, detail.entry)}><Pencil className="h-5 w-5" aria-hidden="true" />{t("detail.correct")}</button><button type="button" className={`${btnG} !text-care-danger-ink`} disabled={locked || Boolean(draft)} onClick={e => { stopCareAudio(); reviewTrigger.current = e.currentTarget; setReview({ action: "delete", operationId: crypto.randomUUID(), id: detail.entry.id, expectedVersion: detail.entry.version, reviewed: true }) }}><Trash2 className="h-5 w-5" aria-hidden="true" />{t("detail.delete")}</button><button type="button" className={btnG} onClick={() => { stopCareAudio(); setSelected(null); setDetail(null) }}><X className="h-5 w-5" aria-hidden="true" />{t("detail.close")}</button></div>
    <details><summary className="flex min-h-11 cursor-pointer items-center gap-2 font-medium"><History className="h-5 w-5 text-care-purple-ink" aria-hidden="true" />{t("detail.history")}</summary><div className="space-y-2 pt-1"><p className="text-[0.9375rem] text-care-muted">{t("detail.historyHint")}</p>{detail.history.map(h => <p key={h.version} className="text-[0.9375rem]">{t("detail.historyLine", { version: h.version, action: actionLabel(t, h.action), at: careDateTime(h.at, detail.entry.zone, dateLocale) })}</p>)}{detail.next && <button type="button" className={btnG} onClick={async () => {
      try { const result = wellbeingDetailSchema.parse(await io(`?view=detail&id=${detail.entry.id}&beforeVersion=${detail.next}`)); setDetail(d => d?.entry.id === result.entry.id ? { ...result, history: [...d.history, ...result.history.filter(h => !d.history.some(old => old.version === h.version))] } : d) } catch { setMessage(t("detail.moreError")) }
    }}>{t("detail.more")}</button>}</div></details>
  </Card>
  const editorTail = draft && <>
    {stale && <p role="alert" className="rounded-2xl bg-care-danger-soft p-3 text-[0.9375rem]">{t("editor.stale")}</p>}
    {!draft.version && (draft.referenceDay !== context.today || draft.zoneVersion !== context.zoneVersion) && <div className="space-y-2 rounded-2xl bg-care-amber-soft p-3"><p>{t("editor.calendarChanged", { day: dayName(draft.day) })}</p><button type="button" className={btnO} disabled={locked} onClick={() => updateDraft({ referenceDay: context.today!, zoneVersion: context.zoneVersion, zone: context.zone!, ...(draft.kind === "note" ? { day: context.today! } : {}) })}>{t("editor.updateReference")}</button></div>}
    <div className="flex flex-col gap-2 sm:flex-row"><button type="button" className="cuidado-btn sm:flex-1" disabled={locked || stale} onClick={e => { reviewTrigger.current = e.currentTarget; prepare() }}>{t("editor.review")}</button><button type="button" className="cuidado-btn-outline" disabled={locked} onClick={() => { stopCareAudio(); setDraft(null); setReview(null); setMessage(t("editor.discarded")) }}>{t("editor.discard")}</button></div>
    {stale && detail && <button type="button" className={btnG} onClick={() => begin(detail.entry.kind, detail.entry.day, detail.entry)}>{t("editor.loadSaved")}</button>}
    <Note icon={Lock}>{t("editor.nothingSaved")}</Note>
  </>
  // El check-in de hoy se muestra listo para responder: el borrador empieza con la primera respuesta.
  const checkDraft = draft?.kind === "checkin" ? draft : null
  const blank = !draft && !todayEntry && !detail && Boolean(context.zone) && !loading && !loadError
  const answer = (key: keyof Checkin, value: string) => {
    if (!checkDraft) begin("checkin")
    updateDraft({ checkin: { ...(checkDraft?.checkin ?? {}), [key]: value, ...(key === "ownTime" && value === "no" ? { activity: null } : {}) } })
  }
  const checkinForm = (checkDraft || blank) && <section ref={checkDraft ? editor : undefined} tabIndex={-1} aria-labelledby="wb-checkin" className="cuidado-card space-y-5 p-5 focus:outline-none">
    <h2 id="wb-checkin" className="text-[1.0625rem] font-medium">{checkDraft?.version ? t("checkin.correctTitle", { day: dayName(checkDraft.day) }) : t("checkin.title", { day: dayName(checkDraft?.day ?? context.today!) })}</h2>
    <fieldset disabled={locked} className="space-y-5">
      {checkDraft && !checkDraft.version && <DateParts id="wb-dia" legend={t("checkin.dayLegend")} value={checkDraft.day} onChange={v => v && updateDraft({ day: v })} describedBy="wb-dia-ayuda" />}
      {checkDraft && !checkDraft.version && <p id="wb-dia-ayuda" className="cuidado-hint -mt-3">{t("checkin.dayHint", { zone: zoneLabel(checkDraft.zone, ti) })}</p>}
      {read(t("checkin.listen"), checkinQuestions.flatMap(q => [personalQuestion(t, q.key, locale), q.options.map(value => checkinOption(t, q.key, value)).join(". ")]))}
      {checkinQuestions.map(q => <fieldset key={q.key} className="space-y-2"><legend className="font-medium">{personalQuestion(t, q.key, locale)}</legend><div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{q.options.map(value => { const label = checkinOption(t, q.key, value), on = checkDraft?.checkin[q.key] === value; return <label key={value} className={`flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-2xl border px-3 text-center ${on ? "border-care-purple bg-care-purple-soft font-medium text-care-purple-ink" : "border-care-line-strong bg-care-surface"} has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-care-purple`}>
        <input type="radio" className="sr-only" name={`personal-${q.key}`} value={value} checked={on} onChange={() => answer(q.key, value)} />{on && <Check className="h-4 w-4" aria-hidden="true" />}{label}
      </label> })}</div>
        {q.key === "ownTime" && checkDraft?.checkin.ownTime === "yes" && <div className="space-y-2 rounded-2xl bg-care-bg2 p-4">
          {gustos.length > 0 && <div className="flex flex-wrap gap-2" role="group" aria-label={t("checkin.likes")}>{gustos.map(g => { const v = g.replace(/^[^\p{L}]+/u, ""); const on = checkDraft.checkin.activity === v; return <button type="button" key={g} aria-pressed={on} className={`cuidado-chip border ${on ? "border-care-purple bg-care-purple-soft text-care-purple-ink" : "border-care-line-strong bg-care-surface"}`} onClick={() => updateDraft({ checkin: { ...checkDraft.checkin, activity: on ? null : v } })}>{on && <Check className="h-4 w-4" aria-hidden="true" />}{likeLabel(t, screen, v)}</button> })}</div>}
          <label className="cuidado-label" htmlFor="wb-actividad">{t("checkin.activityLabel")}</label>
          <input id="wb-actividad" className={field} value={checkDraft.checkin.activity ?? ""} maxLength={300} onChange={e => updateDraft({ checkin: { ...checkDraft.checkin, activity: e.target.value || null } })} placeholder={t("checkin.activityPlaceholder")} />
        </div>}
      </fieldset>)}
    </fieldset>
    {checkDraft ? editorTail : <Note icon={Lock}>{t("checkin.privateNote")}</Note>}
  </section>
  // i18n-ignore: «label» de Card es el id de aria-labelledby, no texto
  const savedToday = todayEntry && !draft && <Card label="wb-hoy">
    <p id="wb-hoy" className="flex items-center gap-2 font-medium text-care-green-ink"><Check className="h-5 w-5" aria-hidden="true" />{t("today.saved")}</p>
    {!("text" in todayEntry.content) && <p className="mt-1">{checkinShort(t, screen, todayEntry.content)}.</p>}
    <div className="mt-3 flex flex-wrap gap-2"><button type="button" className={btnO} disabled={locked || loading || Boolean(loadError)} onClick={() => void openEntry(todayEntry)}>{t("today.viewCorrect")}</button></div>
  </Card>
  // i18n-ignore: «label» de Card es el id de aria-labelledby, no texto
  const days = checks && <Card label="wb-dias">
    <CardTitle id="wb-dias" icon={CalendarDays} extra={<span className="cuidado-tag bg-care-bg2 text-care-ink">{t("days.count", { count: checks.items.length })}</span>}>{t("days.title")}</CardTitle>
    <p className="mt-1 text-[0.9375rem] text-care-muted">{t("days.range", { from: dayText(checks.from!), to: dayText(checks.to!) })}</p>
    <ul className="mt-1 divide-y divide-care-line">{Array.from({ length: 7 }, (_, i) => shiftDay(checks.to!, -i)).map(day => { const entry = checks.items.find(e => e.day === day); const allowed = !entry && day >= context.earliestDay! && day <= context.today!; return <li key={day} className="flex flex-wrap items-start justify-between gap-2 py-3">
      <span className="min-w-0 flex-1"><time dateTime={day} className="block font-medium">{dayName(day)}</time><span className={`block text-[0.9375rem] ${entry ? "" : "text-care-muted"}`}>{entry && !("text" in entry.content) ? checkinShort(t, screen, entry.content) : t("days.notLogged")}</span></span>
      {(entry || allowed) && <button type="button" className={btnG} disabled={locked || Boolean(draft)} onClick={() => entry ? void openEntry(entry) : begin("checkin", day)}>{entry ? t("days.view") : t("days.log")}<span className="sr-only"> {dayName(day)}</span></button>}
    </li> })}</ul>
    <div className="mt-2 flex flex-wrap gap-2 border-t border-care-line pt-3"><button type="button" className={btnO} disabled={locked || !end || end <= "1900-01-13"} onClick={() => { stopCareAudio(); setPeriodEnd(shiftDay(end!, -7)); setChecks(null) }}><ChevronLeft className="h-5 w-5" aria-hidden="true" />{t("days.previous")}</button>{periodEnd && <button type="button" className={btnG} disabled={locked} onClick={() => { stopCareAudio(); setPeriodEnd("") }}>{t("days.backToToday")}</button>}</div>
    <details className="mt-2"><summary className="flex min-h-11 cursor-pointer items-center text-[0.9375rem] text-care-purple-ink">{t("days.otherWeek")}</summary><div className="pt-1"><DateParts id="wb-hasta" legend={t("days.untilLegend")} value={end ?? ""} disabled={locked} onChange={v => { if (!v) return; stopCareAudio(); setPeriodEnd(v); setChecks(null) }} /></div></details>
    {checks.items.length > 0 && read(t("days.listen"), [t("days.listenSummary", { from: String(checks.from), to: String(checks.to), count: checks.items.length }), ...checks.items.flatMap(e => wellbeingSections(t, screen, e).flatMap(s => s.lines))])}
    <Note>{t("days.note")}</Note>
  </Card>
  const noteDraft = draft?.kind === "note" ? draft : null
  const [shown, setShown] = useState(3)
  // i18n-ignore: «label» de Card es el id de aria-labelledby, no texto
  const notesBlock = <Card label="wb-notas" className="space-y-3">
    <CardTitle id="wb-notas" icon={Lock} extra={<span className="cuidado-tag bg-care-green-soft text-care-green-ink">{t("notes.onlyYou")}</span>}>{t("notes.title")}</CardTitle>
    <p className="text-care-muted">{t("notes.intro")}</p>
    {!context.zone ? <p className="text-[0.9375rem]">{t.rich("notes.needZone", { link: chunks => <Link className="cuidado-link" href="/cuidado/bienestar">{chunks}</Link> })}</p>
      : !noteDraft ? <button type="button" className={`cuidado-btn ${btnSm}`} disabled={locked || Boolean(draft)} onClick={() => begin("note")}><Plus className="h-5 w-5" aria-hidden="true" />{t("notes.new")}</button>
      : <section ref={editor} tabIndex={-1} aria-label={t("notes.editing")} className="space-y-4 rounded-2xl bg-care-bg2 p-4 focus:outline-none">
        <h3 className="font-medium">{noteDraft.version ? t("notes.correct") : t("notes.new")}</h3>
        <fieldset disabled={locked} className="space-y-4">
          <div><label className="cuidado-label" htmlFor="wb-nota">{t("notes.label")}</label><textarea id="wb-nota" className={field} value={noteDraft.text} maxLength={4000} rows={5} onChange={e => updateDraft({ text: e.target.value })} placeholder={t("notes.placeholder")} /><p className="cuidado-hint mt-1.5">{t("notes.counter", { count: noteDraft.text.length })}</p></div>
          {!noteDraft.version && noteExtra?.(locked)}
          {read(t("notes.listenDraft"), [noteDraft.text || t("notes.emptyDraft")])}
        </fieldset>
        {editorTail}
      </section>}
    {notes && notes.items.length > 0 && <ul className="divide-y divide-care-line">{notes.items.slice(0, noteTrail.length || noteCursor ? notes.items.length : shown).map(e => <li key={e.id} className="space-y-1 py-3">
      <p className="text-[0.9375rem] text-care-muted">{t("notes.written", { day: dayName(e.day), version: e.version })}</p>
      <p className="care-literal whitespace-pre-wrap">{"text" in e.content ? e.content.text : ""}</p>
      {noteAside?.(e)}
      <button type="button" className={`${btnG} -ml-3`} disabled={locked || Boolean(draft)} onClick={() => void openEntry(e)}>{t("notes.open")}<span className="sr-only"> {t("notes.openDay", { day: dayName(e.day) })}</span></button>
    </li>)}</ul>}
    {notes && !notes.items.length && !loading && !loadError && <p className="text-care-muted">{t("notes.empty")}</p>}
    <div className="flex flex-wrap gap-2">{!noteTrail.length && !noteCursor && notes && notes.items.length > shown && <button type="button" className={btnG} onClick={() => setShown(notes.items.length)}>{t("notes.showAll", { count: notes.items.length })}</button>}{noteTrail.length > 0 && <button type="button" className={btnG} disabled={locked} onClick={() => { setNoteCursor(noteTrail[noteTrail.length - 1]); setNoteTrail(trail => trail.slice(0, -1)); setNotes(null) }}>{t("notes.newer")}</button>}{notes?.next && <button type="button" className={btnG} disabled={locked} onClick={() => { setNoteTrail(trail => [...trail, noteCursor]); setNoteCursor(notes.next); setNotes(null) }}>{t("notes.older")}</button>}</div>
    {detail?.entry.kind === "note" && detailCard}
  </Card>
  // i18n-ignore: «label» de Card es el id de aria-labelledby, no texto
  const localeCard = <Card label="wb-idioma" className="space-y-3">
    <CardTitle id="wb-idioma" icon={Globe}>{t("voice.title")}</CardTitle>
    {/* Con la interfaz en inglés la voz usa el inglés: la variante del español no aplica (mismo texto que la asistencia). */}
    {locale === "en-US" ? <p className="text-[0.9375rem]">{tAssist("provider.settings.followsApp")}</p> : <>
    <select aria-label={t("voice.title")} className={field} value={variant} disabled={locked} onChange={async e => {
      stopCareAudio()
      const value = careVariantSchema.parse(e.target.value)
      // Account preference only; never includes personal text or a circle.
      try {
        await io("", { locale: value }, "PUT")
        await reloadContext()
      } catch { onDenied() }
    }}><option value="es-AR">{t("voice.esAR")}</option><option value="es-MX">{t("voice.esMX")}</option><option value="es-ES">{t("voice.esES")}</option></select>
    <p className="text-[0.9375rem] text-care-muted">{t("voice.hint")}</p></>}
  </Card>
  const reviewDialog = <Dialog open={Boolean(review) && enabled} onOpenChange={open => { if (!open) { stopCareAudio(); setReview(null) } }}><DialogContent className="cuidado-dialog" onCloseAutoFocus={e => { e.preventDefault(); reviewTrigger.current?.focus() }}><DialogTitle className="cuidado-title text-[1.375rem]">{review?.action === "delete" ? t("review.deleteTitle") : t("review.title")}</DialogTitle><DialogDescription className="text-care-muted">{t("panel.privacy")} {t("review.closeNotSaved")}</DialogDescription>
    <div className="space-y-2">{reviewLines.map((line, i) => <p className="care-literal" key={i}>{line}</p>)}</div>{read(t("review.listen"), reviewLines)}
    <DialogFooter className="flex flex-col-reverse gap-2 sm:flex-row"><button type="button" className="cuidado-btn-outline" disabled={busy} onClick={() => { stopCareAudio(); setReview(null) }}>{t("review.back")}</button><button type="button" className="cuidado-btn" disabled={busy || Boolean(pending)} onClick={() => review && void send(review)}>{busy ? t("review.checking") : review?.action === "delete" ? t("review.confirmDelete") : t("review.confirmSave")}</button></DialogFooter>
  </DialogContent></Dialog>
  if (mode === "ajustes") return <>{status}{zoneCard(false)}{localeCard}<Note icon={Lock}>{t("panel.privacy")}</Note>{reviewDialog}</>
  if (mode === "notas") return <>{status}{notesBlock}{reviewDialog}</>
  return <>
    {status}
    {!context.zone && zoneCard(true)}
    {context.zone && <>
      {loading && !checks && <p role="status" className="text-care-muted">{t("panel.loading")}</p>}
      {savedToday}
      {checkinForm}
      {detail?.entry.kind === "checkin" && detailCard}
      {days}
    </>}
    {reviewDialog}
  </>
}
