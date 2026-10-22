"use client"
import { useEffect, useState, type ReactNode } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { Activity, ArrowRight, BarChart3, CalendarDays, Check, ClipboardCheck, Info, LogOut, SlidersHorizontal, Users } from "lucide-react"
import { Button } from "@/components/ui/button"
import { NativeSelect } from "@/components/ui/native-select"
import { DayInput, isCompleteDay } from "@/components/ui/day-input"
import { EmptyState } from "@/components/ui/empty-state"
import { PriorityBadge } from "@/components/ui/priority-badge"
import { Skeleton } from "@/components/ui/skeleton"
import { PopulationPreferences } from "./population-preferences"
import { BLOCK_LABELS, metricsPeriod, metricsSchema, shiftDay, type ClinicalMetrics, type MetricBlock } from "@/lib/metrics/clinical"
import { useViewCache } from "@/components/patients/list-memory"
import { peekView, readView } from "@/lib/view-cache"
import { metricsRequest, type MetricsRequest } from "@/lib/metrics/cache"
import { PRIORITY_LEVELS } from "@/lib/ui-priority"
import type { Priority } from "@/lib/voice/contracts"
import { cn } from "@/lib/utils"
import { periodWords } from "@/lib/metrics/period-words"

const labels: Record<string, string> = {
  female: "Femenino",
  male: "Masculino",
  non_binary: "No binario",
  other: "Otro",
  unknown: "No informado",
}
const MISSING = ["unknown", "Anónima", "Sin informar", "No informada", "No informado", "Sin especificar"]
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
const percent = (n: number, base: number) => (base ? `${new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 }).format((100 * n) / base)} %` : "—")
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
/** Nombre del diagnóstico sin el sufijo técnico «· Sin código». */
const dxLabel = (label: string) => label.replace(/\s*·\s*Sin código$/, "")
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
  const [showAll, setShowAll] = useState(false)
  let rows = [...data.rows]
  const fixed = (keys: string[]) => keys.map((key) => rows.find((r) => r.key === key) ?? { key, label: key, count: 0 })
  if (block === "triage") rows = fixed(PRIORITY_LEVELS.map(String))
  if (block === "edad") rows = fixed(["0–17 años", "18–29 años", "30–44 años", "45–59 años", "60–74 años", "75 años o más", "No informada"])
  if (block === "seguimientos") rows = fixed(["Indicado", "No requerido", "Sin informar"])
  if (block === "cobertura") rows = fixed(["Con cobertura", "Sin cobertura", "No informada"])
  const limit = block === "edad" ? 7 : 5
  const shown = showAll ? rows : rows.slice(0, limit)
  const drillable = ["diagnosticos", "triage", "derivaciones"].includes(block)
  return (
    <div className="space-y-2">
      <ul className="space-y-1" aria-label={BLOCK_LABELS[block]}>
        {shown.map((r) => (
          <Row
            key={r.key}
            count={r.count}
            base={data.base}
            color={barColor(block, r.key, state)}
            label={block === "triage" ? <PriorityBadge level={Number(r.key) as Priority} /> : block === "diagnosticos" ? dxLabel(r.label) : (labels[r.label] ?? r.label)}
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
            <p className="col-span-1 hidden text-body-sm text-ink-muted sm:block">Se cuenta aparte</p>
            <p className={cn("text-right text-body-sm tabular-nums", data.unclassified ? "font-semibold" : "text-ink-muted")}>{data.unclassified}</p>
          </li>
        )}
      </ul>
      {!data.base && (block !== "triage" || !data.unclassified) && (
        <p className="flex items-center gap-2 rounded-control bg-surface-muted p-3 text-body-sm text-ink-muted">
          <Info className="size-4 shrink-0" aria-hidden="true" />
          {data.total ? "No hay datos para esta distribución en el período." : "No hay consultas confirmadas en el período."}
        </p>
      )}
      {rows.length > limit && (
        <Button variant="ghost" tone="brand" className="-ml-3" onClick={() => setShowAll(!showAll)} aria-expanded={showAll}>
          {showAll ? "Mostrar menos" : `Ver las ${rows.length} categorías`}
        </Button>
      )}
    </div>
  )
}
const SUBTITLE: Partial<Record<MetricBlock, string>> = {
  triage: "La que confirmó el médico al finalizar. No es Manchester formal.",
  diagnosticos: "Del período; no indica enfermedades activas hoy.",
  seguimientos: "Si la consulta dejó un control previsto.",
  derivaciones: "Por especialidad.",
  edad: "En la última consulta del período.",
  cobertura: "Dato actual de la ficha; puede cambiar después de la consulta.",
  genero: "De pacientes identificados.",
  visitas: "Si fue la primera consulta del paciente o una reconsulta.",
}
const LINK: Partial<Record<MetricBlock, string>> = { triage: "Ver consultas", diagnosticos: "Ver registros", seguimientos: "Ver seguimientos", derivaciones: "Ver derivaciones" }
function how(block: MetricBlock, data: ClinicalMetrics, state: string): ReactNode[] {
  if (block === "diagnosticos")
    return [
      "Una persona puede figurar en varias filas. Los descartados no se cuentan.",
      `${data.compatible} de ${data.total} consultas con resultado compatible: ${data.diagnosed} con diagnósticos y ${data.emptyDiagnoses} sin diagnósticos. ${data.unavailable} sin resultado disponible.`,
      `${plural(data.anonymous, "consulta anónima excluida", "consultas anónimas excluidas")}. Se cuenta una vez por ficha, diagnóstico y estado (${state === "confirmado" ? "confirmado" : "presuntivo"}).`,
    ]
  if (block === "triage")
    return [
      "Una consulta por fila, con la prioridad de su versión confirmada.",
      "Describe la consulta, no un riesgo permanente del paciente.",
      `«Información insuficiente» es una prioridad registrada y se cuenta aparte de los porcentajes. Resultado histórico no disponible: ${data.unavailable}.`,
    ]
  if (block === "seguimientos")
    return [
      "Las fechas previstas no son turnos confirmados.",
      ...(data.incomplete > 0 ? [`${plural(data.incomplete, "registro histórico incompleto", "registros históricos incompletos")}: seguimiento indicado sin fecha.`] : []),
    ]
  if (block === "derivaciones") return ["«Aceptada» es la decisión médica registrada.", "«Otra», «Sin especificar» y los textos anteriores se cuentan como categorías aparte."]
  return [`${plural(data.anonymous, "consulta anónima excluida", "consultas anónimas excluidas")}. Cada ficha se cuenta una sola vez.`]
}
function baseNote(block: MetricBlock, data: ClinicalMetrics, state: string) {
  if (block === "diagnosticos") return `Base: ${plural(data.base, "paciente", "pacientes")} con al menos un diagnóstico ${state === "confirmado" ? "confirmado" : "presuntivo"}.`
  if (block === "triage") return `Base: ${plural(data.base, "consulta", "consultas")} con prioridad 1 a 5. Información insuficiente: ${data.unclassified}.`
  if (["edad", "cobertura", "genero"].includes(block)) return `Base: ${plural(data.base, "paciente", "pacientes")}.`
  return `Base: ${plural(data.base, "consulta", "consultas")}.`
}
function BlockSkeleton({ block, nested }: { block: MetricBlock; nested?: boolean }) {
  return (
    <section aria-busy="true" aria-label={BLOCK_LABELS[block]} className={cn("space-y-4", !nested && "rounded-card border border-line bg-surface p-5 shadow-card")}>
      <Skeleton className="h-6 w-1/2" />
      <div className="space-y-3">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-4 w-full" />
        ))}
      </div>
      <p role="status" className="sr-only">
        Cargando {BLOCK_LABELS[block]}…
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
  const { data, error, retry } = useMetric(request)
  useEffect(() => {
    if (data) onData?.(data.total === 0 ? request.key : "")
  }, [data, onData, request.key])
  const nested = ["edad", "cobertura", "genero"].includes(block)
  if (error)
    return (
      <section className={cn("space-y-3", !nested && "rounded-card border border-line bg-surface p-5 shadow-card")}>
        <h2 className="text-section">{BLOCK_LABELS[block]}</h2>
        <p role="alert" className="text-body-sm">
          No se pudo consultar este bloque. No equivale a cero registros.
        </p>
        <Button variant="outline" onClick={retry}>
          Reintentar
        </Button>
      </section>
    )
  if (!data) return block === "cohorte" ? <BlockSkeleton block={block} /> : <BlockSkeleton block={block} nested={nested} />
  if (block === "cohorte") {
    const cards = [
      { title: "Pacientes atendidos", value: data.patients, note: "Fichas con al menos una consulta confirmada", Icon: Users },
      { title: "Consultas confirmadas", value: data.total, note: "En el período", Icon: ClipboardCheck },
      { title: "Con seguimiento indicado", value: data.followUp, note: `${percent(data.followUp, data.total)} de ${plural(data.total, "consulta", "consultas")}`, Icon: CalendarDays },
      { title: "Con derivación aceptada", value: data.referrals, note: `${percent(data.referrals, data.total)} de ${plural(data.total, "consulta", "consultas")}`, Icon: LogOut },
    ]
    return (
      <div className="space-y-2">
        <ul className="grid grid-cols-2 gap-3 xl:grid-cols-4" aria-label="Indicadores principales">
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
        <p className="text-body-sm text-ink-muted">
          Solo cuentan consultas confirmadas. Las anónimas ({data.anonymous}) no entran en los indicadores por paciente;{" "}
          {plural(data.pendingReferrals, "consulta tiene", "consultas tienen")} la derivación pendiente o sin informar.
        </p>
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
            {BLOCK_LABELS[block]}
          </Heading>
          {SUBTITLE[block] && <p className="text-body-sm text-ink-muted">{SUBTITLE[block]}</p>}
        </div>
        {block === "diagnosticos" && (
          <div role="group" aria-label="Estado del diagnóstico" className="inline-flex rounded-control border border-line bg-surface-muted p-1">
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
                {s === "confirmado" ? "Confirmados" : "Presuntivos"}
              </button>
            ))}
          </div>
        )}
      </div>
      <Bars data={data} block={block} query={query} state={state} />
      <div className="space-y-1 border-t border-line pt-3">
        <p className="text-body-sm text-ink-muted">{baseNote(block, data, state)}</p>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <details className="text-body-sm">
            <summary className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 font-semibold text-brand-ink">
              <Info className="size-4" aria-hidden="true" />
              Cómo se cuenta
            </summary>
            <ul className="mt-1 list-disc space-y-1 pl-5 text-ink-muted">
              {how(block, data, state).map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          </details>
          {LINK[block] && (
            <RecordsLink block={block} query={query} state={state}>
              {LINK[block]}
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
        <legend className="text-body-sm font-semibold">Desde</legend>
        <DayInput id="metricas-desde" value={from} onChange={setFrom} />
      </fieldset>
      <fieldset className="space-y-1.5">
        <legend className="text-body-sm font-semibold">Hasta</legend>
        <DayInput id="metricas-hasta" value={until} onChange={setUntil} />
      </fieldset>
      <Button type="submit" disabled={!ready}>
        Aplicar
      </Button>
      <p className="w-full text-body-sm text-ink-muted">Incluye los dos días.</p>
    </form>
  )
}
export function MetricsDashboard({ enabled, preferenceError }: { enabled: readonly string[]; preferenceError: boolean }) {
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
    periodError = (e as Error).message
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
          <h1 className="text-title-sm sm:text-title">Métricas</h1>
          <p role={periodError ? "alert" : undefined} className="text-body text-ink-muted">
            {period ? `Tus consultas confirmadas · ${periodWords(period)}` : periodError}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-body-sm">
            <span className="shrink-0 text-ink-muted">Período</span>
            <NativeSelect
              key={query}
              aria-label="Período"
              className="w-auto min-w-[11rem]"
              defaultValue={period?.mode ?? "custom"}
              onChange={(e) => {
                if (e.target.value !== "custom") go(`period=${e.target.value}&state=${state}`)
                else go(`period=custom&start=${period?.start ?? ""}&through=${period?.end ? shiftDay(period.end, -1) : ""}&state=${state}`)
              }}
            >
              <option value="month">Este mes</option>
              <option value="previous">Mes anterior</option>
              <option value="30">Últimos 30 días</option>
              <option value="all">Todo el historial</option>
              <option value="custom">Elegí las fechas</option>
            </NativeSelect>
          </label>
          {preferenceError ? (
            <div role="alert" className="flex items-center gap-2 text-body-sm">
              No se pudieron leer las preferencias.
              <Button variant="outline" onClick={() => router.refresh()}>
                Reintentar
              </Button>
            </div>
          ) : (
            <Button variant="outline" onClick={() => setCustomizing(true)}>
              <SlidersHorizontal aria-hidden="true" />
              Personalizar
            </Button>
          )}
        </div>
      </header>
      {custom && <CustomPeriod key={query} start={search.get("start") ?? ""} through={search.get("through") ?? ""} onApply={(start, through) => go(new URLSearchParams({ period: "custom", start, through, state }).toString())} />}
      {period && !preferenceError && empty && (
        <EmptyState
          icon={<BarChart3 />}
          title="No hay consultas confirmadas en este período"
          description="Las métricas se calculan con las consultas que confirmaste. Probá con otro período."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button onClick={() => go(`period=all&state=${state}`)}>Ver todo el historial</Button>
              <Button
                variant="outline"
                onClick={() => go(`period=custom&start=${period.start ?? ""}&through=${period.end ? shiftDay(period.end, -1) : ""}&state=${state}`)}
              >
                Elegir fechas
              </Button>
            </div>
          }
        />
      )}
      {period && !preferenceError && !empty && (
        <>
          {!enabled.length && <EmptyState icon={<Activity />} title="No seleccionaste bloques. Usá Personalizar para elegir qué mostrar." />}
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
                Perfil de pacientes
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
