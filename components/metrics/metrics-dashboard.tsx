"use client"
import { useEffect, useState } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { Activity, ArrowRight, CalendarDays, ClipboardCheck, LogOut, UserRound } from "lucide-react"
import { Button } from "@/components/ui/button"
import { PopulationPreferences } from "./population-preferences"
import {
  BLOCK_LABELS,
  metricsPeriod,
  metricsSchema,
  shiftDay,
  type ClinicalMetrics,
  type MetricBlock,
} from "@/lib/metrics/clinical"
import { useViewCache } from "@/components/patients/list-memory"
import { peekView, readView } from "@/lib/view-cache"
import { metricsRequest, type MetricsRequest } from "@/lib/metrics/cache"
import { calendarLabel } from "@/lib/home/dates"
import { PRIORITY_LEVELS, priorityLabel } from "@/lib/ui-priority"
// Etiquetas de la misma fuente que la consulta (rework L0).
const triageLabels: Record<string, string> = Object.fromEntries(PRIORITY_LEVELS.map((n) => [String(n), priorityLabel(n)]))
const labels: Record<string, string> = {
  female: "Femenino",
  male: "Masculino",
  non_binary: "No binario",
  other: "Otro",
  unknown: "No informado",
}
function barCategory(block: MetricBlock, key: string) {
  if (["unknown", "Anónima", "Sin informar", "No informada", "No informado", "Sin especificar"].includes(key)) return "neutral"
  if (block === "triage") return key
  if (block === "visitas" && key === "Reconsulta") return "violet"
  if (block === "genero") return ({ female: "violet", male: "info", non_binary: "sky", other: "sky" } as Record<string, string>)[key] ?? "neutral"
  return block === "diagnosticos" ? "sky" : "info"
}
const percent = (n: number, base: number) =>
  base
    ? `${new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 }).format((100 * n) / base)}%`
    : "Sin datos"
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
function RecordsLink({
  block,
  query,
  state,
  rowKey,
  children,
  compact = false,
}: {
  block: string
  query: string
  state: string
  rowKey?: string
  children: React.ReactNode
  compact?: boolean
}) {
  const params = new URLSearchParams(query)
  params.set("block", block)
  params.set("state", state)
  if (rowKey) params.set("key", rowKey)
  return (
    <Link
      className={`inline-flex ${compact ? "min-h-0" : "min-h-11"} items-center gap-2 text-sm font-medium text-brand-ink underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand`}
      href={`/metrics/records?${params}`}
    >
      {children}
      <ArrowRight className="h-4 w-4 shrink-0" />
    </Link>
  )
}
function Bars({
  data,
  block,
  query,
  state,
}: {
  data: ClinicalMetrics
  block: MetricBlock
  query: string
  state: string
}) {
  const [showAll, setShowAll] = useState(false)
  let rows = [...data.rows]
  if (block === "triage")
    rows = ["1", "2", "3", "4", "5"].map(
      (key) => rows.find((r) => r.key === key) ?? { key, label: key, count: 0 },
    )
  if (block === "edad")
    rows = [
      "0–17 años",
      "18–29 años",
      "30–44 años",
      "45–59 años",
      "60–74 años",
      "75 años o más",
      "No informada",
    ].map((key) => rows.find((r) => r.key === key) ?? { key, label: key, count: 0 })
  if (block === "seguimientos")
    rows = ["Indicado", "No requerido", "Sin informar"].map(
      (key) => rows.find((r) => r.key === key) ?? { key, label: key, count: 0 },
    )
  if (block === "cobertura")
    rows = ["Con cobertura", "Sin cobertura", "No informada"].map(
      (key) => rows.find((r) => r.key === key) ?? { key, label: key, count: 0 },
    )
  const limit = block === "edad" ? 7 : 5
  const shown = showAll ? rows : rows.slice(0, limit)
  const drillable = ["diagnosticos", "triage", "derivaciones"].includes(block)
  return (
    <div className="space-y-3">
      <div className="space-y-3" role="list" aria-label={BLOCK_LABELS[block]}>
        {shown.map((r) => (
          <div
            key={r.key}
            role="listitem"
            className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 text-sm sm:grid-cols-[minmax(110px,1fr)_minmax(60px,1.6fr)_auto]"
          >
            <span className="col-span-2 break-words sm:col-span-1">
              {drillable ? (
                <RecordsLink block={block} query={query} state={state} rowKey={r.key} compact>
                  {block === "triage" && (
                    <span
                      aria-hidden="true"
                      className="chart-fill size-3.5 shrink-0 rounded-full"
                      data-category={r.key}
                    />
                  )}
                  {block === "triage" ? triageLabels[r.key] : (labels[r.label] ?? r.label)}
                </RecordsLink>
              ) : (
                (labels[r.label] ?? r.label)
              )}
            </span>
            <div aria-hidden="true" className="h-3.5 overflow-hidden rounded-full bg-slate-100">
              <div
                className="chart-fill h-full rounded-full"
                data-category={barCategory(block, r.key)}
                style={{
                  width: `${data.base ? (100 * r.count) / data.base : 0}%`,
                }}
              />
            </div>
            <span className="text-right tabular-nums">
              {r.count} · {percent(r.count, data.base)}
            </span>
          </div>
        ))}
      </div>

      {!data.base && (
        <p className="text-sm text-muted-foreground">
          {data.total
            ? "No hay datos disponibles para esta distribución en el período."
            : "No hay consultas confirmadas en el período."}
        </p>
      )}
      {rows.length > limit && (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setShowAll(!showAll)}
          aria-expanded={showAll}
        >
          {showAll ? "Mostrar menos" : `Ver las ${rows.length} categorías`}
        </Button>
      )}
    </div>
  )
}
function Metric({
  request,
  block,
  query,
  state,
  setState,
}: {
  block: MetricBlock
  query: string
  state: string
  setState: (s: string) => void
  request: MetricsRequest
}) {
  const { data, error, retry } = useMetric(request)
  if (error)
    return (
      <section className="rounded-lg border bg-white p-5">
        <h2 className="font-semibold">{BLOCK_LABELS[block]}</h2>
        <p role="alert" className="my-3 text-sm">
          No se pudo consultar este bloque. No equivale a cero registros.
        </p>
        <Button variant="outline" onClick={retry}>
          Reintentar
        </Button>
      </section>
    )
  if (!data)
    return (
      <section
        aria-busy="true"
        aria-label={BLOCK_LABELS[block]}
        className="min-h-40 animate-pulse rounded-lg border bg-white p-5"
      >
        <h2>{BLOCK_LABELS[block]}</h2>
        <p role="status" className="mt-5 text-sm text-muted-foreground">
          Cargando…
        </p>
      </section>
    )
  if (block === "cohorte") {
    const cards = [
      {
        title: "Pacientes atendidos",
        value: data.patients,
        note: "Fichas únicas con consultas confirmadas",
        Icon: UserRound,
        tone: "info",
      },
      {
        title: "Consultas confirmadas",
        value: data.total,
        note: "Registradas en el período",
        Icon: ClipboardCheck,
        tone: "success",
      },
      {
        title: "Con seguimiento indicado",
        value: data.followUp,
        note: `${percent(data.followUp, data.total)} de ${data.total} consultas confirmadas`,
        Icon: CalendarDays,
        tone: "sky",
      },
      {
        title: "Con derivación aceptada",
        value: data.referrals,
        note: `${percent(data.referrals, data.total)} de ${data.total} consultas confirmadas`,
        Icon: LogOut,
        tone: "violet",
      },
    ]
    return (
      <div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {cards.map(({ title, value, note, Icon, tone }) => (
            <section
              key={title}
              data-tone={tone}
              className="tone-card flex items-start gap-4 rounded-xl border p-4 shadow-sm"
            >
              <div className="tone-icon rounded-full p-3">
                <Icon className="h-7 w-7" strokeWidth={1.6} />
              </div>
              <div>
                <p className="text-4xl font-bold tracking-tight">{value}</p>
                <h2 className="mt-1 text-sm font-medium">{title}</h2>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">{note}</p>
              </div>
            </section>
          ))}
        </div>
        <p className="method-note mt-2">
          {data.anonymous} consultas anónimas excluidas de los indicadores por paciente.{" "}
          {data.pendingReferrals} consultas con decisión de derivación pendiente o sin informar.
        </p>
      </div>
    )
  }
  const patients = ["diagnosticos", "edad", "cobertura", "genero"].includes(block)
  return (
    <section
      className={`flex min-w-0 flex-col ${["edad", "cobertura", "genero"].includes(block) ? "px-2 py-1" : "metric-surface p-5"}`}
    >
      <div className="mb-1 flex flex-wrap items-start justify-between gap-3">
        <h2 className="text-xl font-semibold tracking-tight">{BLOCK_LABELS[block]}</h2>
        {block === "diagnosticos" && (
          <div aria-label="Estado del diagnóstico" className="flex gap-1">
            {["confirmado", "provisional"].map((s) => (
              <Button
                key={s}
                tone={s === "confirmado" ? "success" : "warning"}
                size="sm"
                variant={state === s ? "default" : "outline"}
                aria-pressed={state === s}
                onClick={() => setState(s)}
              >
                {s === "confirmado" ? "Confirmados" : "Presuntivos"}
              </Button>
            ))}
          </div>
        )}
      </div>
      <p className="mb-5 text-sm text-muted-foreground">
        {block === "diagnosticos"
          ? "Diagnósticos del período; no indica enfermedades activas actuales"
          : block === "triage"
            ? "Clasificación final confirmada por el médico"
            : block === "seguimientos"
              ? `${data.followUp} consultas con seguimiento indicado · ${percent(data.followUp, data.total)}`
              : block === "derivaciones"
                ? `Por especialidad · ${data.referrals} consultas`
                : block === "edad"
                  ? "Edad en la última consulta del período"
                  : block === "cobertura"
                    ? "Información actual de la ficha; puede cambiar después de la consulta"
                    : "Información de pacientes identificados"}
      </p>
      <Bars data={data} block={block} query={query} state={state} />
      <div className="method-note mt-4">
        <p>
          Base: {data.base} {patients ? "pacientes únicos" : "consultas"}
          {block === "diagnosticos"
            ? ` con al menos un diagnóstico ${state}`
            : block === "triage"
              ? "con clasificación final"
              : ""}
          .
        </p>
        {block === "diagnosticos" && (
          <>
            <p>Una persona puede figurar en varias categorías. Descartados excluidos.</p>
            <p>
              {data.compatible} de {data.total} consultas con resultado compatible: {data.diagnosed}{" "}
              con diagnósticos registrados y {data.emptyDiagnoses} con lista vacía.{" "}
              {data.unavailable} con resultado no disponible.
            </p>
          </>
        )}
        {block === "triage" && (
          <>
            <p>
              Sin clasificación declarada: {data.unclassified} consultas. Resultado histórico no
              disponible: {data.unavailable}.
            </p>
            <p>Describe la consulta, no un riesgo permanente del paciente.</p>
          </>
        )}
        {block === "seguimientos" && (
          <>
            <p>Las fechas previstas no son turnos confirmados.</p>
            {data.incomplete > 0 && (
              <p className="text-amber-800">
                {data.incomplete} registros históricos incompletos: seguimiento indicado sin fecha.
              </p>
            )}
          </>
        )}
        {block === "derivaciones" && (
          <p>
            Aceptada indica la decisión médica registrada. OTRA, Sin especificar y valores
            históricos son categorías diferentes.
          </p>
        )}
        {patients && (
          <p>
            {data.anonymous} consultas anónimas excluidas.{" "}
            {block === "diagnosticos"
              ? "Conteo por ficha, diagnóstico y estado."
              : "Cada ficha se cuenta una sola vez."}
          </p>
        )}
      </div>
      {["diagnosticos", "triage", "seguimientos", "derivaciones"].includes(block) && (
        <div className="mt-1 self-end">
          <RecordsLink block={block} query={query} state={state}>
            {block === "diagnosticos"
              ? "Ver registros"
              : block === "triage"
                ? "Ver consultas"
                : block === "seguimientos"
                  ? "Ver seguimientos"
                  : "Ver derivaciones"}
          </RecordsLink>
        </div>
      )}
    </section>
  )
}
export function MetricsDashboard({
  enabled,
  preferenceError,
}: {
  enabled: readonly string[]
  preferenceError: boolean
}) {
  const search = useSearchParams(),
    router = useRouter(),
    state = search.get("state") === "provisional" ? "provisional" : "confirmado"
  const query = search.toString()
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
  const metric = (block: MetricBlock) => {
    if (!period || !enabled.includes(block)) return null
    const request = metricsRequest(block, period, state)
    return (
      <Metric
        key={request.key}
        request={request}
        block={block}
        query={query}
        state={state}
        setState={changeState}
      />
    )
  }
  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto max-w-[1440px] space-y-4 px-4 py-6 sm:px-8 lg:px-12">
        <header className="page-banner tone-analysis flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-4xl font-bold tracking-tight">Métricas</h1>
            <p className="banner-description mt-1 text-lg">Una mirada a tus pacientes y su atención</p>
          </div>
          <div className="flex flex-wrap items-start gap-3">
            <form
              key={query}
              className="flex flex-wrap items-end gap-2"
              onSubmit={(event) => {
                event.preventDefault()
                const fields = new FormData(event.currentTarget)
                const params = new URLSearchParams()
                for (const [key, value] of fields) params.set(key, String(value))
                window.history.pushState(null, "", `/metrics?${params}`)
              }}
            >
              <label className="text-sm">
                <span className="sr-only">Período</span>
                <select
                  aria-label="Período"
                  name="period"
                  defaultValue={period?.mode ?? "custom"}
                  className="min-h-11 rounded-lg border bg-white px-3"
                  onChange={(e) => {
                    if (e.target.value !== "custom")
                      window.history.pushState(
                        null,
                        "",
                        `/metrics?period=${e.target.value}&state=${state}`,
                      )
                    else
                      window.history.pushState(
                        null,
                        "",
                        `/metrics?period=custom&start=${period?.start ?? ""}&through=${period?.end ? shiftDay(period.end, -1) : ""}&state=${state}`,
                      )
                  }}
                >
                  <option value="month">Este mes</option>
                  <option value="previous">Mes anterior</option>
                  <option value="30">Últimos 30 días</option>
                  <option value="custom">Elegir fechas</option>
                  <option value="all">Todo el historial</option>
                </select>
              </label>
              {search.get("period") === "custom" && (
                <>
                  <label className="text-xs">
                    Desde
                    <input
                      aria-label="Desde"
                      className="block min-h-11 rounded border bg-white px-2"
                      type="date"
                      name="start"
                      defaultValue={search.get("start") ?? ""}
                      required
                    />
                  </label>
                  <label className="text-xs">
                    Hasta (inclusive)
                    <input
                      aria-label="Hasta inclusive"
                      className="block min-h-11 rounded border bg-white px-2"
                      type="date"
                      name="through"
                      defaultValue={search.get("through") ?? ""}
                      required
                    />
                  </label>
                  <input type="hidden" name="state" value={state} />
                  <Button tone="analysis" type="submit">Aplicar</Button>
                </>
              )}
            </form>
            {preferenceError ? (
              <div role="alert" className="text-sm">
                No se pudieron leer las preferencias.{" "}
                <Button variant="outline" onClick={() => router.refresh()}>
                  Reintentar
                </Button>
              </div>
            ) : (
              <PopulationPreferences key={enabled.join(",")} initial={[...enabled]} />
            )}
          </div>
        </header>
        <p role={periodError ? "alert" : undefined} className="text-sm text-slate-600">
          {period
            ? period.start && period.end
              ? `Período: ${calendarLabel(period.start)} – ${calendarLabel(shiftDay(period.end, -1))}`
              : "Período: Todo el historial"
            : periodError}
        </p>
        {period && !preferenceError && (
          <>
            {!enabled.length && (
              <div className="rounded-lg border bg-white p-8">
                <Activity className="mb-3 text-brand-ink" />
                <p>No seleccionaste bloques. Usá Personalizar para elegir qué mostrar.</p>
              </div>
            )}
            {metric("cohorte")}
            <div className="grid gap-4 lg:grid-cols-2">
              {metric("diagnosticos")}
              {metric("triage")}
              {metric("seguimientos")}
              {metric("derivaciones")}
            </div>
            {enabled.some((k) => ["edad", "cobertura", "genero"].includes(k)) && (
              <section className="metric-surface p-4">
                <h2 className="mb-3 text-xl font-semibold">Perfil de pacientes</h2>
                <div className="grid gap-4 lg:grid-cols-2 lg:divide-x">
                  {metric("edad")}
                  {metric("cobertura")}
                  {metric("genero")}
                </div>
              </section>
            )}
            {metric("visitas")}
          </>
        )}
      </div>
    </div>
  )
}
