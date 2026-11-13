"use client"
import { useEffect, useState, type ReactNode } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { useLocale, useTranslations } from "next-intl"
import { Activity, ArrowRight, BarChart3, CalendarDays, Check, ClipboardCheck, Info, LogOut, SlidersHorizontal, Users } from "lucide-react"
import { Button } from "@/components/ui/button"
import { NativeSelect } from "@/components/ui/native-select"
import { DayInput, isCompleteDay } from "@/components/ui/day-input"
import { EmptyState } from "@/components/ui/empty-state"
import { PriorityBadge } from "@/components/ui/priority-badge"
import { Skeleton } from "@/components/ui/skeleton"
import { PopulationPreferences } from "./population-preferences"
import { MetricsPeriodError, metricsPeriod, metricsSchema, shiftDay, type ClinicalMetrics, type MetricBlock } from "@/lib/metrics/clinical"
import { useViewCache } from "@/components/patients/list-memory"
import { peekView, readView } from "@/lib/view-cache"
import { metricsRequest, type MetricsRequest } from "@/lib/metrics/cache"
import { PRIORITY_LEVELS } from "@/lib/ui-priority"
import type { Priority } from "@/lib/voice/contracts"
import { cn } from "@/lib/utils"
import { periodWords } from "@/lib/metrics/period-words"
import { diagnosisLabel, storedLabel } from "@/lib/metrics/labels"
import { useFormat } from "@/lib/i18n/use-format"
import type { Translator } from "@/lib/i18n/types"

type T = Translator<"metrics">
// Rótulos y claves tal como los guarda la base (metrics_block): se comparan sin traducir.
// i18n-ignore: valores guardados por la base, no texto de pantalla
const MISSING = ["unknown", "Anónima", "Sin informar", "No informada", "No informado", "Sin especificar"]
// i18n-ignore: claves guardadas por la base (metrics_block, bloque edad)
const AGE_KEYS = ["0–17 años", "18–29 años", "30–44 años", "45–59 años", "60–74 años", "75 años o más", "No informada"]
// i18n-ignore: claves guardadas por la base (metrics_block, bloques seguimientos y cobertura)
const FOLLOW_UP_KEYS = ["Indicado", "No requerido", "Sin informar"], COVERAGE_KEYS = ["Con cobertura", "Sin cobertura", "No informada"]
// Clases completas para que Tailwind las genere; la 3 lleva borde para contrastar con el fondo claro.
const PRIORITY_BAR: Record<string, string> = {
  "1": "bg-priority-1",
  "2": "bg-priority-2",
  "3": "bg-priority-3 shadow-[inset_0_0_0_1px_var(--priority-3-ink)]",
  "4": "bg-priority-4",
  "5": "bg-priority-5",
}
/** Color de la barra: prioridad con su token, faltantes en neutro y el resto en la marca. */
function barColor(block: MetricBlock, key: string, state: string) {
  if (MISSING.includes(key)) return "bg-neutral"
  if (block === "triage") return PRIORITY_BAR[key] ?? "bg-neutral"
  if (block === "diagnosticos") return state === "confirmado" ? "bg-ok" : "bg-brand"
  return "bg-brand"
}
/** Porcentaje con un decimal en el idioma de la pantalla («33,3 %», «33.3%»), o «—» sin base. */
function usePercent() {
  const t = useTranslations("metrics"),
    format = useFormat()
  return (n: number, base: number) => (base ? t("percent", { value: format.number((100 * n) / base, { maximumFractionDigits: 1 }) }) : "—")
}
function useMetric({ key, url }: MetricsRequest) {
  const cache = useViewCache()
  const [data, setData] = useState<ClinicalMetrics | null>(() => peekView(cache, key) ?? null),
    [error, setError] = useState(false),
    [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    readView(
      cache,
      key,
      async () => {
        const response = await fetch(url, {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]),
          cache: "no-store",
        })
        if (!response.ok) throw Error()
        return metricsSchema.parse(await response.json())
      },
      controller.signal,
    )
      .then((result) => {
        if (controller.signal.aborted) return
        setData(result)
        setError(false)
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true)
      })
    return () => controller.abort()
  }, [cache, key, url, attempt])
  return {
    data,
    error,
    retry: () => {
      cache.delete(key)
      setError(false)
      setData(null)
      setAttempt((a) => a + 1)
    },
  }
}
function RecordsLink({ block, query, state, rowKey, children, className }: { block: string; query: string; state: string; rowKey?: string; children: ReactNode; className?: string }) {
  const params = new URLSearchParams(query)
  params.set("block", block)
  params.set("state", state)
  if (rowKey) params.set("key", rowKey)
  return (
    <Link className={cn("inline-flex min-h-11 items-center gap-1.5 text-body-sm font-semibold text-brand-ink hover:underline", className)} href={`/metrics/records?${params}`}>
      {children}
    </Link>
  )
}
function Row({ label, count, base, color, href }: { label: ReactNode; count: number; base: number; color: string; href?: (children: ReactNode) => ReactNode }) {
  const percent = usePercent()
  const text = <span className={cn("inline-flex min-h-11 min-w-0 items-center gap-2 break-words", !count && "text-ink-muted")}>{label}</span>
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 sm:grid-cols-[minmax(0,13rem)_minmax(0,1fr)_5rem]">
      <div className="min-w-0 text-body-sm">{href && count ? href(label) : text}</div>
      <div className="col-span-2 row-start-2 h-2.5 overflow-hidden rounded-full bg-surface-muted sm:col-span-1 sm:col-start-2 sm:row-start-1" aria-hidden="true">
        <div className={cn("h-full rounded-full", color)} style={{ width: `${base ? (100 * count) / base : 0}%` }} />
      </div>
      <p className={cn("text-right text-body-sm tabular-nums", count ? "font-semibold" : "text-ink-muted")}>
        {count} · {percent(count, base)}
      </p>
    </li>
  )
}
function Bars({ data, block, query, state }: { data: ClinicalMetrics; block: MetricBlock; query: string; state: string }) {
  const t = useTranslations("metrics")
  const locale = useLocale()
  const [showAll, setShowAll] = useState(false)
  let rows = [...data.rows]
  const fixed = (keys: string[]) => keys.map((key) => rows.find((r) => r.key === key) ?? { key, label: key, count: 0 })
  if (block === "triage") rows = fixed(PRIORITY_LEVELS.map(String))
  if (block === "edad") rows = fixed(AGE_KEYS)
  if (block === "seguimientos") rows = fixed(FOLLOW_UP_KEYS)
  if (block === "cobertura") rows = fixed(COVERAGE_KEYS)
  const limit = block === "edad" ? 7 : 5
  const shown = showAll ? rows : rows.slice(0, limit)
  const drillable = ["diagnosticos", "triage", "derivaciones"].includes(block)
  return (
    <div className="space-y-2">
      <ul className="space-y-1" aria-label={t(`blocks.${block}`)}>
        {shown.map((r) => (
          <Row
            key={r.key}
            count={r.count}
            base={data.base}
            color={barColor(block, r.key, state)}
            label={block === "triage" ? <PriorityBadge level={Number(r.key) as Priority} /> : block === "diagnosticos" ? diagnosisLabel(r.label, t) : storedLabel(r.label, t, locale)}
            href={
              drillable
                ? (label) => (
                    <RecordsLink block={block} query={query} state={state} rowKey={r.key} className="text-ink hover:text-brand-ink">
                      {label}
                    </RecordsLink>
                  )
                : undefined
            }
          />
        ))}
        {block === "triage" && (
          <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 sm:grid-cols-[minmax(0,13rem)_minmax(0,1fr)_5rem]">
            <span className={cn("inline-flex min-h-11 items-center text-body-sm", !data.unclassified && "text-ink-muted")}>
              <PriorityBadge level={null} />
            </span>
            <p className="col-span-1 hidden text-body-sm text-ink-muted sm:block">{t("block.countedApart")}</p>
            <p className={cn("text-right text-body-sm tabular-nums", data.unclassified ? "font-semibold" : "text-ink-muted")}>{data.unclassified}</p>
          </li>
        )}
      </ul>
      {!data.base && (block !== "triage" || !data.unclassified) && (
        <p className="flex items-center gap-2 rounded-control bg-surface-muted p-3 text-body-sm text-ink-muted">
          <Info className="size-4 shrink-0" aria-hidden="true" />
          {data.total ? t("block.noDistribution") : t("block.noConfirmed")}
        </p>
      )}
      {rows.length > limit && (
        <Button variant="ghost" tone="brand" className="-ml-3" onClick={() => setShowAll(!showAll)} aria-expanded={showAll}>
          {showAll ? t("block.showLess") : t("block.showAll", { count: rows.length })}
        </Button>
      )}
    </div>
  )
}
const LINKED = ["triage", "diagnosticos", "seguimientos", "derivaciones"] as const
type LinkedBlock = (typeof LINKED)[number]
const isLinked = (block: MetricBlock): block is LinkedBlock => (LINKED as readonly string[]).includes(block)
function how(block: MetricBlock, data: ClinicalMetrics, state: string, t: T): ReactNode[] {
  if (block === "diagnosticos")
    return [
      t("how.diagnosticosRows"),
      t("how.diagnosticosResults", { compatible: data.compatible, total: data.total, diagnosed: data.diagnosed, empty: data.emptyDiagnoses, unavailable: data.unavailable }),
      t("how.diagnosticosAnonymous", { anonymous: data.anonymous, state }),
    ]
  if (block === "triage") return [t("how.triageRows"), t("how.triageScope"), t("how.triageInsufficient", { unavailable: data.unavailable })]
  if (block === "seguimientos")
    return [t("how.seguimientosDates"), ...(data.incomplete > 0 ? [t("how.seguimientosIncomplete", { incomplete: data.incomplete })] : [])]
  if (block === "derivaciones") return [t("how.derivacionesAccepted"), t("how.derivacionesCategories")]
  return [t("how.patients", { anonymous: data.anonymous })]
}
function baseNote(block: MetricBlock, data: ClinicalMetrics, state: string, t: T) {
  if (block === "diagnosticos") return t("base.diagnosticos", { base: data.base, state })
  if (block === "triage") return t("base.triage", { base: data.base, unclassified: data.unclassified })
  if (["edad", "cobertura", "genero"].includes(block)) return t("base.patients", { base: data.base })
  return t("base.consultations", { base: data.base })
}
function BlockSkeleton({ block, nested }: { block: MetricBlock; nested?: boolean }) {
  const t = useTranslations("metrics")
  return (
    <section aria-busy="true" aria-label={t(`blocks.${block}`)} className={cn("space-y-4", !nested && "rounded-card border border-line bg-surface p-5 shadow-card")}>
      <Skeleton className="h-6 w-1/2" />
      <div className="space-y-3">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-4 w-full" />
        ))}
      </div>
      <p role="status" className="sr-only">
        {t("block.loading", { block: t(`blocks.${block}`) })}
      </p>
    </section>
  )
}
function Metric({
  request,
  block,
  query,
  state,
  setState,
  onData,
}: {
  block: MetricBlock
  query: string
  state: string
  setState: (s: string) => void
  request: MetricsRequest
  onData?: (emptyKey: string) => void
}) {
  const t = useTranslations("metrics"),
    percent = usePercent()
  const { data, error, retry } = useMetric(request)
  useEffect(() => {
    if (data) onData?.(data.total === 0 ? request.key : "")
  }, [data, onData, request.key])
  const nested = ["edad", "cobertura", "genero"].includes(block)
  if (error)
    return (
      <section className={cn("space-y-3", !nested && "rounded-card border border-line bg-surface p-5 shadow-card")}>
        <h2 className="text-section">{t(`blocks.${block}`)}</h2>
        <p role="alert" className="text-body-sm">
          {t("errors.block")}
        </p>
        <Button variant="outline" onClick={retry}>
          {t("retry")}
        </Button>
      </section>
    )
  if (!data) return block === "cohorte" ? <BlockSkeleton block={block} /> : <BlockSkeleton block={block} nested={nested} />
  if (block === "cohorte") {
    const cards = [
      { title: t("cohort.patients"), value: data.patients, note: t("cohort.patientsNote"), Icon: Users },
      { title: t("cohort.total"), value: data.total, note: t("cohort.totalNote"), Icon: ClipboardCheck },
      { title: t("cohort.followUp"), value: data.followUp, note: t("cohort.shareNote", { percent: percent(data.followUp, data.total), total: data.total }), Icon: CalendarDays },
      { title: t("cohort.referrals"), value: data.referrals, note: t("cohort.shareNote", { percent: percent(data.referrals, data.total), total: data.total }), Icon: LogOut },
    ]
    return (
      <div className="space-y-2">
        <ul className="grid grid-cols-2 gap-3 xl:grid-cols-4" aria-label={t("blocks.cohorte")}>
          {cards.map(({ title, value, note, Icon }) => (
            <li key={title} className="flex items-start gap-3 rounded-card border border-line bg-surface p-4 shadow-card">
              <span className="hidden size-10 shrink-0 place-items-center rounded-full bg-brand-soft text-brand-ink sm:grid" aria-hidden="true">
                <Icon className="size-5" />
              </span>
              <div className="min-w-0">
                <p className="text-title-sm font-bold tabular-nums">{value}</p>
                <h2 className="text-body-sm font-semibold">{title}</h2>
                <p className="text-meta text-ink-muted">{note}</p>
              </div>
            </li>
          ))}
        </ul>
        <p className="text-body-sm text-ink-muted">{t("cohort.note", { anonymous: data.anonymous, pending: data.pendingReferrals })}</p>
      </div>
    )
  }
  const id = `metrica-${block}`
  const Heading = nested ? "h3" : "h2"
  return (
    <section aria-labelledby={id} className={cn("flex min-w-0 flex-col gap-4", !nested && "rounded-card border border-line bg-surface p-5 shadow-card")}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-0.5">
          <Heading id={id} className={nested ? "text-block" : "text-section"}>
            {t(`blocks.${block}`)}
          </Heading>
          <p className="text-body-sm text-ink-muted">{t(`subtitles.${block}`)}</p>
        </div>
        {block === "diagnosticos" && (
          <div role="group" aria-label={t("block.diagnosisState")} className="inline-flex rounded-control border border-line bg-surface-muted p-1">
            {(["confirmado", "provisional"] as const).map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={state === s}
                onClick={() => setState(s)}
                className={cn(
                  "inline-flex min-h-9 items-center gap-1.5 rounded-md px-3 text-body-sm font-semibold",
                  state === s ? "bg-surface text-ink shadow-card" : "text-ink-muted hover:text-ink",
                )}
              >
                {state === s && <Check className="size-4 text-ok" aria-hidden="true" />}
                {s === "confirmado" ? t("block.confirmed") : t("block.provisional")}
              </button>
            ))}
          </div>
        )}
      </div>
      <Bars data={data} block={block} query={query} state={state} />
      <div className="space-y-1 border-t border-line pt-3">
        <p className="text-body-sm text-ink-muted">{baseNote(block, data, state, t)}</p>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <details className="text-body-sm">
            <summary className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 font-semibold text-brand-ink">
              <Info className="size-4" aria-hidden="true" />
              {t("block.howCounted")}
            </summary>
            <ul className="mt-1 list-disc space-y-1 pl-5 text-ink-muted">
              {how(block, data, state, t).map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          </details>
          {isLinked(block) && (
            <RecordsLink block={block} query={query} state={state}>
              {t(`links.${block}`)}
              <ArrowRight className="size-4" aria-hidden="true" />
            </RecordsLink>
          )}
        </div>
      </div>
    </section>
  )
}
function CustomPeriod({ start, through, onApply }: { start: string; through: string; onApply: (start: string, through: string) => void }) {
  const [from, setFrom] = useState(start)
  const [until, setUntil] = useState(through)
  const t = useTranslations("metrics.custom")
  const ready = isCompleteDay(from) && isCompleteDay(until)
  return (
    <form
      className="flex flex-wrap items-end gap-4 rounded-card border border-line bg-surface p-4"
      onSubmit={(event) => {
        event.preventDefault()
        if (ready) onApply(from, until)
      }}
    >
      <fieldset className="space-y-1.5">
        <legend className="text-body-sm font-semibold">{t("from")}</legend>
        <DayInput id="metricas-desde" value={from} onChange={setFrom} />
      </fieldset>
      <fieldset className="space-y-1.5">
        <legend className="text-body-sm font-semibold">{t("through")}</legend>
        <DayInput id="metricas-hasta" value={until} onChange={setUntil} />
      </fieldset>
      <Button type="submit" disabled={!ready}>
        {t("apply")}
      </Button>
      <p className="w-full text-body-sm text-ink-muted">{t("inclusive")}</p>
    </form>
  )
}
export function MetricsDashboard({ enabled, preferenceError }: { enabled: readonly string[]; preferenceError: boolean }) {
  const t = useTranslations("metrics"),
    format = useFormat()
  const search = useSearchParams(),
    router = useRouter(),
    state = search.get("state") === "provisional" ? "provisional" : "confirmado"
  const query = search.toString()
  const [customizing, setCustomizing] = useState(false)
  let period: ReturnType<typeof metricsPeriod> | null = null,
    periodError = ""
  try {
    period = metricsPeriod(new URLSearchParams(query))
  } catch (e) {
    periodError = t(`period.errors.${e instanceof MetricsPeriodError ? e.code : "invalid"}`)
  }
  function changeState(s: string) {
    const p = new URLSearchParams(query)
    p.set("state", s)
    window.history.replaceState(null, "", `/metrics?${p}`)
  }
  const go = (params: string) => window.history.pushState(null, "", `/metrics?${params}`)
  // Sin consultas confirmadas en el período, un solo aviso reemplaza a los bloques en cero. Se decide con
  // la respuesta del bloque principal, sin pedidos adicionales.
  const cohortKey = period ? metricsRequest("cohorte", period, state).key : ""
  const [emptyFor, setEmptyFor] = useState("")
  const empty = !!cohortKey && emptyFor === cohortKey
  const metric = (block: MetricBlock) => {
    if (!period || !enabled.includes(block)) return null
    const request = metricsRequest(block, period, state)
    return <Metric key={request.key} request={request} block={block} query={query} state={state} setState={changeState} onData={block === "cohorte" ? setEmptyFor : undefined} />
  }
  const custom = search.get("period") === "custom"
  return (
    <div className="mx-auto max-w-page space-y-5 px-4 py-6 sm:px-6 lg:py-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-title-sm sm:text-title">{t("dashboard.title")}</h1>
          <p role={periodError ? "alert" : undefined} className="text-body text-ink-muted">
            {period ? t("dashboard.subtitle", { period: periodWords(period, t, format.locale) }) : periodError}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-body-sm">
            <span className="shrink-0 text-ink-muted">{t("dashboard.period")}</span>
            <NativeSelect
              key={query}
              aria-label={t("dashboard.period")}
              className="w-auto min-w-[11rem]"
              defaultValue={period?.mode ?? "custom"}
              onChange={(e) => {
                if (e.target.value !== "custom") go(`period=${e.target.value}&state=${state}`)
                else go(`period=custom&start=${period?.start ?? ""}&through=${period?.end ? shiftDay(period.end, -1) : ""}&state=${state}`)
              }}
            >
              <option value="month">{t("dashboard.periodOptions.month")}</option>
              <option value="previous">{t("dashboard.periodOptions.previous")}</option>
              <option value="30">{t("dashboard.periodOptions.last30")}</option>
              <option value="all">{t("dashboard.periodOptions.all")}</option>
              <option value="custom">{t("dashboard.periodOptions.custom")}</option>
            </NativeSelect>
          </label>
          {preferenceError ? (
            <div role="alert" className="flex items-center gap-2 text-body-sm">
              {t("dashboard.preferencesError")}
              <Button variant="outline" onClick={() => router.refresh()}>
                {t("retry")}
              </Button>
            </div>
          ) : (
            <Button variant="outline" onClick={() => setCustomizing(true)}>
              <SlidersHorizontal aria-hidden="true" />
              {t("dashboard.customize")}
            </Button>
          )}
        </div>
      </header>
      {custom && <CustomPeriod key={query} start={search.get("start") ?? ""} through={search.get("through") ?? ""} onApply={(start, through) => go(new URLSearchParams({ period: "custom", start, through, state }).toString())} />}
      {period && !preferenceError && empty && (
        <EmptyState
          icon={<BarChart3 />}
          title={t("dashboard.emptyTitle")}
          description={t("dashboard.emptyDescription")}
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button onClick={() => go(`period=all&state=${state}`)}>{t("dashboard.viewAll")}</Button>
              <Button
                variant="outline"
                onClick={() => go(`period=custom&start=${period.start ?? ""}&through=${period.end ? shiftDay(period.end, -1) : ""}&state=${state}`)}
              >
                {t("dashboard.chooseDates")}
              </Button>
            </div>
          }
        />
      )}
      {period && !preferenceError && !empty && (
        <>
          {!enabled.length && <EmptyState icon={<Activity />} title={t("dashboard.noBlocks")} />}
          {metric("cohorte")}
          <div className="grid items-start gap-4 lg:grid-cols-2">
            {metric("triage")}
            {metric("diagnosticos")}
            {metric("seguimientos")}
            {metric("derivaciones")}
            {metric("visitas")}
          </div>
          {enabled.some((k) => ["edad", "cobertura", "genero"].includes(k)) && (
            <section aria-labelledby="perfil-pacientes" className="space-y-4 rounded-card border border-line bg-surface p-5 shadow-card">
              <h2 id="perfil-pacientes" className="text-section">
                {t("dashboard.patientProfile")}
              </h2>
              <div className="grid gap-6 lg:grid-cols-2">
                {metric("edad")}
                {metric("cobertura")}
                {metric("genero")}
              </div>
            </section>
          )}
        </>
      )}
      {!preferenceError && <PopulationPreferences key={enabled.join(",")} initial={[...enabled]} open={customizing} onOpenChange={setCustomizing} />}
    </div>
  )
}
