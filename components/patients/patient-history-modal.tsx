"use client"
import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { usePatientWorkspace } from "./list-memory"
import {
  initialHistoryFilters,
  type HistoryCard,
  type HistoryFilters,
} from "@/lib/patients/history"
import { documentLabel } from "@/lib/patients/presentation"
import { consultationHref } from "@/lib/home/dates"
import { PatientAvatar, ConsultationStatusBadge } from "./quick-patient"
import type { PatientDetails } from "@/lib/patients/details"

export function PatientHistoryModal({
  id,
  onClose,
  returnFocus,
  remember,
}: {
  id: string
  onClose: () => void
  returnFocus: () => void
  remember: () => void
}) {
  const memory = usePatientWorkspace()
  const [saved] = useState(() => memory?.get(id)?.history)
  const [filters, setFilters] = useState<HistoryFilters>(saved?.filters || initialHistoryFilters)
  const [expanded, setExpanded] = useState<string | null>(saved?.expanded || null)
  const [patient, setPatient] = useState<PatientDetails | null>(null)
  const [data, setData] = useState<{ rows: HistoryCard[]; total: number } | null>(null)
  const [error, setError] = useState(false)
  const [busy, setBusy] = useState(true)
  const [retry, setRetry] = useState(0)
  const body = useRef<HTMLDivElement>(null)
  const title = useRef<HTMLHeadingElement>(null)
  const restoring = useRef(true)
  const scroll = useRef(saved?.scroll || 0)
  function persist(focus?: string) {
    memory?.set(id, {
      ...memory.get(id),
      quickScroll: memory.get(id)?.quickScroll || 0,
      history: { filters, expanded, scroll: body.current?.scrollTop ?? scroll.current, focus },
    })
  }
  useEffect(() => {
    const controller = new AbortController()
    const date = new Date()
    if (filters.period === "month") date.setDate(1)
    if (filters.period === "year") date.setMonth(0, 1)
    date.setHours(0, 0, 0, 0)
    const until = new Date(date)
    if (filters.period === "month") until.setMonth(until.getMonth() + 1)
    if (filters.period === "year") until.setFullYear(until.getFullYear() + 1)
    Promise.all([
      fetch(`/api/patients/${id}`, {
        cache: "no-store",
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]),
      }).then(async (r) => {
        if (!r.ok) throw new Error()
        return r.json()
      }),
      fetch(`/api/patients/${id}/history`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: filters.status,
          sort: filters.sort,
          page: filters.page,
          from: filters.period === "all" ? undefined : date.toISOString(),
          until: filters.period === "all" ? undefined : until.toISOString(),
        }),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]),
      }).then(async (r) => {
        if (!r.ok) throw new Error()
        return r.json()
      }),
    ])
      .then(([p, d]) => {
        if (controller.signal.aborted || d.patientId !== id || p.patient?.id !== id) return
        setPatient(p.patient)
        setData(d)
        setError(false)
        setBusy(false)
        requestAnimationFrame(() => {
          if (controller.signal.aborted) return
          if (restoring.current) {
            if (body.current) body.current.scrollTop = scroll.current
            if (saved?.focus) document.getElementById(saved.focus)?.focus({ preventScroll: true })
            restoring.current = false
          } else if (body.current) body.current.scrollTop = 0
        })
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setError(true)
          setBusy(false)
        }
      })
    return () => controller.abort()
  }, [id, filters, retry, saved])
  function change(next: Partial<HistoryFilters>) {
    setFilters((f) => ({ ...f, ...next, page: next.page ?? 1 }))
    setExpanded(null)
    setBusy(true)
    setError(false)
    scroll.current = 0
    restoring.current = false
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) {
          persist()
          onClose()
        }
      }}
    >
      <DialogContent
        className="flex h-[100dvh] max-h-[100dvh] max-w-none flex-col gap-0 overflow-hidden bg-white p-0 sm:h-[min(850px,90dvh)] sm:max-w-5xl [&>button]:hidden"
        onOpenAutoFocus={(e) => {
          e.preventDefault()
          title.current?.focus()
        }}
        onCloseAutoFocus={(e) => {
          e.preventDefault()
          returnFocus()
        }}
      >
        <header className="panel-heading shrink-0 px-5 pb-3 pt-6 sm:px-7">
          <Button
            variant="ghost"
            size="icon"
            className="absolute right-3 top-3"
            aria-label="Cerrar modal"
            onClick={() => {
              persist()
              onClose()
            }}
          >
            ×
          </Button>
          <DialogTitle ref={title} tabIndex={-1} className="pr-6 text-2xl">
            Historial de consultas
          </DialogTitle>
          <DialogDescription className="sr-only">
            Consultas y resultados guardados del paciente.
          </DialogDescription>
          {patient && (
            <div className="my-3 flex items-center gap-4">
              <PatientAvatar name={patient.full_name} />
              <div className="min-w-0 break-words">
                <p className="text-xl font-semibold">
                  {patient.full_name || "Nombre no informado"}
                </p>
                <p className="text-sm text-muted-foreground">{documentLabel(patient)}</p>
              </div>
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-[1fr_auto_1fr]">
            <label className="text-sm">
              Período
              <select
                className="mt-1 min-h-11 w-full rounded-md border bg-white px-2"
                value={filters.period}
                onChange={(e) => change({ period: e.target.value as HistoryFilters["period"] })}
              >
                <option value="all">Todo el historial</option>
                <option value="month">Este mes</option>
                <option value="year">Este año</option>
              </select>
            </label>
            <div role="group" aria-label="Estado de consultas" className="flex items-end gap-1">
              {(
                [
                  ["all", "Todas"],
                  ["pending", "Por terminar"],
                  ["validated", "Validadas"],
                ] as const
              ).map(([value, label]) => (
                <Button
                  key={value}
                  variant="ghost"
                  aria-pressed={filters.status === value}
                  className={filters.status === value ? "bg-primary/15 text-primary" : ""}
                  onClick={() => change({ status: value })}
                >
                  {label}
                </Button>
              ))}
            </div>
            <label className="text-sm">
              Ordenar por
              <select
                className="mt-1 min-h-11 w-full rounded-md border bg-white px-2"
                value={filters.sort}
                onChange={(e) => change({ sort: e.target.value as HistoryFilters["sort"] })}
              >
                <option value="latest">Más recientes primero</option>
                <option value="oldest">Más antiguas primero</option>
              </select>
            </label>
          </div>
        </header>
        <div
          ref={body}
          onScroll={() => persist()}
          className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain border-t p-4 sm:px-7"
          aria-busy={busy}
        >
          {busy ? (
            <p role="status">Cargando historial…</p>
          ) : error ? (
            <div>
              <p role="alert">No se pudo cargar el historial.</p>
              <Button
                variant="outline"
                onClick={() => {
                  setBusy(true)
                  setRetry((n) => n + 1)
                }}
              >
                Reintentar historial
              </Button>
            </div>
          ) : !data?.rows.length ? (
            <p>No hay consultas para estos filtros.</p>
          ) : (
            data.rows.map((c) => (
              <article key={c.id} className="rounded-xl border p-4">
                <div className="grid gap-3 sm:grid-cols-[210px_1fr]">
                  <div className="space-y-2">
                    <p className="text-sm">
                      {new Date(c.created_at).toLocaleString("es-AR", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </p>
                    <ConsultationStatusBadge status={c.status} />
                  </div>
                  <div className="min-w-0 space-y-1 break-words">
                    <h2 className="font-semibold">{c.reason || "Motivo no registrado"}</h2>
                    <p className="text-xs text-muted-foreground">{c.source}</p>
                    {c.diagnoses.map((d, i) => (
                      <p key={i} className="text-sm">
                        <strong>{d.label}:</strong> {d.text}
                      </p>
                    ))}
                    {c.followup && <p className="text-sm">Seguimiento: {c.followup}</p>}
                    {c.referral && <p className="text-sm">{c.referral}</p>}
                  </div>
                </div>
                {expanded === c.id && (
                  <dl
                    id={`summary-${c.id}`}
                    className="mt-4 grid gap-4 rounded-lg bg-primary/5 p-4 sm:grid-cols-2"
                  >
                    {c.summary.map((s, i) => (
                      <div key={i} className="min-w-0">
                        <dt className="text-sm font-semibold">{s.label}</dt>
                        <dd className="mt-1 whitespace-pre-wrap break-words text-sm text-muted-foreground">
                          {s.text}
                        </dd>
                      </div>
                    ))}
                  </dl>
                )}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <Button
                    variant="ghost"
                    className="text-primary"
                    aria-expanded={expanded === c.id}
                    aria-controls={`summary-${c.id}`}
                    onClick={() => setExpanded(expanded === c.id ? null : c.id)}
                  >
                    {expanded === c.id ? "Ocultar resumen" : "Ver resumen"}
                  </Button>
                  <Button asChild variant="outline" className="text-primary">
                    <Link
                      id={`history-detail-${c.id}`}
                      href={consultationHref(c.id, c.status)}
                      onClick={() => {
                        persist(`history-detail-${c.id}`)
                        remember()
                      }}
                    >
                      Ver detalle completo →
                    </Link>
                  </Button>
                </div>
              </article>
            ))
          )}
        </div>
        <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t p-4">
          <Button
            variant="outline"
            onClick={() => {
              persist()
              onClose()
            }}
          >
            Cerrar
          </Button>
          <span className="text-xs text-muted-foreground" role="status">
            Página {filters.page}
            {data && !busy && !error ? ` · ${data.total} consultas` : ""}
          </span>
          <div className="flex gap-2">
            <Button
              variant="outline"
              disabled={busy || filters.page === 1}
              onClick={() => change({ page: filters.page - 1 })}
            >
              Anterior
            </Button>
            <Button
              variant="outline"
              disabled={busy || error || !data || filters.page * 5 >= data.total}
              onClick={() => change({ page: filters.page + 1 })}
            >
              Siguiente
            </Button>
          </div>
        </footer>
      </DialogContent>
    </Dialog>
  )
}
