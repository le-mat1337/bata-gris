"use client"
import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import Link from "next/link"
import { documentLabel } from "@/lib/patients/presentation"
import { PatientDataModal } from "./patient-data-modal"
import { PatientHistoryModal } from "./patient-history-modal"
import type { PatientDetails } from "@/lib/patients/details"
import { NewPatientModal } from "./new-patient-modal"
import * as Dialog from "@radix-ui/react-dialog"
import { ChevronLeft, ChevronRight, FileText, Plus, Search, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useDeviceCalendar } from "@/components/home/use-device-calendar"
import {
  useDirectoryMemory,
  usePatientWorkspace,
  useViewCache,
  type DirectoryMemory,
} from "./list-memory"
import { StartPatientConsultation } from "./patient-editor"
import { QuickPatient, PatientAvatar, ConsultationStatusBadge } from "./quick-patient"
import {
  patientAge,
  patientCoverage,
  type DirectoryCursor,
  type DirectoryPatient,
} from "@/lib/patients/directory"
import { peekView, readView } from "@/lib/view-cache"
import { consultationDate } from "@/lib/home/dates"

function subscribeWidth(notify: () => void) {
  const media = window.matchMedia("(min-width: 1024px)")
  media.addEventListener("change", notify)
  return () => media.removeEventListener("change", notify)
}
const desktopSnapshot = () => window.matchMedia("(min-width: 1024px)").matches
const serverSnapshot = () => false
const chips = [
  ["all", "Todos"],
  ["pending", "Con consultas pendientes"],
  ["followup", "Con seguimiento previsto"],
] as const
type Result = {
  patients: DirectoryPatient[]
  total: number
  filtered: number
  before: string
  next: DirectoryCursor | null
}
export function PatientDirectory({ initiallyCreating = false }: { initiallyCreating?: boolean }) {
  const [creatingPatient, setCreatingPatient] = useState(initiallyCreating)
  const [createdId, setCreatedId] = useState<string | null>(null)
  const calendar = useDeviceCalendar()
  const wide = useSyncExternalStore(subscribeWidth, desktopSnapshot, serverSnapshot)
  const quickColumn = useRef<HTMLDivElement>(null)
  const quickPanel = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!wide || !quickColumn.current || !quickPanel.current) return
    const column = quickColumn.current
    const panel = quickPanel.current
    // Only align horizontally with the grid. The viewport owns the fixed panel's
    // vertical bounds; neither document scroll nor content height can enlarge it.
    const align = () => {
      const { left, width } = column.getBoundingClientRect()
      panel.style.left = `${left}px`
      panel.style.width = `${width}px`
    }
    const containWheel = (event: WheelEvent) => {
      const body = panel.querySelector<HTMLElement>('[data-testid="quick-scroll"]')
      if (
        !body ||
        !body.contains(event.target as Node) ||
        body.scrollHeight <= body.clientHeight ||
        (event.deltaY < 0 && body.scrollTop <= 0) ||
        (event.deltaY > 0 && body.scrollTop + body.clientHeight >= body.scrollHeight - 1)
      )
        event.preventDefault()
    }
    const observer = new ResizeObserver(align)
    observer.observe(column)
    window.addEventListener("resize", align)
    panel.addEventListener("wheel", containWheel, { passive: false })
    align()
    return () => {
      observer.disconnect()
      window.removeEventListener("resize", align)
      panel.removeEventListener("wheel", containWheel)
    }
  }, [wide])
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
  const [lastResult, setResult] = useState<Result | null>(
    () => peekView<Result>(cache, cacheKey) || null,
  )
  const result = peekView<Result>(cache, cacheKey) || lastResult
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [revision, setRevision] = useState(0)
  const [selected, setSelected] = useState<string | null>(saved?.selected || null)
  const [modal, setModal] = useState<"read" | "edit" | "history" | null>(
    saved?.modal === "history" ? "history" : null,
  )
  const modalOpener = useRef<HTMLElement | null>(null)
  const [quickRevision, setQuickRevision] = useState(0)
  const [starting, setStarting] = useState(false)
  const [creationUncertain, setCreationUncertain] = useState(false)
  function handleStarting(pending: boolean) {
    setStarting(pending)
    if (!pending) setCreationUncertain(true)
  }
  const previousDay = useRef<string | undefined>(saved?.day)
  const restoring = useRef(true)
  const opener = useRef<HTMLButtonElement | null>(null)
  const closeButton = useRef<HTMLButtonElement | null>(null)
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
  const remember = (focus?: string) => {
    memory?.set("directory", {
      ...filters,
      selected,
      modal,
      day,
      before: before.current,
      pages,
      scroll: window.scrollY,
      focus: focus ?? opener.current?.id,
    })
  }
  useEffect(() => {
    const onScroll = () => {
      memory?.set("directory", {
        ...filters,
        selected,
        modal,
        day,
        before: before.current,
        pages,
        scroll: window.scrollY,
        focus: document.activeElement?.id,
      })
    }
    memory?.set("directory", {
      ...filters,
      selected,
      modal,
      day,
      before: before.current,
      pages,
      scroll: saved?.scroll || 0,
      focus: saved?.focus,
    })
    window.addEventListener("scroll", onScroll, { passive: true })
    return () => window.removeEventListener("scroll", onScroll)
  }, [memory, filters, pages, day, saved, selected, modal])
  function close() {
    if (starting) return
    setSelected(null)
    requestAnimationFrame(() =>
      (opener.current?.isConnected
        ? opener.current
        : document.getElementById("directory-query")
      )?.focus({ preventScroll: true }),
    )
  }
  const panel =
    selected && day && timeZone ? (
      <QuickPatient
        key={`${selected}:${day}`}
        id={selected}
        day={day}
        timeZone={timeZone}
        remember={() => remember()}
        starting={starting || creationUncertain}
        setStarting={handleStarting}
        revision={quickRevision}
        onOpen={(mode, element) => {
          modalOpener.current = element
          setModal(mode)
        }}
      />
    ) : null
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
  function returnModalFocus() {
    const fallback =
      modal === "history"
        ? "quick-history"
        : modal === "edit"
          ? "quick-edit-data"
          : "quick-read-data"
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        ;(modalOpener.current?.isConnected
          ? modalOpener.current
          : document.getElementById(fallback) || closeButton.current
        )?.focus({ preventScroll: true })
      }),
    )
  }
  const closeControl = (
    <Button
      ref={closeButton}
      variant="ghost"
      size="icon"
      aria-label="Cerrar ficha rápida"
      disabled={starting}
      onClick={close}
    >
      <X className="size-5" />
    </Button>
  )
  return (
    <div className="w-full space-y-5 px-3 py-5 sm:px-5 lg:px-6">
      {selected &&
        modal &&
        day &&
        (modal === "history" ? (
          <PatientHistoryModal
            key={selected}
            id={selected}
            onClose={() => setModal(null)}
            returnFocus={returnModalFocus}
            remember={() => remember()}
          />
        ) : (
          <PatientDataModal
            key={selected}
            id={selected}
            day={day}
            mode={modal}
            onClose={() => setModal(null)}
            returnFocus={returnModalFocus}
            onSaved={patientSaved}
          />
        ))}

      {creatingPatient && (
        <NewPatientModal
          onClose={() => {
            setCreatingPatient(false)
            if (location.pathname === "/patients/new")
              history.replaceState(history.state, "", "/patients")
          }}
          returnFocus={() => document.getElementById("new-patient")?.focus()}
          onComplete={({ id }) => {
            setCreatingPatient(false)
            setCreatedId(id)
            setSelected(id)
            opener.current = document.getElementById("new-patient") as HTMLButtonElement
            for (const key of cache.keys())
              if (key.includes("patients-directory")) cache.delete(key)
            setRevision((n) => n + 1)
            if (location.pathname === "/patients/new")
              history.replaceState(history.state, "", "/patients")
          }}
        />
      )}
      {createdId && (
        <p role="status" className="rounded-lg border border-primary/20 bg-primary/5 p-3 text-sm">
          Paciente disponible. Tus filtros se conservaron.{" "}
          <button className="text-primary underline" onClick={() => setSelected(createdId)}>
            Abrir ficha rápida
          </button>{" "}
          ·{" "}
          <Link className="text-primary underline" href={`/patients/${createdId}`}>
            Ver paciente
          </Link>
        </p>
      )}
      {creationUncertain && (
        <p role="alert" className="rounded-lg border bg-white p-3 text-sm">
          No se pudo confirmar la creación.{" "}
          <Link className="text-primary underline" href="/consultations">
            Revisá Consultas
          </Link>{" "}
          antes de iniciar otra para evitar duplicados.
        </p>
      )}
      <div
        className={
          wide
            ? "grid grid-cols-[minmax(0,1fr)_minmax(360px,0.52fr)] items-start gap-4 min-[1360px]:grid-cols-[minmax(0,1fr)_minmax(420px,0.5fr)]"
            : ""
        }
      >
        <div className="min-w-0 space-y-3">
          <header className="page-banner tone-patient flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Pacientes</h1>
              {result && !error && (
                <span
                  className="rounded-lg bg-brand-tint px-3 py-1 text-lg font-semibold text-brand-ink"
                  aria-label={`${result.total} pacientes en total`}
                >
                  {result.total}
                </span>
              )}
            </div>
            <Button
              id="new-patient"
              tone="patient"
              disabled={starting}
              onClick={() => {
                remember("new-patient")
                setCreatingPatient(true)
              }}
            >
              <Plus className="mr-2 size-5" />
              Nuevo paciente
            </Button>
          </header>
          <form
            className="flex flex-col gap-3 min-[1360px]:flex-row min-[1360px]:items-center"
            onSubmit={(e) => {
              e.preventDefault()
              change({ ...filters, query })
            }}
          >
            <div className="relative min-w-0 flex-1">
              <label className="sr-only" htmlFor="directory-query">
                Buscar por nombre, apellido o documento
              </label>
              <Search
                aria-hidden="true"
                className="absolute left-3 top-3 size-5 text-muted-foreground"
              />
              <Input
                id="directory-query"
                disabled={starting}
                className="h-11 bg-white pl-10 pr-12 text-base"
                placeholder="Buscar por nombre, apellido o documento"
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
                  aria-label="Limpiar búsqueda"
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
            <div className="flex shrink-0 items-center gap-2">
              <label htmlFor="directory-sort" className="text-sm text-muted-foreground">
                Ordenar por:
              </label>
              <select
                id="directory-sort"
                disabled={starting}
                className="min-h-11 min-w-0 flex-1 rounded-lg border border-input bg-white px-3 text-sm min-[1360px]:w-48"
                value={filters.sort}
                onChange={(e) =>
                  change({
                    ...filters,
                    query,
                    sort: e.target.value as DirectoryMemory["sort"],
                  })
                }
              >
                <option value="latest">Última consulta</option>
                <option value="name">Nombre A–Z</option>
                <option value="recent">Incorporados recientemente</option>
              </select>
            </div>
          </form>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar pacientes">
            {chips.map(([value, label]) => (
              <Button
                key={value}
                variant="outline"
                disabled={starting}
                aria-pressed={filters.filter === value}
                className={`h-auto min-h-11 whitespace-normal px-4 ${filters.filter === value ? "border-brand bg-brand-soft text-brand-ink hover:bg-brand-tint" : "bg-white text-slate-600"}`}
                onClick={() => change({ ...filters, query, filter: value })}
              >
                {label}
              </Button>
            ))}
          </div>
          <p className="min-h-5 text-sm text-muted-foreground" role="status" aria-live="polite">
            {loading && !result
              ? "Buscando pacientes…"
              : error
                ? "No se pudo cargar el listado."
                : result
                  ? `Mostrando ${result.filtered ? (pages.length - 1) * 10 + 1 : 0}–${(pages.length - 1) * 10 + result.patients.length} de ${result.filtered} pacientes`
                  : ""}
            {loading && result && <span className="ml-2">Actualizando…</span>}
          </p>
          <div className="overflow-hidden rounded-xl border bg-white">
            {error ? (
              <div className="space-y-3 p-6">
                <p role="alert">No se pudieron cargar los pacientes. Tus filtros se conservan.</p>
                <Button
                  variant="outline"
                  onClick={() => {
                    cache.delete(cacheKey)
                    setRevision((n) => n + 1)
                  }}
                >
                  Reintentar
                </Button>
              </div>
            ) : loading && !result ? (
              <div className="min-h-48 p-6" role="status">
                Cargando listado…
              </div>
            ) : !result?.patients.length ? (
              <p className="p-6">
                {result?.total === 0
                  ? "Todavía no hay pacientes. Creá una ficha para comenzar."
                  : "No hay coincidencias para estos filtros."}
              </p>
            ) : (
              <table className="block w-full table-fixed text-sm md:table">
                <caption className="sr-only">Pacientes propios y última consulta</caption>
                <thead className="table-heading hidden border-b text-left text-xs text-muted-foreground md:table-header-group">
                  <tr>
                    <th className="w-[26%] px-4 py-4 lg:w-[40%] min-[1360px]:w-[26%]">Paciente</th>
                    <th className="w-[11%] px-2 py-4 lg:hidden min-[1360px]:table-cell">Edad</th>
                    <th className="w-[13%] px-2 py-4 lg:hidden min-[1360px]:table-cell">
                      Cobertura
                    </th>
                    <th className="w-[19%] px-2 py-4 lg:w-[31%] min-[1360px]:w-[19%]">
                      Última consulta
                    </th>
                    <th className="w-[31%] px-3 py-4 lg:w-[29%] min-[1360px]:w-[31%]">Acciones</th>
                  </tr>
                </thead>
                <tbody className="block md:table-row-group">
                  {result.patients.map((p) => (
                    <tr
                      key={p.id}
                      className={`relative grid grid-cols-2 gap-x-3 gap-y-2 border-b p-4 last:border-b-0 md:table-row md:p-0 ${selected === p.id ? "patient-row-selected" : "hover:bg-brand-soft"}`}
                    >
                      <td
                        className={`col-span-2 min-w-0 md:px-3 md:py-3 ${selected === p.id ? "border-l-4 border-primary" : "md:border-l-4 md:border-transparent"}`}
                      >
                        <div className="flex items-center gap-3">
                          <PatientAvatar name={p.full_name} />
                          <div className="min-w-0 break-words">
                            <p className="text-base font-semibold leading-snug">
                              {p.full_name || "Nombre no informado"}
                            </p>
                            <p className="mt-0.5 text-sm text-muted-foreground">
                              {documentLabel(p)}
                            </p>
                            <p className="hidden text-sm text-muted-foreground lg:block min-[1360px]:hidden">
                              {day ? patientAge(p, day) : "—"}
                            </p>
                            {p.pending_count > 0 && (
                              <span className="mt-1 inline-block rounded-md status-warning px-2 py-0.5 text-xs">
                                {p.pending_count}{" "}
                                {p.pending_count === 1
                                  ? "consulta pendiente"
                                  : "consultas pendientes"}
                              </span>
                            )}
                            {selected === p.id && (
                              <span className="sr-only">Ficha rápida abierta</span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="break-words md:px-2 md:py-3 lg:hidden min-[1360px]:table-cell">
                        <span className="text-muted-foreground md:hidden">Edad: </span>
                        {day ? patientAge(p, day) : "—"}
                      </td>
                      <td className="hidden break-words px-2 py-3 md:table-cell lg:hidden min-[1360px]:table-cell">
                        <span className={p.coverage_status === "with_coverage" ? "coverage-badge" : "text-muted-foreground"}>{patientCoverage(p)}</span>
                      </td>
                      <td className="space-y-1 md:px-2 md:py-3">
                        {p.latest && day && timeZone ? (
                          <>
                            <p>{consultationDate(p.latest.created_at, day, timeZone)}</p>
                            <ConsultationStatusBadge status={p.latest.status} />
                          </>
                        ) : (
                          <p className="text-muted-foreground">Sin consultas</p>
                        )}
                      </td>
                      <td className="col-span-2 md:px-3 md:py-3">
                        <div className="flex flex-wrap gap-2 [&>*]:flex-auto [&>div_button]:w-full [&_button]:px-2 [&_button]:text-sm">
                          <Button
                            id={`quick-${p.id}`}
                            variant={selected === p.id ? "default" : "secondary"}
                            aria-expanded={selected === p.id}
                            aria-controls={selected === p.id ? "quick-patient" : undefined}
                            disabled={starting}
                            onClick={(e) => {
                              opener.current = e.currentTarget
                              remember(e.currentTarget.id)
                              if (selected !== p.id)
                                workspace?.set(p.id, { ...workspace.get(p.id), quickScroll: 0 })
                              setSelected(p.id)
                              if (wide)
                                requestAnimationFrame(() =>
                                  closeButton.current?.focus({
                                    preventScroll: true,
                                  }),
                                )
                            }}
                          >
                            <FileText className="mr-1 size-4" />
                            Ver ficha
                          </Button>
                          <div onClickCapture={() => remember(`quick-${p.id}`)}>
                            <StartPatientConsultation
                              patientId={p.id}
                              compact
                              label="＋ Nueva consulta"
                              disabled={starting || creationUncertain}
                              onPendingChange={handleStarting}
                            />
                          </div>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <footer className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3">
              <span className="text-sm text-muted-foreground">Página {pages.length}</span>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  disabled={starting || loading || pages.length === 1}
                  onClick={() => {
                    setLoading(true)
                    setPages(pages.slice(0, -1))
                  }}
                >
                  <ChevronLeft className="size-4" />
                  <span>Anterior</span>
                </Button>
                <Button
                  variant="outline"
                  className="text-primary"
                  disabled={starting || loading || error || !result?.next}
                  onClick={() => {
                    if (result?.next) {
                      setLoading(true)
                      setPages([...pages, result.next])
                    }
                  }}
                >
                  Siguiente
                  <ChevronRight className="size-4" />
                </Button>
              </div>
            </footer>
          </div>
        </div>
        {wide && (
          <div ref={quickColumn} className="min-w-0">
            <aside
              ref={quickPanel}
              id="quick-patient"
              aria-labelledby="quick-title"
              className="fixed bottom-4 top-[5.25rem] z-20 flex min-w-0 flex-col overflow-hidden rounded-2xl border bg-white shadow-sm"
              onKeyDown={(e) => {
                if (
                  e.key === "Escape" &&
                  !e.defaultPrevented &&
                  !(e.target as HTMLElement).closest('[role="dialog"]')
                ) {
                  e.stopPropagation()
                  close()
                }
              }}
            >
              <div className="panel-heading flex shrink-0 items-center justify-between px-4 pt-2">
                <h2 id="quick-title" className="text-base text-muted-foreground">
                  Ficha rápida
                </h2>
                {selected && closeControl}
              </div>
              {panel ?? (
                <div className="flex min-h-[420px] flex-col items-center justify-center px-4 py-10 text-center">
                  <div
                    aria-hidden="true"
                    className="mb-5 flex size-16 items-center justify-center rounded-full bg-muted text-muted-foreground"
                  >
                    <FileText className="size-7" />
                  </div>
                  <h3 className="text-lg font-semibold">Ningún paciente seleccionado</h3>
                  <p className="mt-2 max-w-64 text-sm leading-relaxed text-muted-foreground">
                    Seleccioná «Ver ficha» en el listado para consultar los datos y las últimas
                    consultas de un paciente.
                  </p>
                </div>
              )}
            </aside>
          </div>
        )}
      </div>
      <Dialog.Root
        open={!!selected && !wide && !modal && !creatingPatient}
        onOpenChange={(open) => {
          if (!open) close()
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/30" />
          <Dialog.Content
            id="quick-patient"
            aria-describedby={undefined}
            onEscapeKeyDown={(e) => {
              if (starting) e.preventDefault()
            }}
            onCloseAutoFocus={(e) => {
              e.preventDefault()
              const target = opener.current?.isConnected
                ? opener.current
                : document.getElementById("directory-query")
              if (!modal && !creatingPatient) target?.focus({ preventScroll: true })
            }}
            className="fixed inset-0 z-50 flex max-h-[100dvh] flex-col overflow-hidden bg-white sm:inset-4 sm:mx-auto sm:max-w-xl sm:rounded-2xl"
          >
            <div className="panel-heading flex shrink-0 items-center justify-between px-4 pt-2">
              <Dialog.Title className="text-base text-muted-foreground">Ficha rápida</Dialog.Title>
              {closeControl}
            </div>
            {panel}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  )
}
