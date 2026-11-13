"use client"
import { useEffect, useRef, useState } from "react"
import { useLocale, useTranslations } from "next-intl"
import { AlertTriangle, Check, CircleHelp, Eye, FileText, History, Pencil, Sparkles, Thermometer, Trash2, type LucideIcon } from "lucide-react"
import { emptyNews, type CareNews, type NewsCommand, type NewsContent, type NewsDetail } from "@/lib/care/news"
import type { CareInstruction, InstructionsT } from "@/lib/care/instructions"
import { dayInZone, shiftDay } from "@/lib/care/follow-up"
import { careDateTime } from "@/lib/care/datetime"
import type { AppLocale } from "@/lib/i18n/config"
import { capitalize, formatDateTime, formatDay } from "@/lib/i18n/format"
import type { Translator } from "@/lib/i18n/types"
import { instructionTitle } from "../instruction-summary"
import { CareRequestError } from "../use-care-io"
import { useToast } from "../proto/shell"
import { SHORT_TIME, type NewsState } from "../proto/news"
import type { CircleItemsState } from "../proto/items"
import { Card, CardTitle, Choices, DateParts, Dl, ErrorBox, ModeToggle, Note, Tag, btnSm } from "./ui"

// Observaciones del Diario (CU-04, mockup 19): tipo con ícono y texto, carga en dos pasos y detalle con
// corregir, resolver y retirar. La familia declara; nada de esto es una confirmación médica.

export type Category = NewsContent["category"]
type ObsT = Translator<"careSummaries.observations">
// Rótulos en messages (careSummaries.observations.categories.<clave>.label|plural).
export const CATEGORIES: { key: Category; icon: LucideIcon; tone: "rose" | "amber" | "green" | "purple" | "neutral" }[] = [
  { key: "symptom", icon: Thermometer, tone: "rose" },
  { key: "behavior", icon: Eye, tone: "amber" },
  { key: "difficulty", icon: AlertTriangle, tone: "amber" },
  { key: "positive", icon: Sparkles, tone: "green" },
  { key: "question", icon: CircleHelp, tone: "purple" },
  { key: "general", icon: FileText, tone: "neutral" },
]
export const categoryLabel = (t: ObsT, key: Category) => t(`categories.${key}.label`)
export const categoryPlural = (t: ObsT, key: Category) => t(`categories.${key}.plural`)
/** Indicación por su texto: la recibida si es general, el título si es medicación. */
export const instructionName = (i: CareInstruction, ti: InstructionsT) => (i.current.content.kind === "general" && i.current.content.receivedText ? i.current.content.receivedText : instructionTitle(i.current.content, ti))
export const category = (key: Category) => CATEGORIES.find((c) => c.key === key) ?? CATEGORIES[CATEGORIES.length - 1]

// Nivel de un síntoma (setNivel del prototipo): se guarda aparte, como complemento de la observación.
// El nivel se guarda como código en español (leve, moderado…) y se muestra con levels.<código>.
export type Nivel = "leve" | "moderado" | "grave" | "bien"
export const NIVELES: Nivel[] = ["leve", "moderado", "grave", "bien"]
export const nivelOf = (niveles: CircleItemsState | null, id: string) => niveles?.items?.find((i) => i.data.newsId === id)?.data.nivel as Nivel | undefined

export function ObsTag({ n, nivel }: { n: CareNews; nivel?: Nivel }) {
  const t = useTranslations("careSummaries.observations")
  const c = n.current.content
  const cat = category(c.category)
  const extra = c.category === "question" ? t(c.questionState === "resolved" ? "tag.resolved" : "tag.pending") : c.category === "symptom" && nivel ? t(`levelsInline.${nivel}`) : ""
  return (
    <Tag tone={cat.tone} icon={cat.icon}>
      {categoryLabel(t, c.category)}
      {extra ? ` · ${extra}` : ""}
    </Tag>
  )
}

// Día de la semana con número: «Martes 20» en español; en inglés con mes, «Tuesday, Oct 20».
const WEEKDAY_DAY: Record<AppLocale, Intl.DateTimeFormatOptions> = {
  "es-AR": { weekday: "long", day: "numeric" },
  "en-US": { weekday: "long", month: "short", day: "numeric" },
}
const relative = (day: string, today: string, t: ObsT, locale: AppLocale) => {
  if (day === today) return t("relative.today")
  if (day === shiftDay(today, -1)) return t("relative.yesterday")
  return capitalize(locale, formatDateTime(locale, new Date(day + "T12:00:00"), WEEKDAY_DAY[locale]))
}
/** «Hoy · 18:40», «Martes 20 · solo el día» o «Ayer · fecha del hecho desconocida». */
export function obsWhen(n: CareNews, today: string, t: ObsT, locale: AppLocale) {
  const c = n.current.content
  const loaded = relative(n.creator.at.slice(0, 10), today, t, locale)
  if (c.precision === "unknown") return t("when.unknown", { loaded })
  if (c.precision === "day" && c.date) return t("when.day", { day: relative(c.date, today, t, locale) })
  const at = new Date(c.at ?? n.creator.at)
  return `${relative(at.toLocaleDateString("en-CA"), today, t, locale)} · ${formatDateTime(locale, at, SHORT_TIME[locale])}`
}

const NEWS_ZONE = "America/Argentina/Tucuman"
type When = "today" | "yesterday" | "other" | "unknown"
const WHEN: When[] = ["today", "yesterday", "other", "unknown"]
function whenOf(c: NewsContent | undefined, today: string): When {
  if (!c) return "today"
  if (c.precision === "unknown") return "unknown"
  if (c.date === today) return "today"
  if (c.date === shiftDay(today, -1)) return "yesterday"
  return "other"
}

/** Nueva observación o corrección (con `initial`): completar, revisar y confirmar. */
export function ObservationForm({ news, instructions, niveles, initial, fixed, onDone, onCancel }: { news: NewsState; instructions: CareInstruction[] | null; niveles?: CircleItemsState | null; initial?: CareNews; fixed?: Category; onDone: () => void; onCancel: () => void }) {
  const t = useTranslations("careSummaries.observations"),
    ti = useTranslations("careInstructions"),
    locale = useLocale()
  const toast = useToast()
  const today = dayInZone(NEWS_ZONE)
  const start = initial?.current.content
  const [cat, setCat] = useState<Category | null>(start?.category ?? fixed ?? null)
  const [text, setText] = useState(start?.text ?? "")
  const [when, setWhen] = useState<When>(whenOf(start, today))
  const [other, setOther] = useState(start?.precision === "day" && start.date && whenOf(start, today) === "other" ? start.date : "")
  const [related, setRelated] = useState(start?.instructionId ?? "")
  const [nivel, setNivel] = useState<Nivel>("bien")
  const [reason, setReason] = useState("")
  const [review, setReview] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [pending, setPending] = useState<NewsCommand | null>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    field.current?.focus()
  }, [])
  const isQuestion = cat === "question"
  const active = (instructions ?? []).filter((i) => i.current.state === "active")
  const day = when === "today" ? today : when === "yesterday" ? shiftDay(today, -1) : when === "other" ? other : null
  const link = active.find((i) => i.id === related)
  function prepare() {
    if (!cat) return setError(t("form.errors.category"))
    if (!text.trim()) {
      setError(t("form.errors.text"))
      field.current?.focus()
      return
    }
    if (initial && !reason.trim()) return setError(t("form.errors.reason"))
    if (!isQuestion && when === "other" && (!other || other > today)) return setError(t("form.errors.day"))
    setError("")
    setReview(true)
    requestAnimationFrame(() => heading.current?.focus())
  }
  function content(): NewsContent {
    return {
      ...(start ?? emptyNews()),
      category: cat!,
      text: text.trim(),
      ...(isQuestion || when === "unknown" ? { precision: "unknown" as const, date: null, at: null, zone: null } : { precision: "day" as const, date: day, at: null, zone: NEWS_ZONE }),
      questionState: isQuestion ? (start?.questionState ?? "pending") : null,
      instructionId: link ? link.id : null,
      sourceVersion: link ? link.current.version : null,
      scheduleId: null,
      key: null,
      occasionDate: null,
    }
  }
  async function save(command?: NewsCommand) {
    const cmd: NewsCommand = command ?? {
      operationId: crypto.randomUUID(),
      newsId: initial?.id ?? crypto.randomUUID(),
      expectedVersion: initial?.current.version ?? 0,
      action: initial ? "correct" : "create",
      content: content(),
      reason: initial ? reason.trim() : null,
    }
    setPending(cmd)
    setBusy(true)
    try {
      await news.send(cmd)
      if (niveles && !initial && cmd.content?.category === "symptom") await niveles.write(null, { newsId: cmd.newsId, nivel }).catch(() => toast(t("form.levelNotSaved"), "error"))
      setPending(null)
      toast(t(initial ? "form.corrected" : "form.saved"))
      await news.reload()
      onDone()
    } catch (e) {
      if (e instanceof CareRequestError && e.status >= 400 && e.status < 500) {
        setPending(null)
        setReview(false)
      }
      setError(e instanceof CareRequestError && e.status === 409 ? t("form.conflict") : e instanceof Error ? e.message : t("form.uncertain"))
    } finally {
      setBusy(false)
    }
  }
  const c = cat ? category(cat) : null
  if (review)
    return (
      <Card label="obs-rev" /* i18n-ignore: id de aria-labelledby, no se muestra */>
        <h2 id="obs-rev" ref={heading} tabIndex={-1} className="text-[1.0625rem] font-medium focus:outline-none">
          {t(initial ? "review.titleCorrection" : "review.title")}
        </h2>
        <div className="mt-3 space-y-2 rounded-2xl bg-care-purple-soft p-4">
          {c && cat && (
            <Tag tone={c.tone} icon={c.icon}>
              {categoryLabel(t, cat)}
              {cat === "symptom" && !initial ? ` · ${t(`levelsInline.${nivel}`)}` : ""}
            </Tag>
          )}
          <p className="care-literal">{text.trim()}</p>
          <p className="text-[0.9375rem]">
            {t("review.when", {
              when: isQuestion ? "question" : when === "unknown" || !day ? "unknown" : when,
              date: formatDay(locale, day),
              linked: link ? "yes" : "no",
              name: link ? instructionName(link, ti) : "",
            })}
          </p>
          {initial && <p className="text-[0.9375rem]">{t("review.reason", { reason: reason.trim() })}</p>}
        </div>
        <div className="mt-3 space-y-2">
          <Note>{t("review.shared")}</Note>
          {link && <Note>{t("review.linkNote")}</Note>}
        </div>
        {error && <p role="alert" className="mt-3 rounded-2xl bg-care-danger-soft p-3 text-[0.9375rem]">{error}</p>}
        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          {pending && error ? (
            <button type="button" className="cuidado-btn sm:flex-1" disabled={busy} onClick={() => void save(pending)}>
              {t("review.check")}
            </button>
          ) : (
            <button type="button" className="cuidado-btn sm:flex-1" disabled={busy} onClick={() => void save()}>
              <Check className="h-5 w-5" aria-hidden="true" />
              {t(busy ? "review.saving" : "review.confirm")}
            </button>
          )}
          <button type="button" className="cuidado-btn-outline" disabled={busy} onClick={() => setReview(false)}>
            {t("review.edit")}
          </button>
        </div>
      </Card>
    )
  return (
    <Card>
      <div className="space-y-5">
        <ModeToggle />
        {!fixed && !initial && (
          <Choices
            legend={t("form.categoryLegend")}
            name="obs-tipo"
            hint={t("form.categoryHint")}
            options={CATEGORIES.map((x) => [x.key, categoryLabel(t, x.key)] as const)}
            icons={Object.fromEntries(CATEGORIES.map((x) => [x.key, x.icon]))}
            value={cat}
            allowNone={false}
            onChange={(v) => setCat(v as Category)}
          />
        )}
        <div>
          <label className="cuidado-label" htmlFor="obs-texto">
            {t(isQuestion ? "form.questionLabel" : "form.textLabel")}
          </label>
          <textarea ref={field} id="obs-texto" className="cuidado-field" rows={4} maxLength={4000} value={text} placeholder={t("form.placeholder")} onChange={(e) => setText(e.target.value)} />
        </div>
        {cat === "symptom" && !initial && niveles && <Choices legend={t("form.levelLegend")} name="obs-nivel" options={NIVELES.map((v) => [v, t(`levels.${v}`)] as const)} value={nivel} allowNone={false} onChange={(v) => setNivel(v as Nivel)} />}
        {!isQuestion && (
          <div className="space-y-3">
            <Choices legend={t("form.whenLegend")} name="obs-cuando" options={WHEN.map((v) => [v, t(`form.whenOptions.${v}`)] as const)} value={when} allowNone={false} onChange={(v) => setWhen(v as When)} />
            {when === "other" && <DateParts id="obs-dia" legend={t("form.dayLegend")} value={other} onChange={setOther} />}
          </div>
        )}
        {active.length > 0 && (
          <Choices
            legend={t("form.relatedLegend")}
            name="obs-rel"
            options={[["", t("none")] as const, ...active.map((i) => [i.id, instructionName(i, ti).slice(0, 60)] as const)]}
            value={related}
            allowNone={false}
            onChange={(v) => setRelated(v ?? "")}
          />
        )}
        {initial && (
          <div>
            <label className="cuidado-label" htmlFor="obs-motivo">
              {t("form.reasonLabel")}
            </label>
            <textarea id="obs-motivo" className="cuidado-field" rows={2} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} />
          </div>
        )}
        {error && (
          <p role="alert" className="rounded-2xl bg-care-danger-soft p-3 text-[0.9375rem]">
            {error}
          </p>
        )}
        <div className="flex flex-col gap-2 sm:flex-row">
          <button type="button" className="cuidado-btn sm:flex-1" onClick={prepare}>
            {t("form.review")}
          </button>
          <button type="button" className="cuidado-btn-outline" onClick={onCancel}>
            {t("cancel")}
          </button>
        </div>
      </div>
    </Card>
  )
}

/** Detalle de una observación: datos, acciones e historia de versiones. */
export function ObservationDetail({ n, news, instructions, niveles, onBack }: { n: CareNews; news: NewsState; instructions: CareInstruction[] | null; niveles: CircleItemsState | null; onBack: () => void }) {
  const t = useTranslations("careSummaries.observations"),
    ti = useTranslations("careInstructions"),
    locale = useLocale()
  const toast = useToast()
  const [detail, setDetail] = useState<NewsDetail | null>(null)
  const [error, setError] = useState("")
  const [mode, setMode] = useState<"correct" | "resolve" | "withdraw" | null>(null)
  const [reason, setReason] = useState("")
  const reasonField = useRef<HTMLTextAreaElement>(null)
  // Retirar pide un motivo: el foco va a ese campo.
  useEffect(() => {
    if (mode === "withdraw") reasonField.current?.focus()
  }, [mode])
  const [busy, setBusy] = useState(false)
  const c = n.current.content
  const { read } = news
  useEffect(() => {
    let live = true
    read(n.id)
      .then((d) => live && (setDetail(d), setError("")))
      .catch((e) => live && setError((e as Error).message))
    return () => {
      live = false
    }
  }, [n.id, n.current.version, read])
  async function send(command: NewsCommand, done: string) {
    setBusy(true)
    try {
      await news.send(command)
      toast(done)
      setMode(null)
      setReason("")
      await news.reload()
      if (command.action === "withdraw") onBack()
    } catch (e) {
      setError(e instanceof CareRequestError && e.status === 409 ? t("detail.conflict") : (e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const base = { operationId: crypto.randomUUID(), newsId: n.id, expectedVersion: n.current.version }
  const resolved = c.questionState === "resolved"
  const rel = c.instructionId ? instructions?.find((i) => i.id === c.instructionId) : null
  const fact = c.precision === "unknown" ? t("detail.unknownDate") : c.precision === "day" ? t("detail.dayOnly", { date: formatDay(locale, c.date) }) : careDateTime(c.at, c.zone ?? undefined, locale)
  if (mode === "correct") return <ObservationForm news={news} instructions={instructions} initial={n} onDone={() => setMode(null)} onCancel={() => setMode(null)} />
  return (
    <>
      <Card>
        <div className="flex flex-wrap gap-2">
          <ObsTag n={n} nivel={nivelOf(niveles, n.id)} />
        </div>
        <p className="care-literal mt-3 text-[1.125rem]">{c.text}</p>
        <div className="mt-4">
          <Dl
            rows={[
              [t("detail.factDate"), fact],
              [t("detail.addedBy"), `${n.creator.name} · ${careDateTime(n.creator.at, undefined, locale)}`],
              [t("detail.version"), String(n.current.version)],
              [t("detail.related"), rel ? instructionName(rel, ti) : c.instructionId ? t("detail.anInstruction") : t("none")],
            ]}
          />
        </div>
        {error && <ErrorBox>{error}</ErrorBox>}
        {mode === null && (
          <div className="mt-5 flex flex-wrap gap-2 border-t border-care-line pt-4">
            <button type="button" className={`cuidado-btn-outline ${btnSm}`} onClick={() => setMode("correct")}>
              <Pencil className="h-5 w-5" aria-hidden="true" />
              {t("detail.correct")}
            </button>
            {c.category === "question" && (
              <button type="button" className={`cuidado-btn-outline ${btnSm}`} onClick={() => setMode("resolve")}>
                <Check className="h-5 w-5" aria-hidden="true" />
                {t(resolved ? "detail.markPending" : "detail.markResolved")}
              </button>
            )}
            <button type="button" className={`cuidado-btn-ghost ${btnSm} !text-care-danger-ink`} onClick={() => setMode("withdraw")}>
              <Trash2 className="h-5 w-5" aria-hidden="true" />
              {t("detail.withdraw")}
            </button>
          </div>
        )}
        {mode === "resolve" && (
          <div role="group" aria-label={t("detail.questionGroup")} className="mt-4 space-y-3 rounded-2xl bg-care-purple-soft p-4">
            <p>{t(resolved ? "detail.askPending" : "detail.askResolved")}</p>
            <div className="flex flex-wrap gap-2">
              {/* El motivo queda guardado en el idioma de quien lo declara, como un texto escrito por esa persona. */}
              <button type="button" className={`cuidado-btn ${btnSm}`} disabled={busy} onClick={() => void send({ ...base, action: "correct", content: { ...c, questionState: resolved ? "pending" : "resolved" }, reason: t(resolved ? "detail.reasonPending" : "detail.reasonResolved") }, t(resolved ? "detail.toastPending" : "detail.toastResolved"))}>
                {t("detail.confirm")}
              </button>
              <button type="button" className={`cuidado-btn-outline ${btnSm}`} disabled={busy} onClick={() => setMode(null)}>
                {t("cancel")}
              </button>
            </div>
          </div>
        )}
        {mode === "withdraw" && (
          <div role="group" aria-label={t("detail.withdrawGroup")} className="mt-4 space-y-3 rounded-2xl bg-care-danger-soft p-4">
            <div>
              <label className="cuidado-label" htmlFor="obs-retiro">
                {t("detail.withdrawReason")}
              </label>
              <textarea ref={reasonField} id="obs-retiro" className="cuidado-field" rows={2} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} />
            </div>
            <p className="text-[0.9375rem]">{t("detail.withdrawEffect")}</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={`cuidado-btn ${btnSm}`} disabled={busy || !reason.trim()} onClick={() => void send({ ...base, action: "withdraw", content: null, reason: reason.trim() }, t("detail.toastWithdrawn"))}>
                {t("detail.confirmWithdraw")}
              </button>
              <button type="button" className={`cuidado-btn-outline ${btnSm}`} disabled={busy} onClick={() => setMode(null)}>
                {t("cancel")}
              </button>
            </div>
          </div>
        )}
        <div className="mt-3">
          <Note>{t("detail.resolvedNote")}</Note>
        </div>
      </Card>
      <Card label="obs-hist" /* i18n-ignore: id de aria-labelledby, no se muestra */>
        <CardTitle id="obs-hist" icon={History}>
          {t("detail.history")}
        </CardTitle>
        {!detail && !error && <div className="cuidado-skel mt-3 h-12" aria-hidden="true" />}
        {detail && (
          <ol className="mt-3 space-y-3">
            {detail.history.map((r) => (
              <li key={r.version} className="flex items-start gap-3">
                <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-care-purple" aria-hidden="true" />
                <span className="min-w-0">
                  <span className="block font-medium">
                    {t("detail.historyVersion", {
                      version: r.version,
                      withdrawn: r.withdrawn ? "yes" : "no",
                      reason: r.reason ?? "",
                      category: categoryLabel(t, r.content.category),
                      question: r.content.questionState ?? "none",
                    })}
                  </span>
                  <span className="block text-[0.9375rem] text-care-muted">
                    {r.author.name} · {careDateTime(r.author.at, undefined, locale)}
                  </span>
                  {!r.withdrawn && <span className="care-literal block text-[0.9375rem]">{r.content.text}</span>}
                </span>
              </li>
            ))}
          </ol>
        )}
        <div className="mt-3">
          <Note>{t("detail.historyNote")}</Note>
        </div>
      </Card>
    </>
  )
}
