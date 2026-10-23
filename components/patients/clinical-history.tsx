"use client"
import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { Check, ChevronDown, Clock3 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { NativeSelect } from "@/components/ui/native-select"
import { Skeleton } from "@/components/ui/skeleton"
import { StatusTag } from "@/components/ui/status-tag"
import { EmptyState } from "@/components/ui/empty-state"
import { usePatientWorkspace } from "./list-memory"
import { initialHistoryFilters, type HistoryCard, type HistoryFilters } from "@/lib/patients/history"
import { consultationHref } from "@/lib/home/dates"
import { withReturnTo } from "@/lib/ui-back"
import { cn } from "@/lib/utils"

const STATUS = [
  ["all", "Todas"],
  ["pending", "Por terminar"],
  ["validated", "Confirmadas"],
] as const

function moment(value: string, timeZone?: string) {
  const date = new Date(value)
  const day = new Intl.DateTimeFormat("es-AR", { timeZone, day: "numeric", month: "long", year: "numeric" }).format(date)
  const time = new Intl.DateTimeFormat("es-AR", { timeZone, hour: "2-digit", minute: "2-digit", hour12: false }).format(date)
  return `${day} · ${time}`
}
// Período en días del dispositivo, como en el historial anterior.
function period(filters: HistoryFilters) {
  if (filters.period === "all") return {}
  const from = new Date()
  if (filters.period === "month") from.setDate(1)
  else from.setMonth(0, 1)
  from.setHours(0, 0, 0, 0)
  const until = new Date(from)
  if (filters.period === "month") until.setMonth(until.getMonth() + 1)
  else until.setFullYear(until.getFullYear() + 1)
  return { from: from.toISOString(), until: until.toISOString() }
}

export function StatusOfConsultation({ status }: { status: HistoryCard["status"] }) {
  return status === "validated" ? (
    <StatusTag tone="success" icon={<Check aria-hidden="true" />}>Confirmada</StatusTag>
  ) : (
    <StatusTag tone="warning" icon={<Clock3 aria-hidden="true" />}>Por terminar</StatusTag>
  )
}

/** Historial de la ficha (mockup 06): filtros, estado en palabras y cada consulta desplegable con su resumen. */
export function ClinicalHistory({ patientId, timeZone }: { patientId: string; timeZone?: string }) {
  const workspace = usePatientWorkspace()
  const [saved] = useState(() => workspace?.get(patientId)?.history)
  const [filters, setFilters] = useState<HistoryFilters>(saved?.filters || initialHistoryFilters)
  const [expanded, setExpanded] = useState<string | null>(saved?.expanded || null)
  const [data, setData] = useState<{ rows: HistoryCard[]; total: number } | null>(null)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState(false)
  const [retry, setRetry] = useState(0)
  const restored = useRef(false)
  useEffect(() => {
    workspace?.set(patientId, {
      quickScroll: workspace.get(patientId)?.quickScroll || 0,
      history: { filters, expanded, scroll: 0 },
    })
  }, [workspace, patientId, filters, expanded])
  useEffect(() => {
    const abort = new AbortController()
    fetch(`/api/patients/${patientId}/history`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ page: filters.page, status: filters.status, sort: filters.sort, ...period(filters) }),
      cache: "no-store",
      signal: AbortSignal.any([abort.signal, AbortSignal.timeout(20000)]),
    })
      .then(async (r) => {
        if (!r.ok) throw Error()
        const d = await r.json()
        if (abort.signal.aborted || d.patientId !== patientId) return
        setData(d)
        setError(false)
        setBusy(false)
        if (!restored.current && saved?.focus) document.getElementById(saved.focus)?.focus({ preventScroll: true })
        restored.current = true
      })
      .catch(() => {
        if (!abort.signal.aborted) {
          setError(true)
          setBusy(false)
        }
      })
    return () => abort.abort()
  }, [patientId, filters, retry, saved])
  function change(next: Partial<HistoryFilters>) {
    setFilters((f) => ({ ...f, ...next, page: next.page ?? 1 }))
    setExpanded(null)
    setBusy(true)
    setError(false)
  }
  const pages = data ? Math.max(1, Math.ceil(data.total / 5)) : 1
  return (
    <section id="historial" aria-labelledby="historial-titulo" className="scroll-mt-24 space-y-4 rounded-card border border-line bg-surface p-5 shadow-card">
      <div className="space-y-0.5">
        <h2 id="historial-titulo" className="text-section">Historial</h2>
        <p className="text-body-sm text-ink-muted">
          Consultas confirmadas y por terminar, {filters.sort === "oldest" ? "de la más antigua a la más reciente" : "de la más reciente a la más antigua"}
        </p>
      </div>
      <div className="flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
        <div role="group" aria-label="Filtrar historial" className="flex flex-wrap gap-2">
          {STATUS.map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={filters.status === value}
              className={cn(
                "inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-body-sm font-semibold",
                filters.status === value ? "border-brand bg-brand-soft text-brand-ink" : "border-line-strong bg-surface hover:bg-surface-muted",
              )}
              onClick={() => change({ status: value })}
            >
              {filters.status === value && <Check className="size-4" aria-hidden="true" />}
              {label}
            </button>
          ))}
        </div>
        <div className="grid gap-3 min-[420px]:grid-cols-2 xl:flex">
          <label className="min-w-0 space-y-1 text-body-sm">
            <span className="block text-ink-muted">Período</span>
            <NativeSelect value={filters.period} onChange={(e) => change({ period: e.target.value as HistoryFilters["period"] })}>
              <option value="all">Todo el historial</option>
              <option value="month">Este mes</option>
              <option value="year">Este año</option>
            </NativeSelect>
          </label>
          <label className="min-w-0 space-y-1 text-body-sm">
            <span className="block text-ink-muted">Orden</span>
            <NativeSelect value={filters.sort} onChange={(e) => change({ sort: e.target.value as HistoryFilters["sort"] })}>
              <option value="latest">Más recientes primero</option>
              <option value="oldest">Más antiguas primero</option>
            </NativeSelect>
          </label>
        </div>
      </div>
      <div aria-busy={busy} className="space-y-3">
        {busy && !error ? (
          <div className="space-y-3">
            <p className="sr-only" role="status">Cargando historial</p>
            {[0, 1].map((i) => (
              <div key={i} aria-hidden="true" className="space-y-2 rounded-control border border-line p-4">
                <Skeleton className="h-3 w-1/3" />
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-6 w-28 rounded-full" />
              </div>
            ))}
          </div>
        ) : error ? (
          <div role="alert" className="flex flex-wrap items-center gap-3 rounded-control border border-danger-border bg-danger-soft px-4 py-3 text-body-sm text-danger-ink">
            <p className="min-w-0 flex-1 font-medium">No se pudo cargar el historial. Los filtros se conservan.</p>
            <Button variant="outline" onClick={() => { setBusy(true); setRetry((n) => n + 1) }}>
              Reintentar
            </Button>
          </div>
        ) : !data?.rows.length ? (
          <EmptyState
            title={filters.status === "all" && filters.period === "all" ? "Todavía no hay consultas" : "No hay consultas con estos filtros"}
            description={filters.status === "all" && filters.period === "all" ? "Cuando inicies una consulta con este paciente, aparece acá." : "Probá con otro estado o período."}
          />
        ) : (
          <ul className="space-y-3">
            {data.rows.map((c) => {
              const open = expanded === c.id
              return (
                <li key={c.id} className="rounded-control border border-line bg-surface">
                  <button
                    type="button"
                    id={`historia-${c.id}`}
                    aria-expanded={open}
                    aria-controls={`historia-${c.id}-detalle`}
                    className="flex w-full items-start gap-3 rounded-control px-4 py-3 text-left hover:bg-surface-muted"
                    onClick={() => setExpanded(open ? null : c.id)}
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-body-sm tabular-nums text-ink-muted">{moment(c.created_at, timeZone)}</p>
                      <p className="break-words text-body font-semibold">{c.reason || "Motivo no registrado"}</p>
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusOfConsultation status={c.status} />
                        <span className="text-body-sm text-ink-muted">{c.source}</span>
                      </div>
                    </div>
                    <ChevronDown aria-hidden="true" className={cn("mt-1 size-5 shrink-0 text-ink-muted transition-transform", open && "rotate-180")} />
                  </button>
                  {open && (
                    <div id={`historia-${c.id}-detalle`} className="space-y-4 border-t border-line px-4 py-4">
                      {c.summary.length ? (
                        <dl className="grid gap-x-6 gap-y-3 text-body-sm sm:grid-cols-[9rem_1fr]">
                          {c.summary.map((s) => (
                            <div key={s.label} className="contents">
                              <dt className="text-ink-muted">{s.label}</dt>
                              <dd className="min-w-0 whitespace-pre-wrap break-words">{s.text}</dd>
                            </div>
                          ))}
                        </dl>
                      ) : (
                        <p className="text-body-sm text-ink-muted">
                          {c.status === "validated" ? "La versión confirmada no tiene secciones con texto." : "Borrador sin finalizar. Se puede continuar desde la consulta."}
                        </p>
                      )}
                      <Button asChild variant="secondary" tone="brand">
                        <Link
                          href={withReturnTo(consultationHref(c.id), `/patients/${patientId}`)}
                          onClick={() =>
                            workspace?.set(patientId, {
                              quickScroll: workspace.get(patientId)?.quickScroll || 0,
                              history: { filters, expanded, scroll: 0, focus: `historia-${c.id}` },
                            })
                          }
                        >
                          {c.status === "validated" ? "Abrir consulta" : "Continuar consulta"}
                        </Link>
                      </Button>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </div>
      {data && !error && data.total > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
          <p className="text-body-sm text-ink-muted" role="status">
            {data.total === 1 ? "1 consulta" : `${data.total} consultas`}
            {pages > 1 && ` · página ${filters.page} de ${pages}`}
          </p>
          <div className="flex gap-2">
            <Button variant="outline" disabled={busy || filters.page === 1} onClick={() => change({ page: filters.page - 1 })}>
              Anterior
            </Button>
            <Button variant="outline" disabled={busy || filters.page >= pages} onClick={() => change({ page: filters.page + 1 })}>
              Siguiente
            </Button>
          </div>
        </div>
      )}
    </section>
  )
}
