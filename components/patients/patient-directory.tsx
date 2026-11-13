"use client"
import { useEffect, useRef, useState, type ReactNode } from "react"
import Link from "next/link"
import { useTranslations } from "next-intl"
import { Check, ChevronLeft, ChevronRight, Clock3, Eye, Plus, Search, Users, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { NativeSelect } from "@/components/ui/native-select"
import { Sheet, SheetContent } from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { EmptyState } from "@/components/ui/empty-state"
import { StatusTag } from "@/components/ui/status-tag"
import { useDeviceCalendar } from "@/components/home/use-device-calendar"
import type { PatientDetails } from "@/lib/patients/details"
import { patientAge, patientCoverage, type DirectoryCursor, type DirectoryPatient } from "@/lib/patients/directory"
import { peekView, readView } from "@/lib/view-cache"
import { consultationWhen, patientDocument, searchQuery } from "@/lib/ui-patient"
import { cn } from "@/lib/utils"
import { useDirectoryMemory, usePatientWorkspace, useViewCache, type DirectoryMemory } from "./list-memory"
import { NewPatientModal } from "./new-patient-modal"
import { PatientAvatar } from "./patient-avatar"
import { PatientDataModal } from "./patient-data-modal"
import { QuickPatient } from "./quick-patient"
import { StartPatientConsultation } from "./start-consultation"
import { usePatientText } from "./use-patient-text"

const chips = ["all", "pending", "followup"] as const
const sr = (chunks: ReactNode) => <span className="sr-only">{chunks}</span>
type Result = {
  patients: DirectoryPatient[]
  total: number
  filtered: number
  before: string
  next: DirectoryCursor | null
}
const ghost = "inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-control px-3 text-body-sm font-semibold text-brand-ink hover:bg-brand-soft disabled:opacity-50"

/** Pacientes del médico (mockup 05): listado a todo el ancho y vista rápida en un panel que se abre y se cierra. */
export function PatientDirectory({ initiallyCreating = false }: { initiallyCreating?: boolean }) {
  const text = usePatientText()
  const { t } = text
  const [creatingPatient, setCreatingPatient] = useState(initiallyCreating)
  const [createdId, setCreatedId] = useState<string | null>(null)
  const calendar = useDeviceCalendar()
  const memory = useDirectoryMemory()
  const cache = useViewCache()
  const workspace = usePatientWorkspace()
  const [saved] = useState(() => memory?.get("directory"))
  const [query, setQuery] = useState(saved?.query ?? "")
  const [filters, setFilters] = useState({
    query: saved?.query ?? "",
    filter: saved?.filter ?? "all",
    sort: saved?.sort ?? "latest",
  })
  const [pages, setPages] = useState<(DirectoryCursor | null)[]>(saved?.pages ?? [null])
  const before = useRef(saved?.before)
  const [snapshot, setSnapshot] = useState(saved?.before)
  const cacheKey = JSON.stringify([
    "patients-directory",
    filters,
    calendar?.day,
    calendar?.timeZone,
    pages.at(-1),
    pages.length > 1 ? snapshot : undefined,
  ])
  const [lastResult, setResult] = useState<Result | null>(() => peekView<Result>(cache, cacheKey) || null)
  const result = peekView<Result>(cache, cacheKey) || lastResult
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [revision, setRevision] = useState(0)
  const [selected, setSelected] = useState<string | null>(saved?.selected || null)
  const [editing, setEditing] = useState(false)
  const editOpener = useRef<HTMLElement | null>(null)
  const [quickRevision, setQuickRevision] = useState(0)
  const [starting, setStarting] = useState(false)
  const [creationUncertain, setCreationUncertain] = useState(false)
  function handleStarting(pending: boolean) {
    setStarting(pending)
    if (!pending) setCreationUncertain(true)
  }
  const previousDay = useRef<string | undefined>(saved?.day)
  const restoring = useRef(true)
  const opener = useRef<HTMLElement | null>(null)
  const day = calendar?.day
  const timeZone = calendar?.timeZone
  function change(next: typeof filters) {
    if (starting) return
    setResult(result)
    before.current = undefined
    setSnapshot(undefined)
    setPages([null])
    setFilters(next)
    setLoading(true)
    setError(false)
  }
  useEffect(() => {
    if (starting || query === filters.query) return
    const timer = setTimeout(() => {
      before.current = undefined
      setSnapshot(undefined)
      setPages([null])
      setFilters((f) => ({ ...f, query }))
      setLoading(true)
      setError(false)
    }, 300)
    return () => clearTimeout(timer)
  }, [query, filters.query, starting])
  useEffect(() => {
    if (!day || !timeZone) return
    if (previousDay.current && previousDay.current !== day) {
      before.current = undefined
      previousDay.current = day
      Promise.resolve().then(() => {
        setSnapshot(undefined)
        setPages([null])
      })
      return
    }
    previousDay.current = day
    const controller = new AbortController()
    Promise.resolve().then(() => {
      if (!controller.signal.aborted) setLoading(true)
    })
    readView<Result>(
      cache,
      cacheKey,
      () =>
        fetch("/api/patients/directory", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...filters,
            query: searchQuery(filters.query),
            day,
            timeZone,
            before: pages.length > 1 ? before.current : undefined,
            cursor: pages.at(-1),
          }),
          cache: "no-store",
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]),
        }).then(async (r) => {
          if (!r.ok) throw new Error()
          return r.json()
        }),
      controller.signal,
    )
      .then((data: Result) => {
        if (controller.signal.aborted) return
        setResult(data)
        before.current = data.before
        setSnapshot(data.before)
        setError(false)
        if (restoring.current) {
          restoring.current = false
          requestAnimationFrame(() => {
            if (saved?.focus) document.getElementById(saved.focus)?.focus({ preventScroll: true })
            if (saved) window.scrollTo(0, saved.scroll)
          })
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true)
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [filters, pages, day, timeZone, revision, saved, cache, cacheKey])
  const snapshotMemory = (focus?: string, scroll = window.scrollY): DirectoryMemory => ({
    ...filters,
    selected,
    modal: null,
    day,
    before: before.current,
    pages,
    scroll,
    focus,
  })
  const remember = (focus?: string) => memory?.set("directory", snapshotMemory(focus ?? opener.current?.id))
  useEffect(() => {
    const onScroll = () => memory?.set("directory", snapshotMemory(document.activeElement?.id))
    memory?.set("directory", snapshotMemory(saved?.focus, saved?.scroll || 0))
    window.addEventListener("scroll", onScroll, { passive: true })
    return () => window.removeEventListener("scroll", onScroll)
    // snapshotMemory lee el estado actual: las dependencias son los valores que guarda.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [memory, filters, pages, day, saved, selected])
  function open(id: string, element: HTMLElement) {
    opener.current = element
    remember(element.id)
    if (selected !== id) workspace?.set(id, { ...workspace.get(id), quickScroll: 0 })
    setSelected(id)
  }
  function close() {
    if (starting) return
    setSelected(null)
  }
  function patientSaved(p: PatientDetails) {
    for (const key of cache.keys())
      if (key.includes("patients-directory") || key.includes("quick-patient")) cache.delete(key)
    setResult(
      (current) =>
        current && {
          ...current,
          patients: current.patients.map((row) => (row.id === p.id ? { ...row, ...p } : row)),
        },
    )
    setQuickRevision((n) => n + 1)
    setRevision((n) => n + 1)
  }
  const selectedRow = result?.patients.find((p) => p.id === selected)
  const filtered = filters.query.trim() || filters.filter !== "all"
  const from = result?.filtered ? (pages.length - 1) * 10 + 1 : 0
  const to = result ? (pages.length - 1) * 10 + result.patients.length : 0
  return (
    <div className="mx-auto max-w-page space-y-6 px-4 py-6 sm:px-6 lg:py-8">
      {editing && selected && day && (
        <PatientDataModal
          key={selected}
          id={selected}
          day={day}
          mode="edit"
          onClose={() => setEditing(false)}
          returnFocus={() =>
            requestAnimationFrame(() =>
              (editOpener.current?.isConnected ? editOpener.current : document.getElementById("quick-edit-data"))?.focus({ preventScroll: true }),
            )
          }
          onSaved={patientSaved}
        />
      )}
      {creatingPatient && (
        <NewPatientModal
          onClose={() => {
            setCreatingPatient(false)
            if (location.pathname === "/patients/new") history.replaceState(history.state, "", "/patients")
          }}
          returnFocus={() => document.getElementById("new-patient")?.focus()}
          onComplete={({ id }) => {
            setCreatingPatient(false)
            setCreatedId(id)
            for (const key of cache.keys()) if (key.includes("patients-directory")) cache.delete(key)
            setRevision((n) => n + 1)
            if (location.pathname === "/patients/new") history.replaceState(history.state, "", "/patients")
          }}
        />
      )}
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-title-sm sm:text-title">{t("directory.title")}</h1>
          <p className="text-body text-ink-muted">
            {result && !error ? t("directory.total", { count: result.total }) : t("directory.subtitle")}
          </p>
        </div>
        <Button
          id="new-patient"
          disabled={starting}
          onClick={() => {
            remember("new-patient")
            setCreatingPatient(true)
          }}
        >
          <Plus aria-hidden="true" />
          {t("shared.newPatient")}
        </Button>
      </header>
      {createdId && (
        <div role="status" className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-control border border-ok-border bg-ok-soft px-4 py-3 text-body-sm">
          <p className="min-w-0 flex-1 font-medium">
            <Check className="mr-1.5 inline size-4 text-ok-ink" aria-hidden="true" />
            {t("directory.created")}
          </p>
          <button type="button" className={ghost} onClick={(e) => open(createdId, e.currentTarget)}>
            {t("shared.quickView")}
          </button>
          <Link className={ghost} href={`/patients/${createdId}`}>
            {t("directory.viewRecord")}
          </Link>
        </div>
      )}
      {creationUncertain && (
        <p role="alert" className="rounded-control border border-caution-border bg-caution-soft px-4 py-3 text-body-sm">
          {t.rich("directory.startUncertain", {
            link: (chunks) => (
              <Link className="font-semibold text-brand-ink underline" href="/consultations">
                {chunks}
              </Link>
            ),
          })}
        </p>
      )}
      <div className="space-y-3">
        <form
          className="flex flex-col gap-3 md:flex-row md:items-center"
          onSubmit={(e) => {
            e.preventDefault()
            change({ ...filters, query })
          }}
        >
          <div className="relative min-w-0 flex-1">
            <label className="sr-only" htmlFor="directory-query">
              {t("directory.search")}
            </label>
            <Search aria-hidden="true" className="absolute left-4 top-1/2 size-4 -translate-y-1/2 text-ink-muted" />
            <input
              id="directory-query"
              disabled={starting}
              className="field-input pl-11 pr-12"
              placeholder={t("directory.search")}
              autoComplete="off"
              maxLength={150}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {query && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="absolute right-0 top-0"
                aria-label={t("directory.clearSearch")}
                onClick={() => {
                  setQuery("")
                  change({ ...filters, query: "" })
                  document.getElementById("directory-query")?.focus()
                }}
              >
                <X className="size-4" />
              </Button>
            )}
          </div>
          <label htmlFor="directory-sort" className="flex items-center gap-2 text-body-sm">
            <span className="shrink-0 text-ink-muted">{t("directory.sortBy")}</span>
            <NativeSelect
              id="directory-sort"
              disabled={starting}
              className="min-w-0 flex-1 md:w-56"
              value={filters.sort}
              onChange={(e) => change({ ...filters, query, sort: e.target.value as DirectoryMemory["sort"] })}
            >
              <option value="latest">{t("directory.sorts.latest")}</option>
              <option value="name">{t("directory.sorts.name")}</option>
              <option value="recent">{t("directory.sorts.recent")}</option>
            </NativeSelect>
          </label>
        </form>
        <div className="flex flex-wrap gap-2" role="group" aria-label={t("directory.filterLabel")}>
          {chips.map((value) => (
            <button
              key={value}
              type="button"
              disabled={starting}
              aria-pressed={filters.filter === value}
              className={cn(
                "inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-body-sm font-semibold disabled:opacity-50",
                filters.filter === value ? "border-brand bg-brand-soft text-brand-ink" : "border-line-strong bg-surface hover:bg-surface-muted",
              )}
              onClick={() => change({ ...filters, query, filter: value })}
            >
              {filters.filter === value && <Check className="size-4" aria-hidden="true" />}
              {t(`directory.filters.${value}`)}
            </button>
          ))}
        </div>
      </div>
      <p className="sr-only" role="status" aria-live="polite">
        {loading && !result
          ? t("directory.searching")
          : error
            ? t("directory.listFailed")
            : result
              ? t("directory.showingSr", { from, to, total: result.filtered })
              : ""}
      </p>
      {error ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-control border border-danger-border bg-danger-soft px-4 py-3 text-body-sm text-danger-ink">
          <p className="min-w-0 flex-1 font-medium">{t("directory.loadFailed")}</p>
          <Button
            variant="outline"
            onClick={() => {
              cache.delete(cacheKey)
              setRevision((n) => n + 1)
            }}
          >
            {t("shared.retry")}
          </Button>
        </div>
      ) : loading && !result ? (
        <div aria-hidden="true" className="divide-y divide-line rounded-card border border-line bg-surface">
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex items-center gap-3 p-4">
              <Skeleton className="size-10 rounded-full" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-2/5" />
                <Skeleton className="h-3 w-1/4" />
              </div>
              <Skeleton className="hidden h-9 w-40 sm:block" />
            </div>
          ))}
        </div>
      ) : !result?.patients.length ? (
        result?.total === 0 && !filtered ? (
          <EmptyState
            icon={<Users />}
            title={t("directory.emptyTitle")}
            description={t("directory.emptyDescription")}
            action={
              <Button
                onClick={() => {
                  remember("new-patient")
                  setCreatingPatient(true)
                }}
              >
                <Plus aria-hidden="true" />
                {t("shared.newPatient")}
              </Button>
            }
          />
        ) : (
          <EmptyState
            icon={<Search />}
            title={t("directory.noMatchTitle")}
            description={
              filters.query.trim()
                ? t("directory.noMatchQuery", { filter: filters.filter, query: filters.query.trim() })
                : t("directory.noMatch", { filter: filters.filter })
            }
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Button
                  variant="outline"
                  onClick={() => {
                    setQuery("")
                    change({ ...filters, query: "", filter: "all" })
                  }}
                >
                  <X aria-hidden="true" />
                  {t("directory.clearFilters")}
                </Button>
                <Button
                  variant="secondary" tone="brand"
                  onClick={() => {
                    remember("new-patient")
                    setCreatingPatient(true)
                  }}
                >
                  <Plus aria-hidden="true" />
                  {t("shared.newPatient")}
                </Button>
              </div>
            }
          />
        )
      ) : (
        <>
          <div className="hidden overflow-hidden rounded-card border border-line bg-surface md:block">
            <table className="w-full table-fixed text-left">
              <caption className="sr-only">{t("directory.caption")}</caption>
              <thead className="bg-surface-muted">
                <tr className="text-meta uppercase tracking-wide text-ink-muted">
                  <th className="w-[30%] px-4 py-3 font-medium">{t("directory.columns.patient")}</th>
                  <th className="hidden w-[9%] px-4 py-3 font-medium lg:table-cell">{t("directory.columns.age")}</th>
                  <th className="hidden w-[15%] px-4 py-3 font-medium lg:table-cell">{t("directory.columns.coverage")}</th>
                  <th className="w-[17%] px-4 py-3 font-medium">{t("directory.columns.lastConsultation")}</th>
                  <th className="px-4 py-3">
                    <span className="sr-only">{t("directory.columns.actions")}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {result.patients.map((p) => (
                  <tr key={p.id} className={cn("border-t border-line", selected === p.id ? "bg-brand-soft" : "hover:bg-surface-muted")}>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <PatientAvatar name={p.full_name} size="sm" />
                        <div className="min-w-0">
                          <Link
                            id={`patient-${p.id}`}
                            href={`/patients/${p.id}`}
                            className="break-words font-semibold text-ink underline-offset-4 hover:underline"
                            onClick={() => remember(`patient-${p.id}`)}
                          >
                            {p.full_name || t("shared.nameNotRecorded")}
                          </Link>
                          <p className="text-body-sm tabular-nums text-ink-muted">{patientDocument(p, text)}</p>
                          <p className="text-body-sm tabular-nums text-ink-muted lg:hidden">{day ? patientAge(p, day, t) : ""}</p>
                        </div>
                      </div>
                    </td>
                    <td className="hidden px-4 py-3 text-body-sm tabular-nums lg:table-cell">{day ? patientAge(p, day, t) : "—"}</td>
                    <td className="hidden break-words px-4 py-3 text-body-sm lg:table-cell">{patientCoverage(p, t)}</td>
                    <td className="px-4 py-3 text-body-sm">
                      <LastConsultation patient={p} day={day} timeZone={timeZone} />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap justify-end gap-1">
                        <QuickButton patient={p} selected={selected} disabled={starting} onOpen={open} />
                        <StartPatientConsultation
                          patientId={p.id}
                          variant="ghost"
                          tone="brand"
                          className="shrink-0"
                          disabled={starting || creationUncertain}
                          onPendingChange={handleStarting}
                        >
                          <Plus aria-hidden="true" />
                          {t.rich("directory.newConsultationWith", { name: p.full_name || t("shared.thisPatient"), sr })}
                        </StartPatientConsultation>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="divide-y divide-line rounded-card border border-line bg-surface md:hidden">
            {result.patients.map((p) => (
              <li key={p.id} className={cn("space-y-3 p-4", selected === p.id && "bg-brand-soft")}>
                <div className="flex items-start gap-3">
                  <PatientAvatar name={p.full_name} size="sm" />
                  <div className="min-w-0 flex-1">
                    <Link
                      id={`patient-m-${p.id}`}
                      href={`/patients/${p.id}`}
                      className="break-words text-body font-semibold text-ink"
                      onClick={() => remember(`patient-m-${p.id}`)}
                    >
                      {p.full_name || t("shared.nameNotRecorded")}
                    </Link>
                    <p className="text-body-sm tabular-nums text-ink-muted">
                      {patientDocument(p, text)}
                      {day ? ` · ${patientAge(p, day, t)}` : ""}
                    </p>
                    <div className="text-body-sm text-ink-muted">
                      <LastConsultation patient={p} day={day} timeZone={timeZone} labelled />
                    </div>
                  </div>
                </div>
                <div className="grid gap-2 min-[360px]:grid-cols-2">
                  <QuickButton patient={p} selected={selected} disabled={starting} onOpen={open} mobile />
                  <StartPatientConsultation
                    patientId={p.id}
                    variant="secondary" tone="brand"
                    disabled={starting || creationUncertain}
                    onPendingChange={handleStarting}
                  >
                    <Plus aria-hidden="true" />
                    {t.rich("directory.newConsultationWith", { name: p.full_name || t("shared.thisPatient"), sr })}
                  </StartPatientConsultation>
                </div>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-body-sm text-ink-muted">
              {t("directory.range", { from, to, total: result.filtered })}
              {loading && <span className="ml-2">· {t("directory.updating")}</span>}
            </p>
            <div className="flex gap-2">
              <Button
                variant="outline"
                disabled={starting || loading || pages.length === 1}
                onClick={() => {
                  setLoading(true)
                  setPages(pages.slice(0, -1))
                }}
              >
                <ChevronLeft aria-hidden="true" />
                {t("shared.previous")}
              </Button>
              <Button
                variant="outline"
                disabled={starting || loading || error || !result?.next}
                onClick={() => {
                  if (result?.next) {
                    setLoading(true)
                    setPages([...pages, result.next])
                  }
                }}
              >
                {t("shared.next")}
                <ChevronRight aria-hidden="true" />
              </Button>
            </div>
          </div>
        </>
      )}
      <Sheet
        open={!!selected && !creatingPatient}
        onOpenChange={(value) => {
          if (!value) close()
        }}
      >
        <SheetContent
          id="quick-patient"
          side="right"
          overlayClassName="bg-[#1e293b66]"
          className="flex w-full flex-col gap-0 border-line bg-surface p-0 sm:max-w-[440px]"
          onEscapeKeyDown={(e) => {
            if (starting) e.preventDefault()
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault()
            ;(opener.current?.isConnected ? opener.current : document.getElementById("directory-query"))?.focus({ preventScroll: true })
          }}
        >
          {selected && day && timeZone && (
            <QuickPatient
              key={`${selected}:${day}`}
              id={selected}
              day={day}
              timeZone={timeZone}
              fallbackName={selectedRow?.full_name}
              remember={() => remember()}
              starting={starting || creationUncertain}
              setStarting={handleStarting}
              revision={quickRevision}
              onEdit={(element) => {
                editOpener.current = element
                setEditing(true)
              }}
            />
          )}
        </SheetContent>
      </Sheet>
    </div>
  )
}

function LastConsultation({ patient: p, day, timeZone, labelled = false }: { patient: DirectoryPatient; day?: string; timeZone?: string; labelled?: boolean }) {
  const text = usePatientText()
  const { t } = text
  const when = p.latest && day && timeZone ? consultationWhen(p.latest.created_at, day, timeZone, text) : t("directory.noConsultations")
  return (
    <div className="space-y-1">
      <p className="tabular-nums">{labelled ? t("directory.lastConsultationLabel", { when }) : when}</p>
      {p.pending_count > 0 && (
        <StatusTag tone="warning" icon={<Clock3 aria-hidden="true" />}>
          {t("directory.pending", { count: p.pending_count })}
        </StatusTag>
      )}
    </div>
  )
}

function QuickButton({
  patient: p,
  selected,
  disabled,
  onOpen,
  mobile = false,
}: {
  patient: DirectoryPatient
  selected: string | null
  disabled: boolean
  onOpen: (id: string, element: HTMLElement) => void
  mobile?: boolean
}) {
  const t = useTranslations("patients")
  return (
    <Button
      id={`quick-${mobile ? "m-" : ""}${p.id}`}
      variant={mobile ? "outline" : "ghost"}
      tone={mobile ? undefined : "brand"}
      aria-haspopup="dialog"
      aria-expanded={selected === p.id}
      aria-controls={selected === p.id ? "quick-patient" : undefined}
      disabled={disabled}
      onClick={(e) => onOpen(p.id, e.currentTarget)}
    >
      <Eye aria-hidden="true" />
      {t.rich("directory.quickViewOf", { name: p.full_name || t("shared.thisPatient"), sr })}
    </Button>
  )
}
