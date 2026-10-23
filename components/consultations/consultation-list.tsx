"use client"
import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { ArrowLeft, ArrowRight, CalendarDays, Check, ClipboardList, Info, Plus, Search, X } from "lucide-react"
import { NativeSelect } from "@/components/ui/native-select"
import { EmptyState } from "@/components/ui/empty-state"
import { Skeleton } from "@/components/ui/skeleton"
import { DayInput, isCompleteDay } from "@/components/ui/day-input"
import { PatientAvatar } from "@/components/patients/patient-avatar"
import { StatusOfConsultation } from "@/components/patients/clinical-history"
import { patientDocument } from "@/lib/ui-patient"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { NewConsultationButton } from "./new-consultation-dialog"
import { useDeviceCalendar } from "@/components/home/use-device-calendar"
import { useConsultationDirectoryMemory, useConsultationCache } from "@/components/patients/list-memory"
import { calendarLabel, consultationDate, consultationHref } from "@/lib/home/dates"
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
  const [attempt, setAttempt] = useState<{ key: string; revision: number; error: string } | null>(null)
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
  const chips = [
    { status: undefined, title: "Todas", count: "all" },
    { status: "pending", title: "Por terminar", count: "pending" },
    { status: "validated", title: "Confirmadas", count: "validated" },
  ] as const
  const periodText =
    filters.period === "all"
      ? "Cualquier fecha"
      : bounds.from || bounds.to
        ? `${bounds.from ? calendarLabel(bounds.from) : "Sin inicio"} – ${bounds.to ? calendarLabel(bounds.to) : "Sin fin"}`
        : "Elegí las fechas"
  const filtered = !!filters.query.trim() || !!filters.status || filters.period !== "all"
  const name = (row: ConsultationDirectory["rows"][number]) =>
    row.patient ? row.patient.full_name || "Paciente sin nombre informado" : "Consulta anónima"
  const when = (value: string) => (calendar ? consultationDate(value, calendar.day, calendar.timeZone) : "")
  const followUp = (row: ConsultationDirectory["rows"][number]) =>
    row.follow_up_required ? (
      row.follow_up_date ? (
        <span className="inline-flex items-center gap-1.5">
          <CalendarDays aria-hidden="true" className="size-4 shrink-0 text-brand-ink" />
          {calendarLabel(row.follow_up_date)}
        </span>
      ) : (
        "Sin fecha"
      )
    ) : (
      <span className="text-ink-muted">—</span>
    )
  const actions = (row: ConsultationDirectory["rows"][number], mobile = false) => {
    const id = `consultation-${mobile ? "m-" : ""}${row.id}`
    return row.status === "validated" ? (
      <div className="flex flex-wrap items-start justify-end gap-1">
        <Button asChild variant="ghost" tone="brand">
          <Link id={id} prefetch={false} onClick={() => remember(id)} href={consultationHref(row.id)}>
            Ver<span className="sr-only"> la consulta de {name(row)}</span>
          </Link>
        </Button>
        <FinalReportDownload consultationId={row.id} compact context={`de la consulta de ${name(row)}`} />
      </div>
    ) : (
      <Button asChild variant="secondary" tone="brand">
        <Link id={id} prefetch={false} onClick={() => remember(id)} href={consultationHref(row.id)}>
          Continuar<span className="sr-only"> la consulta de {name(row)}</span>
        </Link>
      </Button>
    )
  }
  return (
    <div className="mx-auto max-w-page space-y-6 px-4 py-6 sm:px-6 lg:py-8">
      <header className="space-y-1">
        <h1 className="text-title-sm sm:text-title">Consultas</h1>
        <p className="text-body text-ink-muted">Historial y actividad de tus consultas</p>
      </header>
      <section ref={region} tabIndex={-1} aria-label="Historial de consultas" className="space-y-4 outline-none">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative min-w-0 flex-1">
            <Search aria-hidden="true" className="absolute left-4 top-1/2 size-4 -translate-y-1/2 text-ink-muted" />
            <input
              aria-label="Buscar por nombre, apellido o documento"
              placeholder="Buscar por nombre, apellido o documento"
              value={query}
              maxLength={150}
              autoComplete="off"
              className="field-input pl-11 pr-12"
              onChange={(e) => {
                setData(data)
                setQuery(e.target.value)
              }}
            />
            {query && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Limpiar búsqueda"
                className="absolute right-0 top-0"
                onClick={() => {
                  setData(data)
                  setQuery("")
                }}
              >
                <X aria-hidden="true" className="size-4" />
              </Button>
            )}
          </div>
          <div className="flex flex-wrap gap-3">
            <label className="flex items-center gap-2 text-body-sm">
              <span className="shrink-0 text-ink-muted">Período</span>
              <NativeSelect
                value={filters.period}
                className="w-auto min-w-[10rem]"
                onChange={(e) => change({ period: e.target.value as ConsultationFilters["period"] })}
              >
                {Object.entries(PERIODS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </NativeSelect>
            </label>
            <label className="flex items-center gap-2 text-body-sm">
              <span className="shrink-0 text-ink-muted">Orden</span>
              <NativeSelect
                className="w-auto min-w-[12rem]"
                value={filters.sort}
                onChange={(e) => change({ sort: e.target.value as ConsultationFilters["sort"] })}
              >
                <option value="latest">Más recientes primero</option>
                <option value="oldest">Más antiguas primero</option>
              </NativeSelect>
            </label>
          </div>
        </div>
        {filters.period === "custom" && (
          <div className="flex flex-wrap items-end gap-6 rounded-card border border-line bg-surface p-4">
            {(["from", "to"] as const).map((key) => (
              <fieldset key={key} className="space-y-1.5">
                <legend className="text-body-sm font-semibold">{key === "from" ? "Desde" : "Hasta"}</legend>
                <DayInput
                  id={`periodo-${key}`}
                  value={filters[key] || ""}
                  invalid={invalidDates}
                  onChange={(value) => {
                    if (!value || isCompleteDay(value)) change({ [key]: value || undefined })
                  }}
                />
              </fieldset>
            ))}
            {invalidDates && (
              <p role="status" className="text-body-sm font-medium text-danger-ink">
                Elegí al menos una fecha y un intervalo válido.
              </p>
            )}
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div role="group" aria-label="Estado" className="flex flex-wrap gap-2">
            {chips.map((chip) => {
              const selected = filters.status === chip.status
              return (
                <button
                  key={chip.count}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => change({ status: chip.status })}
                  className={cn(
                    "inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-body-sm font-semibold",
                    selected ? "border-brand bg-brand-soft text-brand-ink" : "border-line-strong bg-surface hover:bg-surface-muted",
                  )}
                >
                  {selected && <Check aria-hidden="true" className="size-4" />}
                  {chip.title}
                  <span className="tabular-nums text-ink-muted">{data && !invalidDates ? data.counts[chip.count] : "—"}</span>
                </button>
              )
            })}
          </div>
          <p className="text-body-sm text-ink-muted">{periodText}</p>
        </div>
        {filters.status && !["pending", "validated"].includes(filters.status) && (
          <p className="text-body-sm">
            Estado: {DIRECTORY_LABELS[filters.status as keyof typeof DIRECTORY_LABELS]}{" "}
            <button className="ml-2 font-semibold text-brand-ink underline" onClick={() => change({ status: undefined })}>
              Ver todos los estados
            </button>
          </p>
        )}
        <p aria-live="polite" className="sr-only">
          {invalidDates
            ? "Completá el período para consultar."
            : busy && !data
              ? "Cargando consultas…"
              : error
                ? "Listado no disponible"
                : data
                  ? `Mostrando ${data.total ? (data.page - 1) * 10 + 1 : 0}–${Math.min(data.page * 10, data.total)} de ${data.total} consultas`
                  : ""}
        </p>
        {error && !busy && !invalidDates ? (
          <div role="alert" className="flex flex-wrap items-center gap-3 rounded-control border border-danger-border bg-danger-soft px-4 py-3 text-body-sm text-danger-ink">
            <p className="min-w-0 flex-1 font-medium">{error}</p>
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
          data.counts.all === 0 && !filtered ? (
            <EmptyState
              icon={<ClipboardList />}
              title="Todavía no registraste consultas"
              description="Empezá con «Nueva consulta»: elegís o creás la ficha, grabás y revisás antes de finalizar."
              action={
                <NewConsultationButton>
                  <Plus aria-hidden="true" />
                  Nueva consulta
                </NewConsultationButton>
              }
            />
          ) : (
            <EmptyState
              icon={<Search />}
              title="Ninguna consulta coincide"
              description={`No hay consultas${filters.status === "pending" ? " por terminar" : filters.status === "validated" ? " confirmadas" : ""}${filters.query.trim() ? ` de «${filters.query.trim()}»` : ""}${filters.period === "all" ? "" : ` entre ${periodText.replace(" – ", " y ")}`}.`}
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  <Button
                    variant="outline"
                    onClick={() => {
                      setQuery("")
                      change({ query: "", status: undefined })
                    }}
                  >
                    <X aria-hidden="true" />
                    Quitar filtros
                  </Button>
                  {filters.period !== "all" && (
                    <Button variant="outline" onClick={() => change({ period: "all" })}>
                      Ver cualquier fecha
                    </Button>
                  )}
                </div>
              }
            />
          )
        ) : ready ? (
          <>
            <div className="hidden overflow-hidden rounded-card border border-line bg-surface md:block">
              <table className="w-full table-fixed text-left">
                <caption className="sr-only">Consultas del período</caption>
                <thead className="bg-surface-muted">
                  <tr className="text-meta uppercase tracking-wide text-ink-muted">
                    <th className="w-[16%] px-4 py-3 font-medium">Fecha y hora</th>
                    <th className="w-[30%] px-4 py-3 font-medium">Paciente</th>
                    <th className="w-[16%] px-4 py-3 font-medium">Estado</th>
                    <th className="w-[18%] px-4 py-3 font-medium">Seguimiento previsto</th>
                    <th className="px-4 py-3">
                      <span className="sr-only">Acciones</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((row) => (
                    <tr key={row.id} className="border-t border-line hover:bg-surface-muted">
                      <td className="px-4 py-3 text-body-sm tabular-nums">{when(row.created_at)}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <PatientAvatar name={row.patient?.full_name ?? null} size="sm" />
                          <div className="min-w-0">
                            <p className="break-words font-semibold">{name(row)}</p>
                            <p className="text-body-sm tabular-nums text-ink-muted">
                              {row.patient ? patientDocument(row.patient) : "Sin paciente asociado"}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <StatusOfConsultation status={row.status} />
                      </td>
                      <td className="px-4 py-3 text-body-sm">{followUp(row)}</td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end">{actions(row)}</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="divide-y divide-line rounded-card border border-line bg-surface md:hidden">
              {data.rows.map((row) => (
                <li key={row.id} className="space-y-3 p-4">
                  <div className="flex items-start gap-3">
                    <PatientAvatar name={row.patient?.full_name ?? null} size="sm" />
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="break-words text-body font-semibold">{name(row)}</p>
                      <p className="text-body-sm text-ink-muted">
                        <span className="whitespace-nowrap tabular-nums">
                          {row.patient ? patientDocument(row.patient) : "Sin paciente asociado"}
                        </span>
                        <span className="hidden sm:inline"> · </span>
                        <span className="block tabular-nums sm:inline">{when(row.created_at)}</span>
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusOfConsultation status={row.status} />
                        {row.follow_up_required && (
                          <span className="text-body-sm text-ink-muted">Seguimiento: {followUp(row)}</span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex justify-end">{actions(row, true)}</div>
                </li>
              ))}
            </ul>
          </>
        ) : (
          busy && (
            <div aria-hidden="true" className="space-y-2 rounded-card border border-line bg-surface p-4">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          )
        )}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-body-sm text-ink-muted">
            {ready && data.total
              ? `Mostrando ${(data.page - 1) * 10 + 1}–${Math.min(data.page * 10, data.total)} de ${data.total}`
              : ""}
            {busy && data && !invalidDates && <span className="ml-2">· Actualizando…</span>}
          </p>
          <div className="flex gap-2">
            <Button
              variant="outline"
              disabled={!ready || busy || data.page <= 1}
              onClick={() => {
                change({ page: data!.page - 1 })
                region.current?.focus()
              }}
            >
              <ArrowLeft aria-hidden="true" />
              Anterior
            </Button>
            <Button
              variant="outline"
              disabled={!ready || busy || data.page * 10 >= data.total}
              onClick={() => {
                change({ page: data!.page + 1 })
                region.current?.focus()
              }}
            >
              Siguiente
              <ArrowRight aria-hidden="true" />
            </Button>
          </div>
        </div>
        <p className="flex items-start gap-2 text-body-sm text-ink-muted">
          <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          Los seguimientos previstos son fechas sugeridas, no turnos confirmados.
        </p>
      </section>
    </div>
  )
}
