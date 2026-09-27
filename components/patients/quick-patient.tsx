"use client"
import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { documentLabel, contactOwnerLabel } from "@/lib/patients/presentation"
import { usePatientWorkspace, useViewCache } from "./list-memory"
import { peekView, readView, storeView } from "@/lib/view-cache"
import { CalendarDays, Pencil } from "lucide-react"
import { Button } from "@/components/ui/button"
import { StartPatientConsultation } from "./patient-editor"
import { calendarLabel, consultationDate, consultationHref } from "@/lib/home/dates"
import { CONSULTATION_PRESENTATION } from "@/lib/consultations/presentation"
import {
  initials,
  patientAge,
  patientCoverage,
  type DirectoryPatient,
  type BriefConsultation,
} from "@/lib/patients/directory"

type Cursor = { date: string; id: string }
type QuickData = {
  patient: DirectoryPatient
  history: BriefConsultation[] | null
  followup: BriefConsultation[] | null
  followupTotal: number | null
  next: Cursor | null
}
export function PatientAvatar({ name }: { name: string | null }) {
  return (
    <span
      aria-hidden="true"
      className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary/10 text-lg font-semibold text-primary"
    >
      {initials(name)}
    </span>
  )
}
export function ConsultationStatusBadge({ status }: { status: BriefConsultation["status"] }) {
  const p = CONSULTATION_PRESENTATION[status]
  return (
    <span className={`inline-block rounded-md px-2 py-1 text-xs font-medium ${p.className}`}>{p.label}</span>
  )
}
export function QuickPatient({
  id,
  day,
  timeZone,
  remember,
  starting,
  setStarting,
  onOpen,
  revision = 0,
  hideStart = false,
  excludeConsultationId,
  cacheScope,
}: {
  onOpen: (mode: "read" | "edit" | "history", opener: HTMLElement) => void
  revision?: number
  hideStart?: boolean
  excludeConsultationId?: string
  cacheScope?: string
  id: string
  day: string
  timeZone: string
  remember: () => void
  starting: boolean
  setStarting: (value: boolean) => void
}) {
  const cache = useViewCache()
  const workspace = usePatientWorkspace()
  const scrollBody = useRef<HTMLDivElement>(null)
  const scrollRestored = useRef(false)
  const cacheKey = JSON.stringify(["quick-patient", id, day, ...(cacheScope ? [cacheScope] : [])])
  const [data, setData] = useState<QuickData | null>(() => peekView<QuickData>(cache, cacheKey) || null)
  const [error, setError] = useState(false)
  const [retry, setRetry] = useState(0)
  const [expanded, setExpanded] = useState(false)
  const [moreBusy, setMoreBusy] = useState(false)
  const [moreError, setMoreError] = useState(false)
  const moreLock = useRef(false)
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    const controller = new AbortController()
    readView<QuickData>(
      cache,
      cacheKey,
      () =>
        fetch(`/api/patients/${id}/quick`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ day }),
          cache: "no-store",
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]),
        }).then(async (r) => {
          if (!r.ok) throw new Error()
          return r.json()
        }),
      controller.signal,
    )
      .then((d) => {
        if (!controller.signal.aborted && d.patient.id === id) {
          setData(d)
          setError(false)
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true)
      })
    return () => {
      alive.current = false
      controller.abort()
    }
  }, [id, day, retry, cache, cacheKey, revision])
  useEffect(() => {
    if (data && !scrollRestored.current && scrollBody.current) {
      scrollBody.current.scrollTop = workspace?.get(id)?.quickScroll || 0
      scrollRestored.current = true
    }
  }, [data, id, workspace])
  async function more() {
    if (!data?.next || moreLock.current) return
    moreLock.current = true
    setMoreBusy(true)
    setMoreError(false)
    try {
      const r = await fetch(`/api/patients/${id}/quick`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ day, cursor: data.next }),
        cache: "no-store",
        signal: AbortSignal.timeout(20000),
      })
      if (!r.ok) throw new Error()
      const d: QuickData = await r.json()
      if (!d.followup) throw new Error()
      if (alive.current && d.patient.id === id) {
        const merged = {
          ...data,
          followup: [...(data.followup ?? []), ...d.followup],
          next: d.next,
        }
        storeView(cache, cacheKey, merged)
        setData(merged)
      }
    } catch {
      if (alive.current) setMoreError(true)
    } finally {
      moreLock.current = false
      if (alive.current) setMoreBusy(false)
    }
  }
  const retryButton = (
    <Button
      variant="outline"
      onClick={() => {
        cache.delete(cacheKey)
        setError(false)
        setRetry((n) => n + 1)
      }}
    >
      Reintentar ficha
    </Button>
  )
  if (error)
    return (
      <div className="space-y-3 p-4">
        <p role="alert">No se pudo cargar la ficha.</p>
        {retryButton}
      </div>
    )
  if (!data)
    return (
      <p role="status" className="p-4">
        Cargando ficha…
      </p>
    )
  const p = data.patient
  const history = data.history?.filter((c) => c.id !== excludeConsultationId) ?? null
  const linkClass =
    "inline-flex min-h-11 items-center gap-2 rounded-md bg-secondary px-2 text-sm font-medium text-secondary-foreground hover:bg-accent"
  return (
    <div className="flex min-h-0 flex-1 flex-col" onClickCapture={remember}>
      <div className="flex shrink-0 items-center gap-3 border-b px-4 pb-4 pt-1">
        <PatientAvatar name={p.full_name} />
        <div className="min-w-0">
          <h3 className="break-words text-xl font-bold leading-tight">
            {p.full_name || "Nombre no informado"}
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            {patientAge(p, day)} · {documentLabel(p)}
          </p>
        </div>
      </div>
      <div
        ref={scrollBody}
        data-testid="quick-scroll"
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 [scrollbar-width:thin] [scrollbar-color:var(--quick-scroll-thumb)_transparent] [--quick-scroll-thumb:#a8b8bb]"
        onScroll={(e) => workspace?.set(id, { ...workspace.get(id), quickScroll: e.currentTarget.scrollTop })}
      >
        <section className="border-b py-3 last:border-b-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold">Datos del paciente</h3>
            <button
              id="quick-edit-data"
              className={linkClass}
              onClick={(e) => onOpen("edit", e.currentTarget)}
            >
              <Pencil className="size-4" />
              Editar datos
            </button>
          </div>
          <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
            <div className="min-w-0">
              <dt className="text-xs text-muted-foreground">Nacimiento</dt>
              <dd className="mt-1 font-medium">
                {p.birth_date ? calendarLabel(p.birth_date) : "No informado"}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-xs text-muted-foreground">Cobertura</dt>
              <dd className="mt-1 break-words font-medium">
                <span
                  className={
                    p.coverage_status === "with_coverage" ? "coverage-badge" : "text-muted-foreground"
                  }
                >
                  {patientCoverage(p)}
                </span>
              </dd>
            </div>
            {p.phone && (
              <div className="min-w-0">
                <dt className="text-xs text-muted-foreground">Teléfono</dt>
                <dd className="mt-1 break-words font-medium">{p.phone}</dd>
              </div>
            )}
            {p.email && (
              <div className="col-span-2 min-w-0">
                <dt className="text-xs text-muted-foreground">Email</dt>
                <dd className="mt-1 break-all font-medium">{p.email}</dd>
              </div>
            )}
            {p.locality && (
              <div className="col-span-2 min-w-0">
                <dt className="text-xs text-muted-foreground">Localidad</dt>
                <dd className="mt-1 break-words font-medium">{p.locality}</dd>
              </div>
            )}
            {p.contact_owner === "responsible" && (
              <div className="col-span-2 min-w-0">
                <dt className="text-xs text-muted-foreground">Contacto del responsable</dt>
                <dd className="mt-1 break-words font-medium">{contactOwnerLabel(p)}</dd>
              </div>
            )}
          </dl>
          {!p.phone && !p.email && (
            <p className="mt-3 text-xs text-muted-foreground">Sin contacto registrado.</p>
          )}
          <button
            id="quick-read-data"
            className={`${linkClass} mt-1`}
            onClick={(e) => onOpen("read", e.currentTarget)}
          >
            Ver todos los datos →
          </button>
        </section>
        <section className="border-b py-3 last:border-b-0">
          <h3 className="mb-2 font-semibold">Últimas consultas</h3>
          {history === null ? (
            <div>
              <p role="alert">No se pudo cargar el historial.</p>
              {retryButton}
            </div>
          ) : history.length === 0 ? (
            <p className="text-sm text-muted-foreground">Sin consultas</p>
          ) : (
            history.map((c) => (
              <div
                key={c.id}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-lg bg-muted/40 px-3 py-2 text-sm [&+div]:mt-2"
              >
                <div className="space-y-1">
                  <p>{consultationDate(c.created_at, day, timeZone)}</p>
                  <ConsultationStatusBadge status={c.status} />
                </div>
                <Link
                  className={`${linkClass} max-w-40 justify-end text-right`}
                  href={consultationHref(c.id, c.status)}
                >
                  {CONSULTATION_PRESENTATION[c.status].action} →
                </Link>
              </div>
            ))
          )}
          <button
            id="quick-history"
            className={`${linkClass} mt-2`}
            onClick={(e) => onOpen("history", e.currentTarget)}
          >
            Ver historial completo →
          </button>
        </section>
        <section className="border-b py-3 last:border-b-0">
          <h3 className="mb-1 font-semibold">Seguimiento previsto</h3>
          {data.followup === null ? (
            <div>
              <p role="alert">No se pudieron cargar los seguimientos.</p>
              {retryButton}
            </div>
          ) : data.followup.length === 0 ? (
            <p className="text-sm text-muted-foreground">Sin seguimientos previstos</p>
          ) : (
            <>
              {(expanded ? data.followup : data.followup.slice(0, 1)).map((c) => (
                <div key={c.id} className="flex gap-3">
                  <CalendarDays className="mt-3 size-5 shrink-0 text-blue-700" />
                  <div>
                    <Link
                      className={`${linkClass} max-w-40 justify-end text-right`}
                      href={consultationHref(c.id, c.status)}
                    >
                      {calendarLabel(c.follow_up_date!)} · Ver consulta
                    </Link>
                    <p className="text-xs text-muted-foreground">
                      Fecha prevista, no es un turno confirmado.
                    </p>
                  </div>
                </div>
              ))}
              {(data.followupTotal ?? 0) > 1 && (
                <Button
                  variant="ghost"
                  className="h-auto min-h-11 whitespace-normal px-0 text-primary"
                  onClick={() => setExpanded(!expanded)}
                >
                  {expanded
                    ? "Ocultar otros seguimientos"
                    : `Ver otros seguimientos (${data.followupTotal! - 1})`}
                </Button>
              )}
              {expanded && data.next && (
                <Button variant="outline" disabled={moreBusy} onClick={more}>
                  {moreBusy ? "Cargando…" : moreError ? "Reintentar seguimientos" : "Cargar más seguimientos"}
                </Button>
              )}
              {moreError && <p role="alert">No se pudieron cargar más seguimientos.</p>}
            </>
          )}
        </section>
      </div>
      {!hideStart && (
        <div className="shrink-0 border-t bg-white px-4 py-3 [&_button]:w-full [&_button]:bg-primary [&_button]:text-primary-foreground">
          <StartPatientConsultation
            patientId={id}
            compact
            label="＋ Nueva consulta"
            disabled={starting}
            onPendingChange={setStarting}
          />
        </div>
      )}
    </div>
  )
}
