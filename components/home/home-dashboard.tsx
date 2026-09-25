"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { useDeviceCalendar } from "@/components/home/use-device-calendar"
import { CalendarDays, ClipboardList, Clock3, Info, Plus, Search } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet"
import { StartPatientConsultation } from "@/components/patients/patient-editor"
import { peekView, readView, storeView } from "@/lib/view-cache"
import { useListMemory, useViewCache } from "@/components/patients/list-memory"
import { CONSULTATION_PRESENTATION } from "@/lib/consultations/presentation"
import type { ConsultationStatus } from "@/lib/consultations/types"
import { calendarLabel, consultationDate, consultationHref, homeDay } from "@/lib/home/dates"

type Patient = {
  id?: string
  full_name: string | null
  dni: string | null
  birth_date: string | null
}
type Row = {
  id: string
  status: ConsultationStatus
  created_at: string
  validated_at: string | null
  patient: Patient | null
  follow_up_date: string
  follow_up_notes: string | null
}
type Cursor = { date: string; id: string }
type Data = { rows: Row[]; total: number; today: string; next: Cursor | null }
const outline = "text-base min-h-11"
function Identity({
  patient,
  disambiguate = false,
}: {
  patient: Patient | null
  disambiguate?: boolean
}) {
  const name = patient?.full_name || "Paciente sin identificar"
  return (
    <div className="flex min-w-0 items-center gap-3">
      <span
        aria-hidden="true"
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent font-semibold text-primary"
      >
        {patient?.full_name
          ?.split(/\s+/)
          .slice(0, 2)
          .map((s) => s[0])
          .join("") || "—"}
      </span>
      <div className="min-w-0 break-words">
        <p className="font-semibold">{name}</p>
        <p className="text-sm text-muted-foreground">
          {patient?.dni
            ? `DNI ${patient.dni}`
            : patient?.birth_date
              ? `Nacimiento: ${calendarLabel(patient.birth_date)}`
              : "Sin documento registrado"}
        </p>
        {disambiguate && patient?.dni && patient.birth_date && (
          <p className="text-sm text-muted-foreground">
            Nacimiento: {calendarLabel(patient.birth_date)}
          </p>
        )}
      </div>
    </div>
  )
}
function PatientSearch({ remember }: { remember: (id: string) => void }) {
  const memory = useListMemory()
  const cache = useViewCache()
  const [query, setQuery] = useState(() => memory?.get("home-search")?.filters.query || "")
  const [starting, setStarting] = useState(false)
  const [cursor, setCursor] = useState<Cursor | null>(null)
  const [before, setBefore] = useState<string>()
  type SearchData = { patients: Patient[]; next: Cursor | null; before: string }
  const cacheKey = JSON.stringify(["home-search", query, cursor, cursor ? before : undefined])
  const [rows, setRows] = useState<Patient[]>(
    () => peekView<SearchData>(cache, cacheKey)?.patients || [],
  )
  const [next, setNext] = useState<Cursor | null>(
    () => peekView<SearchData>(cache, cacheKey)?.next || null,
  )
  const [loading, setLoading] = useState(!!query.trim())
  const [error, setError] = useState(false)
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    if (!query.trim()) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      readView<SearchData>(
        cache,
        cacheKey,
        () =>
          fetch("/api/patients/search", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ query, cursor, before }),
            cache: "no-store",
            signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]),
          }).then(async (r) => {
            if (!r.ok) throw new Error()
            return r.json()
          }),
        controller.signal,
      )
        .then((data) => {
          if (!controller.signal.aborted) {
            setRows(data.patients)
            setNext(data.next)
            setBefore(data.before)
            setLoading(false)
          }
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            setError(true)
            setLoading(false)
          }
        })
    }, 300)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
    // before es el snapshot de la respuesta; solo cursor/query/reintento inician lecturas.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, cursor, retry, cache, cacheKey])
  return (
    <section aria-label="Buscar pacientes" className="space-y-3">
      <div className="relative">
        <Search
          aria-hidden="true"
          className="absolute left-4 top-4 h-5 w-5 text-muted-foreground"
        />
        <label className="sr-only" htmlFor="home-search">
          Buscar paciente por nombre o DNI
        </label>
        <Input
          id="home-search"
          className="h-14 rounded-xl border-border bg-card pl-12 text-base"
          placeholder="Buscar paciente por nombre o DNI"
          value={query}
          disabled={starting}
          autoComplete="off"
          maxLength={150}
          onChange={(e) => {
            memory?.set("home-search", {
              filters: { query: e.target.value },
              pages: [null],
              scroll: 0,
            })
            setQuery(e.target.value)
            setCursor(null)
            setBefore(undefined)
            setError(false)
            setLoading(!!e.target.value.trim())
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              memory?.delete("home-search")
              setQuery("")
              setRows([])
            }
          }}
        />
      </div>
      {query.trim() && (
        <div className="rounded-xl border bg-card p-4" aria-live="polite">
          {loading && !rows.length ? (
            <p role="status">Buscando pacientes…</p>
          ) : error ? (
            <div role="alert">
              No se pudieron buscar pacientes.{" "}
              <Button
                variant="outline"
                onClick={() => {
                  cache.delete(cacheKey)
                  setError(false)
                  setLoading(true)
                  setRetry((r) => r + 1)
                }}
              >
                Reintentar
              </Button>
            </div>
          ) : (
            <>
              {loading && rows.length > 0 && (
                <p role="status" className="text-sm text-muted-foreground">
                  Actualizando…
                </p>
              )}
              {!rows.length && <p>No hay pacientes que coincidan con la búsqueda.</p>}
              {rows.map((p) => (
                <article
                  key={p.id}
                  id={`home-patient-${p.id}`}
                  tabIndex={-1}
                  className="flex flex-wrap items-center justify-between gap-3 border-b py-3"
                >
                  <Identity patient={p} disambiguate />
                  <div className="flex flex-wrap gap-2">
                    <Button asChild variant="outline">
                      <Link
                        prefetch={false}
                        onClick={() => remember(`home-patient-${p.id}`)}
                        href={`/patients/${p.id}`}
                      >
                        Ver ficha
                      </Link>
                    </Button>
                    <StartPatientConsultation
                      patientId={p.id!}
                      compact
                      disabled={starting}
                      onPendingChange={(pending) => {
                        setStarting(pending)
                        if (pending) remember(`home-patient-${p.id}`)
                      }}
                    />
                  </div>
                </article>
              ))}
              {next && (
                <Button
                  className="mt-3"
                  disabled={loading}
                  variant="outline"
                  onClick={() => {
                    setLoading(true)
                    setCursor(next)
                  }}
                >
                  Más resultados
                </Button>
              )}
            </>
          )}
        </div>
      )}
    </section>
  )
}
function Block({
  kind,
  today,
  timeZone,
  remember,
}: {
  kind: "pending" | "recent" | "today" | "future"
  today: string
  timeZone: string
  remember: (id: string) => void
}) {
  const memory = useListMemory()
  const cache = useViewCache()
  const memoryKey = `home-pages-${kind}-${timeZone}-${today}`
  const [savedPages] = useState(() => memory?.get(memoryKey)?.pages || [null])
  const pages = useRef(savedPages)
  const [data, setData] = useState<Data | null>(() => peekView<Data>(cache, memoryKey) || null)
  const dataRef = useRef(data)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [request, setRequest] = useState<{ cursor?: Cursor; retry: number }>({
    retry: 0,
  })
  const following = kind === "today" || kind === "future"
  useEffect(() => {
    const controller = new AbortController()
    const cursors = request.cursor ? [request.cursor] : savedPages
    const requestKey = request.cursor ? `${memoryKey}:${JSON.stringify(request.cursor)}` : memoryKey
    readView<Data>(
      cache,
      requestKey,
      async () => {
        const results = await Promise.all(
          cursors.map((cursor) =>
            fetch("/api/home", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                block: kind,
                day: today,
                timeZone,
                ...(cursor ? { cursor } : {}),
              }),
              cache: "no-store",
              signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]),
            }).then(async (response) => {
              if (!response.ok) throw new Error()
              return response.json() as Promise<Data>
            }),
          ),
        )
        return { ...results.at(-1)!, rows: results.flatMap((result) => result.rows) }
      },
      controller.signal,
    )
      .then((result) => {
        if (controller.signal.aborted) return
        const previous = dataRef.current
        const merged =
          request.cursor && previous?.today === result.today
            ? {
                ...result,
                rows: [
                  ...previous.rows,
                  ...result.rows.filter((row) => !previous.rows.some((old) => old.id === row.id)),
                ],
              }
            : result
        dataRef.current = merged
        setData(merged)
        if (request.cursor) storeView(cache, memoryKey, merged)
        if (request.cursor && !pages.current.some((cursor) => cursor?.id === request.cursor?.id))
          pages.current = [...pages.current, request.cursor]
        memory?.set(memoryKey, { filters: { query: "" }, pages: pages.current, scroll: 0 })
        setError(false)
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true)
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [kind, request, today, timeZone, savedPages, memory, memoryKey, cache])
  const more =
    following && data?.next && !error ? (
      <Button
        variant="ghost"
        className="text-primary"
        disabled={loading}
        onClick={() => {
          setLoading(true)
          setRequest({ cursor: data.next!, retry: 0 })
        }}
      >
        Cargar más {kind === "today" ? "de hoy" : "de próximos días"}
      </Button>
    ) : null
  const heading =
    kind === "pending"
      ? "Por terminar"
      : kind === "recent"
        ? "Consultas recientes"
        : kind === "today"
          ? "Para hoy"
          : "Próximos días"
  const Icon = kind === "pending" ? ClipboardList : Clock3
  return (
    <section
      aria-label={heading}
      className={following ? "min-w-0" : "min-w-0 rounded-xl border bg-card p-5 shadow-sm"}
    >
      <div data-tone={kind === "pending" ? "warning" : "info"} className={`${following ? "" : "block-heading"} mb-3 flex flex-wrap items-center justify-between gap-2`}>
        <div>
          <h2
            className={`flex items-center gap-3 font-semibold ${following ? "text-lg" : "text-xl"}`}
          >
            {!following && <Icon aria-hidden="true" className="tone-icon h-9 w-9 rounded-lg p-1.5" />}
            {heading}
            {kind === "pending" && data && !error && (
              <span className="tone-icon rounded-full px-3 py-0.5 text-base">{data.total}</span>
            )}
          </h2>
          {!following && (
            <p className="mt-1 text-sm text-muted-foreground">
              {kind === "pending"
                ? "Consultas con tareas pendientes"
                : "Las últimas consultas validadas"}
            </p>
          )}
        </div>
        {more}
        {kind === "recent" && (
          <Link className="inline-flex min-h-11 items-center text-primary" href="/consultations">
            Ver historial →
          </Link>
        )}
      </div>
      {loading && !data && (
        <p role="status" className="py-3">
          Cargando…
        </p>
      )}
      {error && (
        <div role="alert" className="space-y-2 py-3">
          <p>No se pudo cargar este bloque.</p>
          <Button
            variant="outline"
            onClick={() => {
              setLoading(true)
              setError(false)
              cache.delete(
                request.cursor ? `${memoryKey}:${JSON.stringify(request.cursor)}` : memoryKey,
              )
              setRequest((r) => ({ ...r, retry: r.retry + 1 }))
            }}
          >
            Reintentar
          </Button>
        </div>
      )}
      {!loading && !error && data?.rows.length === 0 && (
        <p className="empty-state py-6 text-muted-foreground">
          {kind === "pending"
            ? "No tenés consultas por terminar"
            : kind === "recent"
              ? "Todavía no hay consultas validadas"
              : kind === "today"
                ? "No hay seguimientos previstos para hoy"
                : "No hay seguimientos previstos para próximos días"}
        </p>
      )}
      {data?.rows.map((row) => {
        const presentation = CONSULTATION_PRESENTATION[row.status]
        const id = `home-${kind}-${row.id}`
        return (
          <article
            key={row.id}
            className={`grid min-w-0 items-center gap-x-3 border-t ${following ? "gap-y-1 py-2 sm:grid-cols-[minmax(0,1fr)_auto]" : "gap-y-3 py-3 sm:grid-cols-[minmax(0,1fr)_auto] xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_auto]"}`}
          >
            <Identity patient={row.patient} />
            {!following && (
              <div className="sm:col-start-1 xl:col-auto">
                <span
                  className={`inline-block rounded-lg px-2.5 py-1 text-sm font-medium ${presentation.className}`}
                >
                  {row.status === "summarized"
                    ? "Análisis pendiente"
                    : row.status === "ai_generated"
                      ? "Revisión pendiente"
                      : row.status === "validated"
                        ? "Validada"
                        : presentation.label}
                </span>
                <p
                  className="mt-1 text-sm text-muted-foreground"
                  title={
                    kind === "recent" ? "Fecha de validación" : "Fecha de creación de la consulta"
                  }
                >
                  {consultationDate(
                    kind === "recent" ? row.validated_at : row.created_at,
                    data.today,
                    timeZone,
                  )}
                </p>
              </div>
            )}
            {following ? (
              <>
                <p className="flex items-center gap-2 text-sm text-blue-700 sm:col-start-1">
                  <CalendarDays aria-hidden="true" className="size-4 shrink-0" />{kind === "today" ? "Hoy" : "Previsto"} · {calendarLabel(row.follow_up_date)}
                </p>
                <Sheet>
                  <SheetTrigger asChild>
                    <Button
                      id={id}
                      variant="secondary"
                      className={`${outline} sm:col-start-2 sm:row-start-1 sm:row-span-2`}
                    >
                      Ver seguimiento
                    </Button>
                  </SheetTrigger>
                  <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
                    <SheetHeader>
                      <SheetTitle>Seguimiento previsto</SheetTitle>
                      <SheetDescription>
                        Fecha guardada en la consulta de origen. No es un turno confirmado.
                      </SheetDescription>
                    </SheetHeader>
                    <div className="mt-8 space-y-6">
                      <Identity patient={row.patient} />
                      <div>
                        <h3 className="font-semibold">Fecha prevista</h3>
                        <p>{calendarLabel(row.follow_up_date, true)}</p>
                      </div>
                      <div>
                        <h3 className="font-semibold">Nota guardada</h3>
                        <p className="whitespace-pre-wrap break-words">
                          {row.follow_up_notes || "Sin nota guardada"}
                        </p>
                      </div>
                      <p>
                        Consulta de origen:{" "}
                        {calendarLabel(homeDay(new Date(row.created_at), timeZone))} ·{" "}
                        {presentation.label}
                      </p>
                      <Button asChild variant="outline">
                        <Link
                          prefetch={false}
                          onClick={() => remember(id)}
                          href={`/consultations/${row.id}`}
                        >
                          Ver consulta de origen
                        </Link>
                      </Button>
                    </div>
                  </SheetContent>
                </Sheet>
              </>
            ) : (
              <Button
                asChild
                variant="secondary"
                className={`${outline} sm:col-start-2 sm:row-start-1 sm:row-span-2 xl:col-auto xl:row-auto`}
              >
                <Link
                  id={id}
                  prefetch={false}
                  onClick={() => remember(id)}
                  href={consultationHref(row.id, row.status)}
                >
                  {row.status === "summarized" ? "Generar análisis" : presentation.action}
                </Link>
              </Button>
            )}
          </article>
        )
      })}

      {kind === "pending" && (
        <Link
          className="mt-3 inline-flex min-h-11 items-center text-primary"
          href="/consultations?status=pending"
        >
          Ver todas las pendientes →
        </Link>
      )}
    </section>
  )
}
export function HomeDashboard() {
  const calendar = useDeviceCalendar()
  // El servidor no conoce el reloj/zona del dispositivo. No anticipar un día incorrecto.
  if (!calendar)
    return (
      <p role="status" className="mx-auto max-w-[1440px] p-8">
        Cargando Inicio…
      </p>
    )
  return <HomeContent today={calendar.day} timeZone={calendar.timeZone} />
}
function HomeContent({ today, timeZone }: { today: string; timeZone: string }) {
  const memory = useListMemory()
  const restored = useRef(false)
  const remember = (id: string) =>
    memory?.set("home", {
      filters: { query: "" },
      pages: [null],
      scroll: window.scrollY,
      focus: id,
    })
  useEffect(() => {
    const saved = memory?.get("home")
    const restore = () => {
      if (!restored.current && saved?.focus && document.getElementById(saved.focus)) {
        restored.current = true
        document.getElementById(saved.focus)?.focus({ preventScroll: true })
        window.scrollTo(0, saved.scroll)
      }
    }
    restore()
    const observer = new MutationObserver(restore)
    observer.observe(document.getElementById("contenido")!, {
      childList: true,
      subtree: true,
    })
    return () => {
      observer.disconnect()
    }
  }, [memory])
  return (
    <div className="mx-auto max-w-[1440px] space-y-5 px-4 py-6 sm:px-8 sm:py-8">
      <header className="page-banner flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">Tu día</h1>
          <p className="mt-2 text-lg text-muted-foreground first-letter:uppercase">
            {calendarLabel(today, true)}
          </p>
        </div>
        <Button asChild size="lg" className="text-base font-semibold">
          <Link href="/consultations/new">
            <Plus aria-hidden="true" />
            Nueva consulta
          </Link>
        </Button>
      </header>
      <PatientSearch remember={remember} />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Block
          key={`pending-${timeZone}-${today}`}
          kind="pending"
          today={today}
          timeZone={timeZone}
          remember={remember}
        />
        <section className="min-w-0 space-y-4 rounded-xl border bg-card p-5 shadow-sm">
          <div className="block-heading" data-tone="info">
            <h2 className="flex items-center gap-3 text-xl font-semibold">
              <CalendarDays aria-hidden="true" className="tone-icon h-9 w-9 shrink-0 rounded-lg p-1.5" />
              Seguimientos previstos
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Según las fechas de seguimiento guardadas
            </p>
          </div>
          <Block
            key={`today-${timeZone}-${today}`}
            kind="today"
            today={today}
            timeZone={timeZone}
            remember={remember}
          />
          <Block
            key={`future-${timeZone}-${today}`}
            kind="future"
            today={today}
            timeZone={timeZone}
            remember={remember}
          />
          <p className="flex items-start gap-2 rounded-lg bg-muted p-3 text-sm text-muted-foreground">
            <Info aria-hidden="true" className="h-5 w-5 shrink-0" />
            Estas fechas no son turnos confirmados.
          </p>
        </section>
      </div>
      <Block
        key={`recent-${timeZone}-${today}`}
        kind="recent"
        today={today}
        timeZone={timeZone}
        remember={remember}
      />
    </div>
  )
}
