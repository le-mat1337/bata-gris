"use client"
import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { ArrowRight, CalendarDays, FileText, Pencil } from "lucide-react"
import { SheetDescription, SheetTitle } from "@/components/ui/sheet"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { contactOwnerLabel } from "@/lib/patients/presentation"
import { usePatientWorkspace, useViewCache } from "./list-memory"
import { peekView, readView, storeView } from "@/lib/view-cache"
import { consultationDate, consultationHref } from "@/lib/home/dates"
import { patientAge, patientCoverage, type DirectoryPatient, type BriefConsultation } from "@/lib/patients/directory"
import { dayInWords, patientDocument } from "@/lib/ui-patient"
import { withReturnTo } from "@/lib/ui-back"
import { PatientAvatar } from "./patient-avatar"
import { StatusOfConsultation } from "./clinical-history"
import { StartPatientConsultation } from "./start-consultation"

export { PatientAvatar } from "./patient-avatar"

type Cursor = { date: string; id: string }
type QuickData = {
  patient: DirectoryPatient
  history: BriefConsultation[] | null
  followup: BriefConsultation[] | null
  followupTotal: number | null
  next: Cursor | null
}
const ghost = "inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-control px-3 text-body-sm font-semibold text-brand-ink hover:bg-brand-soft"

/** Vista rápida del paciente dentro del panel lateral (mockup 05). El historial completo vive en la ficha. */
export function QuickPatient({
  id,
  day,
  timeZone,
  remember,
  starting,
  setStarting,
  onEdit,
  revision = 0,
  fallbackName,
}: {
  onEdit: (opener: HTMLElement) => void
  revision?: number
  fallbackName?: string | null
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
  const cacheKey = JSON.stringify(["quick-patient", id, day])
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
        const merged = { ...data, followup: [...(data.followup ?? []), ...d.followup], next: d.next }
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
      Reintentar
    </Button>
  )
  const p = data?.patient
  const name = p?.full_name || fallbackName || "Nombre no informado"
  return (
    <div className="flex min-h-0 flex-1 flex-col" onClickCapture={remember}>
      <div className="flex shrink-0 items-center gap-3 border-b border-line px-5 py-4 pr-14">
        <PatientAvatar name={p?.full_name ?? fallbackName ?? null} />
        <div className="min-w-0">
          <SheetTitle className="break-words text-section leading-tight">{name}</SheetTitle>
          <SheetDescription className="text-body-sm tabular-nums text-ink-muted">
            {p ? `${patientAge(p, day)} · ${patientDocument(p)}` : "Vista rápida del paciente"}
          </SheetDescription>
        </div>
      </div>
      <div
        ref={scrollBody}
        data-testid="quick-scroll"
        className="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain px-5 py-5"
        onScroll={(e) => workspace?.set(id, { ...workspace.get(id), quickScroll: e.currentTarget.scrollTop })}
      >
        {error ? (
          <div role="alert" className="space-y-3 rounded-control border border-danger-border bg-danger-soft p-4 text-body-sm text-danger-ink">
            <p className="font-medium">No se pudo cargar la vista rápida.</p>
            {retryButton}
          </div>
        ) : !p || !data ? (
          <div className="space-y-4">
            <p role="status" className="sr-only">Cargando vista rápida</p>
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-16 w-full" />
          </div>
        ) : (
          <>
            <section aria-labelledby="quick-datos" className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 id="quick-datos" className="text-block">Datos</h3>
                <button id="quick-edit-data" type="button" className={`${ghost} -mr-3`} onClick={(e) => onEdit(e.currentTarget)}>
                  <Pencil className="size-4" aria-hidden="true" />
                  Editar<span className="sr-only"> datos del paciente</span>
                </button>
              </div>
              <dl className="grid grid-cols-[7.5rem_1fr] gap-x-4 gap-y-2 text-body-sm">
                <dt className="text-ink-muted">Nacimiento</dt>
                <dd className="font-medium">{p.birth_date ? dayInWords(p.birth_date) : "No informado"}</dd>
                <dt className="text-ink-muted">Cobertura</dt>
                <dd className="break-words font-medium">{patientCoverage(p)}</dd>
                <dt className="text-ink-muted">Contacto</dt>
                <dd className="min-w-0 break-words font-medium">
                  {p.phone || p.email ? (
                    <>
                      {p.phone && <span className="block tabular-nums">{p.phone}</span>}
                      {p.email && <span className="block break-all">{p.email}</span>}
                      {p.contact_owner === "responsible" && <span className="block text-ink-muted">{contactOwnerLabel(p)}</span>}
                    </>
                  ) : (
                    "Sin contacto registrado"
                  )}
                </dd>
                {p.locality && (
                  <>
                    <dt className="text-ink-muted">Localidad</dt>
                    <dd className="break-words font-medium">{p.locality}</dd>
                  </>
                )}
              </dl>
            </section>
            <section aria-labelledby="quick-ultimas" className="space-y-2">
              <h3 id="quick-ultimas" className="text-block">Últimas consultas</h3>
              {data.history === null ? (
                <div role="alert" className="space-y-2 text-body-sm">
                  <p>No se pudo cargar el historial.</p>
                  {retryButton}
                </div>
              ) : data.history.length === 0 ? (
                <p className="text-body-sm text-ink-muted">Sin consultas todavía.</p>
              ) : (
                <ul className="divide-y divide-line rounded-control border border-line">
                  {data.history.map((c) => (
                    <li key={c.id} className="flex items-center gap-3 p-3">
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="text-body-sm font-medium tabular-nums">{consultationDate(c.created_at, day, timeZone)}</p>
                        <StatusOfConsultation status={c.status} />
                      </div>
                      <Link className={`${ghost} -mr-1`} href={withReturnTo(consultationHref(c.id), "/patients")}>
                        {c.status === "validated" ? "Ver" : "Continuar"}
                        <span className="sr-only"> la consulta de {consultationDate(c.created_at, day, timeZone).toLowerCase()}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
              <Link href={`/patients/${id}#historial`} className="inline-flex min-h-11 items-center gap-1.5 text-body-sm font-semibold text-brand-ink hover:underline">
                Ver el historial en la ficha
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </section>
            <section aria-labelledby="quick-seguimiento" className="space-y-2">
              <h3 id="quick-seguimiento" className="text-block">Seguimiento previsto</h3>
              {data.followup === null ? (
                <div role="alert" className="space-y-2 text-body-sm">
                  <p>No se pudieron cargar los seguimientos.</p>
                  {retryButton}
                </div>
              ) : data.followup.length === 0 ? (
                <p className="text-body-sm text-ink-muted">Sin seguimientos previstos.</p>
              ) : (
                <>
                  <ul className="space-y-2">
                    {(expanded ? data.followup : data.followup.slice(0, 1)).map((c) => (
                      <li key={c.id} className="flex items-start gap-3 rounded-control bg-surface-muted p-3">
                        <CalendarDays className="mt-0.5 size-4 shrink-0 text-brand-ink" aria-hidden="true" />
                        <div className="min-w-0 flex-1">
                          <p className="text-body-sm font-semibold first-letter:uppercase">{dayInWords(c.follow_up_date!)}</p>
                          <p className="text-body-sm text-ink-muted">Fecha sugerida en la consulta, no es un turno confirmado.</p>
                        </div>
                        <Link className={`${ghost} -mr-1`} href={withReturnTo(consultationHref(c.id), "/patients")}>
                          Ver<span className="sr-only"> consulta de origen</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                  {(data.followupTotal ?? 0) > 1 && (
                    <Button variant="ghost" tone="brand" className="-ml-3" onClick={() => setExpanded(!expanded)}>
                      {expanded ? "Ocultar otros seguimientos" : `Ver otros seguimientos (${data.followupTotal! - 1})`}
                    </Button>
                  )}
                  {expanded && data.next && (
                    <Button variant="outline" disabled={moreBusy} onClick={more}>
                      {moreBusy ? "Cargando…" : moreError ? "Reintentar seguimientos" : "Cargar más seguimientos"}
                    </Button>
                  )}
                  {moreError && <p role="alert" className="text-body-sm text-danger-ink">No se pudieron cargar más seguimientos.</p>}
                </>
              )}
            </section>
          </>
        )}
      </div>
      <div className="grid shrink-0 grid-cols-2 gap-2 border-t border-line px-5 py-4">
        <Button asChild variant="outline">
          <Link href={`/patients/${id}`}>
            <FileText aria-hidden="true" />
            Ver ficha completa
          </Link>
        </Button>
        <StartPatientConsultation patientId={id} disabled={starting} onPendingChange={setStarting} />
      </div>
    </div>
  )
}
