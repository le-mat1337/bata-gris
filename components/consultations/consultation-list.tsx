"use client"
import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock3,
  FileText,
  FlaskConical,
  Info,
  Plus,
  Search,
  X,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useDeviceCalendar } from "@/components/home/use-device-calendar"
import {
  useConsultationDirectoryMemory,
  useConsultationCache,
} from "@/components/patients/list-memory"
import { calendarLabel, consultationHref } from "@/lib/home/dates"
import { CONSULTATION_PRESENTATION } from "@/lib/consultations/presentation"
import {
  DIRECTORY_CACHE_TTL,
  cachedDirectory,
  type DirectoryRequest,
  type DirectoryCacheEntry,
  DIRECTORY_LABELS,
  PERIODS,
  initialConsultationFilters,
  periodBounds,
  type ConsultationDirectory,
  type ConsultationFilters,
} from "@/lib/consultations/directory"
import { FinalReportDownload } from "./final-report-download"

const selectClass = "h-11 rounded-lg border border-border bg-card px-3 text-sm shadow-sm"
export function ConsultationList({
  initialParams = {},
}: {
  initialParams?: Record<string, string | undefined>
}) {
  const calendar = useDeviceCalendar()
  const memory = useConsultationDirectoryMemory()
  const sharedCache = useConsultationCache()
  const [fallbackCache] = useState(() => new Map<string, DirectoryCacheEntry>())
  const cache = sharedCache || fallbackCache
  const key = JSON.stringify(initialParams)
  const [saved] = useState(() => memory?.get(key))
  const [filters, setFilters] = useState<ConsultationFilters>(
    () => saved?.filters || initialConsultationFilters(initialParams),
  )
  const [query, setQuery] = useState(filters.query)
  const [lastData, setData] = useState<ConsultationDirectory | null>(null)
  const [attempt, setAttempt] = useState<{ key: string; revision: number; error: string } | null>(
    null,
  )
  const [evaluatedAt, setEvaluatedAt] = useState(Date.now)
  const [revision, setRevision] = useState(0)
  const restore = useRef(true)
  const region = useRef<HTMLElement>(null)
  const bounds = calendar ? periodBounds(filters, calendar.day) : {}
  const { from, to } = bounds
  const timeZone = calendar?.timeZone
  const invalidDates =
    filters.period === "custom" &&
    ((!bounds.from && !bounds.to) || !!(bounds.from && bounds.to && bounds.from > bounds.to))
  const change = (patch: Partial<ConsultationFilters>) => {
    setData(data)
    setEvaluatedAt(Date.now())
    setFilters((current) => ({ ...current, ...patch, page: patch.page ?? 1 }))
  }
  useEffect(() => {
    if (query === filters.query) return
    const timer = window.setTimeout(() => {
      setEvaluatedAt(Date.now())
      setFilters((current) => ({ ...current, query, page: 1 }))
    }, 300)
    return () => window.clearTimeout(timer)
  }, [query, filters.query])
  const request: DirectoryRequest = {
    query: filters.query,
    status: filters.status,
    from,
    to,
    sort: filters.sort,
    page: filters.page,
    timeZone: timeZone || "UTC",
  }
  const requestKey = JSON.stringify(request)
  const cached = timeZone && !invalidDates ? cachedDirectory(cache, request) : undefined
  const fresh = cached && evaluatedAt - cached.updatedAt < DIRECTORY_CACHE_TTL
  const data = cached?.data || lastData
  const settled = attempt?.key === requestKey && attempt.revision === revision
  const error = !fresh && settled ? attempt.error : ""
  const busy = query !== filters.query || (!fresh && !settled)
  useEffect(() => {
    if (!timeZone || invalidDates) return
    const request = JSON.parse(requestKey) as DirectoryRequest
    const cached = cachedDirectory(cache, request)
    if (cached && evaluatedAt - cached.updatedAt < DIRECTORY_CACHE_TTL) return
    const controller = new AbortController()
    fetch("/api/consultations/directory", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
      body: requestKey,
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]),
    })
      .then(async (response) => {
        if (!response.ok) throw new Error()
        return response.json() as Promise<ConsultationDirectory>
      })
      .then((result) => {
        if (controller.signal.aborted) return
        cache.set(requestKey, { request, data: result, updatedAt: Date.now() })
        // Bound patient-identifying data to 20 pages in the authenticated layout.
        while (cache.size > 20) cache.delete(cache.keys().next().value!)
        setEvaluatedAt(Date.now())
        setData(result)
        setAttempt({ key: requestKey, revision, error: "" })
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setAttempt({
            key: requestKey,
            revision,
            error: "No se pudieron cargar las consultas. Reintentá sin cambiar tus filtros.",
          })
      })
    return () => controller.abort()
  }, [cache, requestKey, timeZone, invalidDates, revision, evaluatedAt])
  useEffect(() => {
    if (!data || !calendar || !restore.current) return
    const frame = requestAnimationFrame(() => {
      restore.current = false
      if (saved?.focus) document.getElementById(saved.focus)?.focus({ preventScroll: true })
      if (saved) window.scrollTo(0, saved.scroll)
    })
    return () => cancelAnimationFrame(frame)
  }, [data, calendar, saved])
  useEffect(() => {
    const remember = () =>
      memory?.set(key, { filters, scroll: window.scrollY, focus: document.activeElement?.id })
    memory?.set(key, { scroll: 0, ...memory.get(key), filters })
    window.addEventListener("scroll", remember, { passive: true })
    return () => window.removeEventListener("scroll", remember)
  }, [memory, key, filters])
  const remember = (focus: string) => {
    memory?.set(key, {
      filters: { ...filters, page: data?.page || filters.page },
      scroll: window.scrollY,
      focus,
    })
  }
  const ready = !error && !invalidDates && !!calendar && data
  const cards = [
    { status: undefined, title: "Consultas registradas", count: "all", icon: null },
    { status: "validated", title: "Validadas", count: "validated", icon: Check },
    { status: "pending", title: "Por terminar", count: "pending", icon: Clock3 },
  ] as const
  const periodText =
    filters.period === "all"
      ? "Cualquier fecha"
      : bounds.from || bounds.to
        ? `${bounds.from ? calendarLabel(bounds.from) : "Sin inicio"} – ${bounds.to ? calendarLabel(bounds.to) : "Sin fin"}`
        : "Elegí las fechas"
  return (
    <div className="mx-auto max-w-[1440px] space-y-5 px-4 py-6 sm:px-8 lg:px-10">
      <header className="flex flex-wrap items-start justify-between gap-5">
        <div>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Consultas</h1>
          <p className="mt-1 text-lg text-muted-foreground">
            Historial y actividad de tus consultas
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <CalendarDays
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-3 h-5 w-5 text-primary"
            />
            <select
              aria-label="Período"
              value={filters.period}
              className={`${selectClass} w-40 pl-10 sm:w-52`}
              onChange={(e) => change({ period: e.target.value as ConsultationFilters["period"] })}
            >
              {Object.entries(PERIODS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <Button asChild className="h-11">
            <Link
              href="/consultations/new"
              onClick={() => remember("new-consultation")}
              id="new-consultation"
            >
              <Plus aria-hidden="true" className="mr-2 h-5 w-5" />
              Nueva consulta
            </Link>
          </Button>
        </div>
      </header>
      {filters.period === "custom" && (
        <div className="flex flex-wrap gap-4">
          {(["from", "to"] as const).map((field) => (
            <label key={field} className="text-sm">
              {field === "from" ? "Desde" : "Hasta"}
              <Input
                type="date"
                value={filters[field] || ""}
                onChange={(e) => change({ [field]: e.target.value || undefined })}
              />
            </label>
          ))}
          {invalidDates && (
            <p role="status" className="self-end text-sm text-destructive">
              Elegí al menos una fecha y un intervalo válido.
            </p>
          )}
        </div>
      )}
      <div>
        <p className="mb-2 text-sm text-muted-foreground">Período: {periodText}</p>
        <div className="grid grid-cols-3 gap-2 sm:gap-3">
          {cards.map((card) => {
            const selected = filters.status === card.status
            const Icon = card.icon
            return (
              <button
                key={card.count}
                type="button"
                aria-pressed={selected}
                onClick={() => change({ status: card.status })}
                className={`flex min-h-28 items-center justify-between gap-1 rounded-lg border p-3 text-left shadow-sm transition-colors sm:gap-3 sm:p-5 ${selected ? "border-primary bg-accent/60 ring-1 ring-primary" : "border-border bg-card hover:bg-accent/20"}`}
              >
                <span>
                  <span className="block text-xs font-semibold sm:text-sm">{card.title}</span>
                  <span className="mt-1 block text-2xl font-bold tabular-nums sm:text-4xl">
                    {data && !invalidDates ? data.counts[card.count] : "—"}
                  </span>
                  {card.count === "all" && (
                    <span className="hidden text-xs text-muted-foreground sm:block">
                      En el período seleccionado
                    </span>
                  )}
                </span>
                <span className="hidden items-center gap-6 sm:flex">
                  {Icon && (
                    <span
                      className={`rounded-full p-2.5 ${card.count === "validated" ? "bg-green-100 text-green-700" : "bg-amber-100 text-amber-700"}`}
                    >
                      <Icon aria-hidden="true" className="h-5 w-5" />
                    </span>
                  )}
                  <ChevronRight aria-hidden="true" className="h-5 w-5" />
                </span>
              </button>
            )
          })}
        </div>
      </div>
      <section
        ref={region}
        tabIndex={-1}
        aria-labelledby="consultation-history"
        className="rounded-xl border bg-card p-4 shadow-sm sm:p-5"
      >
        <h2 id="consultation-history" className="mb-3 text-xl font-bold">
          Historial de consultas
        </h2>
        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Search
              aria-hidden="true"
              className="absolute left-3 top-3 h-5 w-5 text-muted-foreground"
            />
            <Input
              aria-label="Buscar por nombre, apellido o Documento"
              placeholder="Buscar por nombre, apellido o Documento"
              value={query}
              maxLength={150}
              className="h-11 border-border bg-card pl-10 pr-11"
              onChange={(e) => {
                setData(data)
                setQuery(e.target.value)
              }}
            />
            {query && (
              <button
                type="button"
                aria-label="Limpiar búsqueda"
                className="absolute right-0 top-0 flex h-11 w-11 items-center justify-center"
                onClick={() => {
                  setData(data)
                  setQuery("")
                }}
              >
                <X aria-hidden="true" className="h-4 w-4" />
              </button>
            )}
          </div>
          <select
            aria-label="Orden"
            className={selectClass}
            value={filters.sort}
            onChange={(e) => change({ sort: e.target.value as ConsultationFilters["sort"] })}
          >
            <option value="latest">Más recientes primero</option>
            <option value="oldest">Más antiguas primero</option>
          </select>
        </div>
        {filters.status && !["pending", "validated"].includes(filters.status) && (
          <p className="mt-3 text-sm">
            Estado: {DIRECTORY_LABELS[filters.status as keyof typeof DIRECTORY_LABELS]}{" "}
            <button
              className="ml-3 text-primary underline"
              onClick={() => change({ status: undefined })}
            >
              Ver todos los estados
            </button>
          </p>
        )}
        <div aria-live="polite" className="my-2 text-sm text-muted-foreground">
          {invalidDates
            ? "Completá el período para consultar."
            : busy && !data
              ? "Cargando consultas…"
              : error
                ? "Listado no disponible"
                : data
                  ? `Mostrando ${data.total ? (data.page - 1) * 10 + 1 : 0}–${Math.min(data.page * 10, data.total)} de ${data.total} consultas`
                  : ""}
          {busy && data && !invalidDates && (
            <span className="ml-2" role="status">
              Actualizando…
            </span>
          )}
        </div>
        {error && !busy && !invalidDates ? (
          <div role="alert" className="space-y-3 py-8">
            <p className="text-destructive">{error}</p>
            <Button
              variant="outline"
              onClick={() => {
                for (const entry of cache.values()) entry.updatedAt = 0
                setRevision((v) => v + 1)
              }}
            >
              Reintentar
            </Button>
          </div>
        ) : ready && data.rows.length === 0 ? (
          <div role="status" className="py-12 text-center">
            <p className="font-semibold">No hay consultas para estos filtros</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Probá otro período o modificá la búsqueda.
            </p>
          </div>
        ) : ready ? (
          <table className="block w-full table-fixed md:table">
            <thead className="hidden bg-muted/70 text-left text-sm text-muted-foreground md:table-header-group">
              <tr>
                <th className="w-[15%] rounded-l-lg px-3 py-3">Fecha y hora</th>
                <th className="w-[25%] px-3 py-3">Paciente</th>
                <th className="w-[20%] px-3 py-3">Estado</th>
                <th className="w-[17%] px-3 py-3">Seguimiento previsto</th>
                <th className="w-[23%] rounded-r-lg px-3 py-3">Acciones</th>
              </tr>
            </thead>
            <tbody className="block md:table-row-group">
              {data.rows.map((row) => {
                const presentation = CONSULTATION_PRESENTATION[row.status]
                const Icon =
                  row.status === "validated"
                    ? CheckCircle2
                    : row.status === "ai_generated"
                      ? Clock3
                      : row.status === "summarized"
                        ? FlaskConical
                        : FileText
                const id = `consultation-${row.id}`
                return (
                  <tr
                    key={row.id}
                    className="grid grid-cols-2 gap-x-3 gap-y-3 border-b py-4 text-sm md:table-row md:py-0"
                  >
                    <td className="order-2 px-1 align-middle md:px-3 md:py-2.5">
                      <span className="block font-semibold">
                        {new Intl.DateTimeFormat("es-AR", {
                          timeZone: calendar!.timeZone,
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                        }).format(new Date(row.created_at))}
                      </span>
                      <span className="text-muted-foreground">
                        {new Intl.DateTimeFormat("es-AR", {
                          timeZone: calendar!.timeZone,
                          hour: "2-digit",
                          minute: "2-digit",
                          hourCycle: "h23",
                        }).format(new Date(row.created_at))}
                      </span>
                    </td>
                    <td className="order-1 col-span-2 min-w-0 break-words px-1 align-middle md:px-3 md:py-2.5">
                      <span className="block font-semibold">
                        {row.patient
                          ? row.patient.full_name || "Paciente sin nombre informado"
                          : "Consulta anónima"}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {row.patient
                          ? `Documento ${row.patient.dni || "no informado"}`
                          : `Sin paciente asociado · ${row.id.slice(0, 8)}`}
                      </span>
                    </td>
                    <td className="order-3 px-1 align-middle md:px-3 md:py-2.5">
                      <span
                        className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold ${row.status === "summarized" ? "bg-blue-100 text-blue-700" : presentation.className}`}
                      >
                        <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />
                        {DIRECTORY_LABELS[row.status]}
                      </span>
                    </td>
                    <td className="order-4 col-span-2 px-1 align-middle md:px-3 md:py-2.5">
                      <span className="mr-2 text-xs text-muted-foreground md:hidden">
                        Seguimiento previsto:
                      </span>
                      {row.follow_up_required ? (
                        row.follow_up_date ? (
                          <span className="inline-flex items-center gap-2">
                            <CalendarDays aria-hidden="true" className="h-4 w-4 shrink-0" />
                            {calendarLabel(row.follow_up_date)}
                          </span>
                        ) : (
                          "Sin fecha"
                        )
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="order-5 col-span-2 px-1 align-middle md:px-3 md:py-2.5">
                      <div className="flex flex-wrap items-start gap-2">
                        <Button
                          asChild
                          variant="outline"
                          className="min-h-9 h-auto whitespace-normal rounded-md border-primary bg-card px-3 py-2 text-sm text-primary"
                        >
                          <Link
                            id={id}
                            prefetch={false}
                            onClick={() => remember(id)}
                            href={consultationHref(row.id, row.status)}
                          >
                            {presentation.action}
                          </Link>
                        </Button>
                        {row.status === "validated" && (
                          <FinalReportDownload consultationId={row.id} compact />
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        ) : (
          busy && <div aria-hidden="true" className="h-64 animate-pulse rounded-lg bg-muted/40" />
        )}
        <div className="mt-3 flex items-center justify-between gap-2 text-sm text-muted-foreground">
          <span>Página {ready ? data.page : filters.page}</span>
          <div className="flex gap-2">
            <Button
              variant="outline"
              className="h-9 px-3 text-xs"
              disabled={!ready || busy || data.page <= 1}
              onClick={() => {
                change({ page: data!.page - 1 })
                region.current?.focus()
              }}
            >
              <ArrowLeft aria-hidden="true" className="mr-1 h-4 w-4" />
              Anterior
            </Button>
            <Button
              variant="outline"
              className="h-9 px-3 text-xs"
              disabled={!ready || busy || data.page * 10 >= data.total}
              onClick={() => {
                change({ page: data!.page + 1 })
                region.current?.focus()
              }}
            >
              Siguiente
              <ArrowRight aria-hidden="true" className="ml-1 h-4 w-4" />
            </Button>
          </div>
        </div>
        <p className="mt-4 flex items-start gap-2 text-xs text-muted-foreground">
          <Info aria-hidden="true" className="h-4 w-4 shrink-0" />
          Los seguimientos previstos no son turnos confirmados.
        </p>
      </section>
    </div>
  )
}
