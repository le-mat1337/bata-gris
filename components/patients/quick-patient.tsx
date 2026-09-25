"use client"
import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { documentLabel, contactOwnerLabel } from "@/lib/patients/presentation"
import { useViewCache } from "./list-memory"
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
    <span className={`inline-block rounded-md px-2 py-1 text-xs font-medium ${p.className}`}>
      {p.label}
    </span>
  )
}
export function QuickPatient({
  id,
  day,
  timeZone,
  remember,
  starting,
  setStarting,
}: {
  id: string
  day: string
  timeZone: string
  remember: () => void
  starting: boolean
  setStarting: (value: boolean) => void
}) {
  const cache = useViewCache()
  const cacheKey = JSON.stringify(["quick-patient", id, day])
  const [data, setData] = useState<QuickData | null>(
    () => peekView<QuickData>(cache, cacheKey) || null,
  )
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
  }, [id, day, retry, cache, cacheKey])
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
      <div className="space-y-3">
        <p role="alert">No se pudo cargar la ficha.</p>
        {retryButton}
      </div>
    )
  if (!data) return <p role="status">Cargando ficha…</p>
  const p = data.patient
  const linkClass =
    "inline-flex min-h-11 items-center gap-2 text-sm font-medium text-primary underline-offset-4 hover:underline"
  return (
    <div className="space-y-5" onClickCapture={remember}>
      <div className="flex items-center gap-4">
        <PatientAvatar name={p.full_name} />
        <div className="min-w-0">
          <h3 className="break-words text-2xl font-bold leading-tight">
            {p.full_name || "Nombre no informado"}
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            {patientAge(p, day)} · {documentLabel(p)}
          </p>
        </div>
      </div>
      <section className="border-t pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold">Datos del paciente</h3>
          <Link className={linkClass} href={`/patients/${id}#datos`}>
            <Pencil className="size-4" />
            Editar datos
          </Link>
        </div>
        <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-5 gap-y-2 text-sm">
          <dt className="text-muted-foreground">Titular del contacto</dt>
          <dd>{contactOwnerLabel(p)}</dd>
          <dt className="text-muted-foreground">Nacimiento</dt>
          <dd>{p.birth_date ? calendarLabel(p.birth_date) : "No informado"}</dd>
          <dt className="text-muted-foreground">Cobertura</dt>
          <dd className="break-words">{patientCoverage(p)}</dd>
          {p.phone && (
            <>
              <dt className="text-muted-foreground">Teléfono</dt>
              <dd className="break-words">{p.phone}</dd>
            </>
          )}
          {p.email && (
            <>
              <dt className="text-muted-foreground">Email</dt>
              <dd className="break-all">{p.email}</dd>
            </>
          )}
        </dl>
        {!p.phone && !p.email && (
          <p className="mt-2 text-sm text-muted-foreground">Sin datos de contacto registrados.</p>
        )}
      </section>
      <section className="border-t pt-4">
        <h3 className="mb-2 font-semibold">Últimas consultas</h3>
        {data.history === null ? (
          <div>
            <p role="alert">No se pudo cargar el historial.</p>
            {retryButton}
          </div>
        ) : data.history.length === 0 ? (
          <p className="text-sm text-muted-foreground">Sin consultas</p>
        ) : (
          data.history.map((c) => (
            <div
              key={c.id}
              className="flex flex-wrap items-center justify-between gap-2 border-b py-2 text-sm"
            >
              <div className="space-y-1">
                <p>{consultationDate(c.created_at, day, timeZone)}</p>
                <ConsultationStatusBadge status={c.status} />
              </div>
              <Link className={linkClass} href={consultationHref(c.id, c.status)}>
                {CONSULTATION_PRESENTATION[c.status].action} →
              </Link>
            </div>
          ))
        )}
        <Link className={`${linkClass} mt-2`} href={`/patients/${id}#historial`}>
          Ver historial completo →
        </Link>
      </section>
      <section className="border-t pt-4">
        <h3 className="mb-3 font-semibold">Seguimiento previsto</h3>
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
              <div key={c.id} className="mb-3 flex gap-3">
                <CalendarDays className="mt-2 size-5 shrink-0 text-muted-foreground" />
                <div>
                  <Link className={linkClass} href={consultationHref(c.id, c.status)}>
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
                {moreBusy
                  ? "Cargando…"
                  : moreError
                    ? "Reintentar seguimientos"
                    : "Cargar más seguimientos"}
              </Button>
            )}
            {moreError && <p role="alert">No se pudieron cargar más seguimientos.</p>}
          </>
        )}
      </section>
      <div className="[&_button]:w-full [&_button]:text-primary [&_button]:border-primary">
        <StartPatientConsultation
          patientId={id}
          compact
          label="＋ Nueva consulta"
          disabled={starting}
          onPendingChange={setStarting}
        />
      </div>
    </div>
  )
}
