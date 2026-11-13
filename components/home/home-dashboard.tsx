"use client"

import { useEffect, useRef, useState, type ReactNode } from "react"
import Link from "next/link"
import { useTranslations } from "next-intl"
import { ArrowRight, CircleAlert, Info, Play, Plus, RefreshCw, Search } from "lucide-react"
import { useDeviceCalendar } from "@/components/home/use-device-calendar"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { StatusTag } from "@/components/ui/status-tag"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import { NewConsultationButton } from "@/components/consultations/new-consultation-dialog"
import { PatientAvatar } from "@/components/patients/patient-avatar"
import { usePatientText } from "@/components/patients/use-patient-text"
import { StartPatientConsultation } from "@/components/patients/start-consultation"
import { useListMemory, useViewCache } from "@/components/patients/list-memory"
import { peekView, readView, storeView } from "@/lib/view-cache"
import type { ConsultationStatus } from "@/lib/consultations/types"
import { patientAge } from "@/lib/patients/directory"
import { calendarLabel, consultationHref, consultationMoment, homeDay, momentValues } from "@/lib/home/dates"
import { useFormat } from "@/lib/i18n/use-format"
import { patientDocument, searchQuery } from "@/lib/ui-patient"
import { withReturnTo } from "@/lib/ui-back"

type Patient = {
  id?: string
  full_name: string | null
  dni: string | null
  birth_date: string | null
  document_type?: string | null
  document_country?: string | null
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
type Kind = "pending" | "recent" | "today" | "future"
const ghost = "inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-control px-3 text-body-sm font-semibold text-brand-ink hover:bg-brand-soft"
const sr = { sr: (chunks: ReactNode) => <span className="sr-only">{chunks}</span> }
/**
 * Textos de Inicio, nombre del paciente (o «Paciente sin identificar») y documento y edad con el traductor de
 * pacientes, en el idioma de la pantalla.
 */
function useHome() {
  const t = useTranslations("staffShell.home")
  const patient = usePatientText()
  return {
    t,
    patient,
    nameOf: (p: Patient | null) => p?.full_name || t("unidentifiedPatient"),
    documentOf: (p: Patient | null) => patientDocument(p || {}, patient),
  }
}
/** «1 de enero de 1986» / «January 1, 1986» para un día de calendario. */
const dayWordsOf = (format: ReturnType<typeof useFormat>, day: string) =>
  format.dateTime(`${day}T12:00:00Z`, { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" })

/** Dos datos que en celulares van en líneas separadas en vez de cortarse. */
function Meta({ first, second }: { first: ReactNode; second: ReactNode }) {
  return (
    <p className="text-body-sm text-ink-muted">
      <span className="whitespace-nowrap tabular-nums">{first}</span>
      <span className="hidden sm:inline"> · </span>
      <span className="block sm:inline">{second}</span>
    </p>
  )
}
function SkeletonRows({ count }: { count: number }) {
  return (
    <ul aria-hidden="true" className="mt-2 divide-y divide-line">
      {Array.from({ length: count }, (_, i) => (
        <li key={i} className="flex items-center gap-3 py-3">
          <Skeleton className="size-10 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-2/5" />
            <Skeleton className="h-3 w-1/3" />
          </div>
          <Skeleton className="h-9 w-24" />
        </li>
      ))}
    </ul>
  )
}
function BlockError({ onRetry }: { onRetry: () => void }) {
  const { t } = useHome()
  return (
    <div role="alert" className="mt-3 flex flex-wrap items-center gap-3 rounded-control border border-danger-border bg-danger-soft px-4 py-3 text-body-sm text-danger-ink">
      <p className="min-w-0 flex-1 font-medium">{t("blockError")}</p>
      <Button variant="outline" onClick={onRetry}>
        <RefreshCw aria-hidden="true" />
        {t("retry")}
      </Button>
    </div>
  )
}
function Card({ id, title, count, description, extra, children }: { id: string; title: string; count?: number | null; description?: string; extra?: ReactNode; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="min-w-0 rounded-card border border-line bg-surface p-5 shadow-card">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <h2 id={id} className="text-section">{title}</h2>
            {typeof count === "number" && <StatusTag tone="neutral" className="tabular-nums">{count}</StatusTag>}
          </div>
          {description && <p className="text-body-sm text-ink-muted">{description}</p>}
        </div>
        {extra}
      </div>
      {children}
    </section>
  )
}

/** Lectura de un bloque de Inicio con memoria de páginas y caché de la sesión. */
function useBlock(kind: Kind, today: string, timeZone: string) {
  const memory = useListMemory()
  const cache = useViewCache()
  const memoryKey = `home-pages-${kind}-${timeZone}-${today}`
  const [savedPages] = useState(() => memory?.get(memoryKey)?.pages || [null])
  const pages = useRef(savedPages)
  const [data, setData] = useState<Data | null>(() => peekView<Data>(cache, memoryKey) || null)
  const dataRef = useRef(data)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [request, setRequest] = useState<{ cursor?: Cursor; retry: number }>({ retry: 0 })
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
              body: JSON.stringify({ block: kind, day: today, timeZone, ...(cursor ? { cursor } : {}) }),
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
            ? { ...result, rows: [...previous.rows, ...result.rows.filter((row) => !previous.rows.some((old) => old.id === row.id))] }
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
  return {
    data,
    loading,
    error,
    retry: () => {
      setLoading(true)
      setError(false)
      cache.delete(request.cursor ? `${memoryKey}:${JSON.stringify(request.cursor)}` : memoryKey)
      setRequest((r) => ({ ...r, retry: r.retry + 1 }))
    },
    more: data?.next
      ? () => {
          setLoading(true)
          setRequest({ cursor: data.next!, retry: 0 })
        }
      : null,
  }
}
type Block = ReturnType<typeof useBlock>

function ConsultationRows({ block, kind, timeZone, remember }: { block: Block; kind: "pending" | "recent"; timeZone: string; remember: (id: string) => void }) {
  const { t, nameOf, documentOf } = useHome()
  const { locale } = useFormat()
  const { data } = block
  if (!data) return null
  return (
    <ul className={kind === "recent" ? "mt-2 grid divide-y divide-line md:grid-cols-2 md:gap-x-8 md:divide-y-0" : "mt-2 divide-y divide-line"}>
      {data.rows.map((row) => {
        const id = `home-${kind}-${row.id}`
        const when =
          kind === "recent"
            ? t("confirmedWhen", momentValues(consultationMoment(row.validated_at, data.today, timeZone, locale)))
            : t("startedWhen", momentValues(consultationMoment(row.created_at, data.today, timeZone, locale)))
        return (
          <li key={row.id} className="flex items-center gap-3 py-3">
            <PatientAvatar name={row.patient?.full_name ?? null} size="sm" />
            <div className="min-w-0 flex-1">
              <p className="break-words text-body font-semibold">{nameOf(row.patient)}</p>
              <Meta first={documentOf(row.patient)} second={when} />
            </div>
            <Link id={id} prefetch={false} className={`${ghost} -mr-2`} onClick={() => remember(id)} href={withReturnTo(consultationHref(row.id), "/inicio")}>
              {t.rich(kind === "recent" ? "viewConsultation" : "continueConsultation", { name: nameOf(row.patient), ...sr })}
            </Link>
          </li>
        )
      })}
    </ul>
  )
}

function PatientSearch({ remember }: { remember: (id: string) => void }) {
  const { t, patient: text } = useHome()
  const format = useFormat()
  const memory = useListMemory()
  const cache = useViewCache()
  const [query, setQuery] = useState(() => memory?.get("home-search")?.filters.query || "")
  const [starting, setStarting] = useState(false)
  const [cursor, setCursor] = useState<Cursor | null>(null)
  const [before, setBefore] = useState<string>()
  const calendar = useDeviceCalendar()
  type SearchData = { patients: Patient[]; next: Cursor | null; before: string }
  const cacheKey = JSON.stringify(["home-search", query, cursor, cursor ? before : undefined])
  const [rows, setRows] = useState<Patient[]>(() => peekView<SearchData>(cache, cacheKey)?.patients || [])
  const [next, setNext] = useState<Cursor | null>(() => peekView<SearchData>(cache, cacheKey)?.next || null)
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
            body: JSON.stringify({ query: searchQuery(query), cursor, before }),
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
  const day = calendar?.day
  return (
    <section aria-label={t("search.region")} className="space-y-2">
      <div className="relative">
        <Search aria-hidden="true" className="absolute left-4 top-1/2 size-4 -translate-y-1/2 text-ink-muted" />
        <label className="sr-only" htmlFor="home-search">
          {t("search.label")}
        </label>
        <input
          id="home-search"
          className="field-input pl-11"
          placeholder={t("search.label")}
          value={query}
          disabled={starting}
          autoComplete="off"
          maxLength={150}
          onChange={(e) => {
            memory?.set("home-search", { filters: { query: e.target.value }, pages: [null], scroll: 0 })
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
      {query.trim() &&
        (error ? (
          <div role="alert" className="flex flex-wrap items-center gap-3 rounded-control border border-danger-border bg-danger-soft px-4 py-3 text-body-sm text-danger-ink">
            <CircleAlert className="size-4 shrink-0" aria-hidden="true" />
            <p className="min-w-0 flex-1">
              {t.rich("search.error", { b: (chunks) => <strong className="font-semibold">{chunks}</strong> })}
            </p>
            <Button
              variant="outline"
              onClick={() => {
                cache.delete(cacheKey)
                setError(false)
                setLoading(true)
                setRetry((r) => r + 1)
              }}
            >
              <RefreshCw aria-hidden="true" />
              {t("retry")}
            </Button>
          </div>
        ) : (
          <div role="region" aria-label={t("search.results")} className="rounded-card border border-line bg-surface p-2 shadow-overlay">
            <p role="status" className="px-3 pb-1 pt-2 text-meta text-ink-muted">
              {loading && !rows.length
                ? t("search.searching")
                : !rows.length
                  ? t("search.noMatch", { query: query.trim() })
                  : [t("search.found", { count: rows.length, more: next ? "yes" : "no" }), loading && t("search.updating")]
                      .filter(Boolean)
                      .join(" · ")}
            </p>
            {rows.length > 0 && (
              <ul>
                {rows.map((p) => (
                  <li key={p.id} id={`home-patient-${p.id}`} tabIndex={-1} className="flex flex-wrap items-center gap-3 rounded-control px-3 py-3 hover:bg-surface-muted">
                    <PatientAvatar name={p.full_name} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="break-words text-body font-semibold">{p.full_name || t("search.nameMissing")}</p>
                      <p className="text-body-sm tabular-nums text-ink-muted">
                        {[
                          patientDocument(p, text),
                          p.birth_date && day ? patientAge({ birth_date: p.birth_date, age: null }, day, text.t) : null,
                          p.birth_date ? t("search.born", { date: dayWordsOf(format, p.birth_date) }) : t("search.birthMissing"),
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </div>
                    <div className="flex w-full gap-2 sm:w-auto">
                      <Button asChild variant="outline" className="flex-1 sm:flex-none">
                        <Link prefetch={false} onClick={() => remember(`home-patient-${p.id}`)} href={withReturnTo(`/patients/${p.id}`, "/inicio")}>
                          {t.rich("search.viewRecord", { name: p.full_name || t("search.thisPatient"), ...sr })}
                        </Link>
                      </Button>
                      <StartPatientConsultation
                        patientId={p.id!}
                        variant="secondary" tone="brand"
                        className="flex-1 sm:flex-none"
                        disabled={starting}
                        onPendingChange={(pending) => {
                          setStarting(pending)
                          if (pending) remember(`home-patient-${p.id}`)
                        }}
                      >
                        <Play aria-hidden="true" />
                        {t.rich("search.startConsultation", { name: p.full_name || t("search.thisPatient"), ...sr })}
                      </StartPatientConsultation>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {next && (
              <div className="px-3 pb-2">
                <Button variant="ghost" tone="brand" disabled={loading} onClick={() => { setLoading(true); setCursor(next) }}>
                  {t("search.more")}
                </Button>
              </div>
            )}
          </div>
        ))}
    </section>
  )
}

function FollowUps({ today, future, timeZone, remember }: { today: Block; future: Block; timeZone: string; remember: (id: string) => void }) {
  const { t, nameOf, documentOf } = useHome()
  const format = useFormat()
  const [open, setOpen] = useState<Row | null>(null)
  const opener = useRef<HTMLElement | null>(null)
  const loaded = today.data && future.data && !today.error && !future.error
  const total = loaded ? today.data!.total + future.data!.total : null
  const group = (block: Block, kind: "today" | "future") => {
    const label = kind === "today" ? t("followUps.today") : t("followUps.upcoming")
    return (
      <div>
        <h3 className="text-meta uppercase tracking-wide text-ink-muted">{label}</h3>
        {block.loading && !block.data ? (
          <SkeletonRows count={1} />
        ) : block.error ? (
          <BlockError onRetry={block.retry} />
        ) : !block.data?.rows.length ? (
          <p className="py-3 text-body-sm text-ink-muted">{kind === "today" ? t("followUps.noneToday") : t("followUps.noneUpcoming")}</p>
        ) : (
          <ul className="divide-y divide-line">
            {block.data.rows.map((row) => {
              const id = `home-${kind}-${row.id}`
              const note = row.follow_up_notes?.trim()
              return (
                <li key={row.id} className="flex items-center gap-3 py-3">
                  <PatientAvatar name={row.patient?.full_name ?? null} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-body font-semibold">{nameOf(row.patient)}</p>
                    {kind === "today" ? (
                      <p className="truncate text-body-sm text-ink-muted">{note || t("followUps.noNote")}</p>
                    ) : (
                      <Meta first={format.capitalize(calendarLabel(row.follow_up_date, true, format.locale))} second={note || t("followUps.noNote")} />
                    )}
                  </div>
                  <button
                    id={id}
                    type="button"
                    aria-haspopup="dialog"
                    className={`${ghost} -mr-2`}
                    onClick={(e) => {
                      opener.current = e.currentTarget
                      setOpen(row)
                    }}
                  >
                    {t.rich("followUps.view", { name: nameOf(row.patient), ...sr })}
                  </button>
                </li>
              )
            })}
          </ul>
        )}
        {block.more && !block.error && (
          <Button variant="ghost" tone="brand" className="-ml-3" disabled={block.loading} onClick={block.more}>
            {t("followUps.loadMore", { kind })}
          </Button>
        )}
      </div>
    )
  }
  return (
    <Card id="home-seguimientos" title={t("followUps.title")} count={total}>
      <div className="mt-3 space-y-4">
        {loaded && total === 0 ? (
          <p className="text-body-sm text-ink-muted">{t("followUps.empty")}</p>
        ) : (
          <>
            {group(today, "today")}
            {group(future, "future")}
          </>
        )}
        <p className="flex items-start gap-2 text-body-sm text-ink-muted">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {t("followUps.notAppointments")}
        </p>
      </div>
      <Sheet open={!!open} onOpenChange={(value) => !value && setOpen(null)}>
        <SheetContent
          side="right"
          overlayClassName="bg-[#1e293b66]"
          className="flex w-full flex-col gap-0 border-line bg-surface p-0 sm:max-w-[440px]"
          onCloseAutoFocus={(e) => {
            e.preventDefault()
            opener.current?.focus()
          }}
        >
          {open && (
            <>
              <div className="flex items-center gap-3 border-b border-line px-5 py-4 pr-14">
                <PatientAvatar name={open.patient?.full_name ?? null} />
                <div className="min-w-0">
                  <SheetTitle className="break-words text-section leading-tight">{nameOf(open.patient)}</SheetTitle>
                  <SheetDescription className="text-body-sm tabular-nums text-ink-muted">
                    {t("followUps.sheetDescription", { document: documentOf(open.patient) })}
                  </SheetDescription>
                </div>
              </div>
              <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 py-5">
                <dl className="grid gap-x-6 gap-y-3 text-body-sm sm:grid-cols-[9rem_1fr]">
                  <dt className="text-ink-muted">{t("followUps.plannedDate")}</dt>
                  <dd className="font-medium first-letter:uppercase">
                    {open.follow_up_date === homeDay(new Date(), timeZone)
                      ? t("followUps.todayDate", { date: calendarLabel(open.follow_up_date, true, format.locale) })
                      : calendarLabel(open.follow_up_date, true, format.locale)}
                  </dd>
                  <dt className="text-ink-muted">{t("followUps.savedNote")}</dt>
                  <dd className="min-w-0 whitespace-pre-wrap break-words font-medium">{open.follow_up_notes || t("followUps.noNote")}</dd>
                  <dt className="text-ink-muted">{t("followUps.origin")}</dt>
                  <dd className="font-medium">
                    {t("followUps.originDetail", {
                      status: open.status,
                      date: dayWordsOf(format, homeDay(new Date(open.created_at), timeZone)),
                    })}
                  </dd>
                </dl>
                <p className="flex items-start gap-2 rounded-control bg-surface-muted p-3 text-body-sm text-ink-muted">
                  <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                  {t("followUps.notAppointment")}
                </p>
              </div>
              <div className="flex flex-wrap gap-2 border-t border-line px-5 py-4">
                <Button asChild variant="secondary" tone="brand">
                  <Link prefetch={false} onClick={() => opener.current?.id && remember(opener.current.id)} href={withReturnTo(consultationHref(open.id), "/inicio")}>
                    {t("followUps.viewOrigin")}
                    <ArrowRight aria-hidden="true" />
                  </Link>
                </Button>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </Card>
  )
}

function Heading({ today }: { today?: string }) {
  const { t } = useHome()
  const { locale } = useFormat()
  return (
    <div className="space-y-1">
      <h1 className="text-title-sm sm:text-title">{t("title")}</h1>
      {today ? <p className="text-body text-ink-muted first-letter:uppercase">{calendarLabel(today, true, locale)}</p> : <Skeleton className="h-5 w-48" />}
    </div>
  )
}

export function HomeDashboard() {
  const { t } = useHome()
  const calendar = useDeviceCalendar()
  // El servidor no conoce el reloj ni la zona del dispositivo: no anticipar un día incorrecto.
  if (!calendar)
    return (
      <div className="mx-auto max-w-page space-y-6 px-4 py-6 sm:px-6 lg:py-8">
        <p role="status" className="sr-only">{t("loading")}</p>
        <Heading />
        <Skeleton className="h-11 w-full" />
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <Skeleton className="h-64 rounded-card" />
          <Skeleton className="h-64 rounded-card" />
        </div>
      </div>
    )
  return <HomeContent today={calendar.day} timeZone={calendar.timeZone} />
}

function HomeContent({ today, timeZone }: { today: string; timeZone: string }) {
  const { t } = useHome()
  const tShell = useTranslations("staffShell")
  const memory = useListMemory()
  const restored = useRef(false)
  const pending = useBlock("pending", today, timeZone)
  const recent = useBlock("recent", today, timeZone)
  const todayBlock = useBlock("today", today, timeZone)
  const future = useBlock("future", today, timeZone)
  const remember = (id: string) =>
    memory?.set("home", { filters: { query: "" }, pages: [null], scroll: window.scrollY, focus: id })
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
    observer.observe(document.getElementById("contenido")!, { childList: true, subtree: true })
    return () => observer.disconnect()
  }, [memory])
  const blocks = [pending, recent, todayBlock, future]
  const firstTime = blocks.every((b) => b.data && !b.error && b.data.total === 0)
  return (
    <div className="mx-auto max-w-page space-y-6 px-4 py-6 sm:px-6 lg:py-8">
      <Heading today={today} />
      {firstTime && (
        <section aria-labelledby="home-bienvenida" className="rounded-card border border-brand-border bg-brand-soft p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="max-w-xl space-y-1">
              <h2 id="home-bienvenida" className="text-section">{t("welcomeTitle")}</h2>
              <p className="text-body text-ink-muted">{t("welcomeBody")}</p>
            </div>
            <NewConsultationButton>
              <Plus aria-hidden="true" />
              {tShell("nav.newConsultation")}
            </NewConsultationButton>
          </div>
        </section>
      )}
      <PatientSearch remember={remember} />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card
          id="home-por-terminar"
          title={t("pendingTitle")}
          count={pending.data && !pending.error ? pending.data.total : null}
          description={t("pendingDescription")}
        >
          {pending.loading && !pending.data ? (
            <SkeletonRows count={3} />
          ) : pending.error ? (
            <BlockError onRetry={pending.retry} />
          ) : !pending.data?.rows.length ? (
            <p className="mt-2 text-body-sm text-ink-muted">{t("pendingEmpty")}</p>
          ) : (
            <>
              <ConsultationRows block={pending} kind="pending" timeZone={timeZone} remember={remember} />
              <div className="mt-1 border-t border-line pt-2">
                <Link href="/consultations?status=pending" className="inline-flex min-h-11 items-center gap-1.5 text-body-sm font-semibold text-brand-ink hover:underline">
                  {t("pendingLink", { count: pending.data.total })}
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
              </div>
            </>
          )}
        </Card>
        <FollowUps today={todayBlock} future={future} timeZone={timeZone} remember={remember} />
      </div>
      <Card
        id="home-confirmadas"
        title={t("recentTitle")}
        extra={
          <Link href="/consultations" className="inline-flex min-h-11 items-center gap-1.5 text-body-sm font-semibold text-brand-ink hover:underline">
            {t("recentLink")}
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        }
      >
        {recent.loading && !recent.data ? (
          <SkeletonRows count={2} />
        ) : recent.error ? (
          <BlockError onRetry={recent.retry} />
        ) : !recent.data?.rows.length ? (
          <p className="mt-2 text-body-sm text-ink-muted">{t("recentEmpty")}</p>
        ) : (
          <ConsultationRows block={recent} kind="recent" timeZone={timeZone} remember={remember} />
        )}
      </Card>
    </div>
  )
}
