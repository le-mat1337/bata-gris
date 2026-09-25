import { isCalendarDay, PENDING_STATUSES } from "@/lib/home/dates"
import type { ConsultationStatus } from "./types"
export const PERIODS = {
  month: "Este mes",
  previous: "Mes anterior",
  today: "Hoy",
  week: "Últimos 7 días",
  custom: "Elegir fechas",
  all: "Cualquier fecha",
} as const
export type ConsultationFilters = {
  query: string
  status?: string
  period: keyof typeof PERIODS
  from?: string
  to?: string
  sort: "latest" | "oldest"
  page: number
}
export type ConsultationDirectoryMemory = {
  filters: ConsultationFilters
  scroll: number
  focus?: string
}
export type ConsultationDirectory = {
  counts: { all: number; validated: number; pending: number }
  total: number
  page: number
  rows: {
    id: string
    created_at: string
    status: ConsultationStatus
    patient: { full_name: string | null; dni: string | null } | null
    follow_up_required: boolean | null
    follow_up_date: string | null
  }[]
}
export function periodBounds(filters: ConsultationFilters, day: string) {
  const date = new Date(day + "T12:00:00Z")
  const iso = (d: Date) => d.toISOString().slice(0, 10)
  switch (filters.period) {
    case "all":
      return {}
    case "custom":
      return { from: filters.from, to: filters.to }
    case "today":
      return { from: day, to: day }
    case "week":
      date.setUTCDate(date.getUTCDate() - 6)
      return { from: iso(date), to: day }
    default: {
      date.setUTCDate(1)
      if (filters.period === "previous") date.setUTCMonth(date.getUTCMonth() - 1)
      const from = iso(date)
      date.setUTCMonth(date.getUTCMonth() + 1)
      date.setUTCDate(0)
      return { from, to: iso(date) }
    }
  }
}
export function initialConsultationFilters(
  params: Record<string, string | undefined>,
): ConsultationFilters {
  const status = [
    "pending",
    "validated",
    "draft",
    "summarized",
    "ai_generated",
    "transcribed",
  ].includes(params.status || "")
    ? params.status
    : undefined
  const from = params.from && isCalendarDay(params.from) ? params.from : undefined
  const to = params.to && isCalendarDay(params.to) ? params.to : undefined
  const period =
    params.period && Object.hasOwn(PERIODS, params.period)
      ? (params.period as keyof typeof PERIODS)
      : from || to
        ? "custom"
        : status === "pending"
          ? "all"
          : "month"
  return {
    query: (params.query || "").slice(0, 150),
    status,
    period,
    from,
    to,
    sort: params.sort === "oldest" ? "oldest" : "latest",
    page: 1,
  }
}
export const DIRECTORY_LABELS: Record<ConsultationStatus, string> = {
  draft: "Sin completar",
  summarized: "Análisis pendiente",
  ai_generated: "Revisión pendiente",
  validated: "Validada",
  transcribed: "Formato anterior",
}

export type DirectoryRequest = {
  query: string
  status?: string
  from?: string
  to?: string
  sort: "latest" | "oldest"
  page: number
  timeZone: string
}
export type DirectoryCacheEntry = {
  request: DirectoryRequest
  data: ConsultationDirectory
  updatedAt: number
}
export const DIRECTORY_CACHE_TTL = 5 * 60 * 1000
/** Only complete result sets can be filtered locally; never filter a partial page. */
export function cachedDirectory(
  cache: Map<string, DirectoryCacheEntry>,
  request: DirectoryRequest,
): DirectoryCacheEntry | undefined {
  const exact = cache.get(JSON.stringify(request))
  if (exact) return exact
  for (const entry of [...cache.values()].sort((a, b) => b.updatedAt - a.updatedAt)) {
    const source = entry.request
    if (
      source.query !== request.query ||
      source.from !== request.from ||
      source.to !== request.to ||
      source.timeZone !== request.timeZone
    )
      continue
    const count =
      request.status === "validated"
        ? entry.data.counts.validated
        : request.status === "pending"
          ? entry.data.counts.pending
          : undefined
    if (count === 0)
      return { ...entry, request, data: { ...entry.data, rows: [], total: 0, page: 1 } }
    if (source.status || entry.data.rows.length !== entry.data.total) continue
    const rows = entry.data.rows.filter(
      (row) =>
        !request.status ||
        row.status === request.status ||
        (request.status === "pending" && PENDING_STATUSES.includes(row.status)),
    )
    if (request.sort !== source.sort) rows.reverse()
    return { ...entry, request, data: { ...entry.data, rows, total: rows.length, page: 1 } }
  }
}
