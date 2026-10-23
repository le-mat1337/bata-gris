"use client"
import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { CalendarPlus, Plus, Search, Users, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { EmptyState } from "@/components/ui/empty-state"
import { Skeleton } from "@/components/ui/skeleton"
import { NewPatientModal } from "@/components/patients/new-patient-modal"
import { PatientDataModal } from "@/components/patients/patient-data-modal"
import { PatientAvatar } from "@/components/patients/patient-avatar"
import { patientDocument, searchQuery } from "@/lib/ui-patient"
import type { ExtendedPatient } from "@/lib/patients/presentation"

type Patient = ExtendedPatient & { id: string; full_name: string | null; dni: string | null; created_at: string }
const incorporated = (value: string) =>
  `Ficha creada el ${new Intl.DateTimeFormat("es-AR", { day: "numeric", month: "long", year: "numeric" }).format(new Date(value))}`

/** Pacientes para la secretaría (mockup 05): datos administrativos y turnos; no ve consultas ni seguimientos. */
export function SecretaryPatients({
  initiallyCreating = false,
  initialId,
}: {
  initiallyCreating?: boolean
  initialId?: string
}) {
  const [query, setQuery] = useState("")
  const [rows, setRows] = useState<Patient[]>([])
  const [loading, setLoading] = useState(true)
  const [creating, setCreating] = useState(initiallyCreating)
  const [selected, setSelected] = useState(initialId ?? "")
  const [error, setError] = useState("")
  const [revision, setRevision] = useState(0)
  const [cursor, setCursor] = useState<{ date: string; id: string } | null>(null)
  const [next, setNext] = useState<typeof cursor>(null)
  const opener = useRef<HTMLElement | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(() => {
      fetch("/api/patients/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: searchQuery(query), cursor }),
        signal: controller.signal,
      })
        .then(async (r) => {
          const d = await r.json()
          if (!r.ok) throw Error(d.error)
          setRows(d.patients)
          setNext(d.next)
          setError("")
        })
        .catch((e) => {
          if (!controller.signal.aborted) setError(e.message || "No se pudieron cargar los pacientes")
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false)
        })
    }, 200)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [query, cursor, revision])
  return (
    <div className="mx-auto max-w-page space-y-6 px-4 py-6 sm:px-6 lg:py-8">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-title-sm sm:text-title">Pacientes</h1>
          <p className="text-body text-ink-muted">Fichas administrativas del hospital y turnos</p>
        </div>
        <Button
          id="new-patient"
          onClick={(e) => {
            opener.current = e.currentTarget
            setCreating(true)
          }}
        >
          <Plus aria-hidden="true" />
          Nuevo paciente
        </Button>
      </header>
      <div className="relative">
        <label className="sr-only" htmlFor="secretary-query">
          Buscar por nombre o documento
        </label>
        <Search aria-hidden="true" className="absolute left-4 top-1/2 size-4 -translate-y-1/2 text-ink-muted" />
        <input
          id="secretary-query"
          className="field-input pl-11 pr-12"
          placeholder="Buscar por nombre o documento"
          autoComplete="off"
          maxLength={150}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setCursor(null)
            setLoading(true)
          }}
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
              setCursor(null)
              document.getElementById("secretary-query")?.focus()
            }}
          >
            <X className="size-4" />
          </Button>
        )}
      </div>
      {error ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-control border border-danger-border bg-danger-soft px-4 py-3 text-body-sm text-danger-ink">
          <p className="min-w-0 flex-1 font-medium">{error}. Lo que escribiste se conserva.</p>
          <Button variant="outline" onClick={() => setRevision((r) => r + 1)}>
            Reintentar
          </Button>
        </div>
      ) : loading && !rows.length ? (
        <div aria-hidden="true" className="divide-y divide-line rounded-card border border-line bg-surface">
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex items-center gap-3 p-4">
              <Skeleton className="size-10 rounded-full" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-2/5" />
                <Skeleton className="h-3 w-1/4" />
              </div>
            </div>
          ))}
        </div>
      ) : !rows.length ? (
        <EmptyState
          icon={query.trim() ? <Search /> : <Users />}
          title={query.trim() ? "Ningún paciente coincide" : "Todavía no hay pacientes"}
          description={query.trim() ? `No hay fichas que coincidan con «${query.trim()}».` : "Creá la primera ficha para agendar turnos."}
        />
      ) : (
        <ul className="divide-y divide-line rounded-card border border-line bg-surface">
          {rows.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-3 p-4">
              <PatientAvatar name={p.full_name} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="break-words text-body font-semibold">{p.full_name || "Nombre no informado"}</p>
                <p className="text-body-sm text-ink-muted">
                  <span className="tabular-nums">{patientDocument(p)}</span>
                  <span className="hidden sm:inline"> · </span>
                  <span className="block sm:inline">{incorporated(p.created_at)}</span>
                </p>
              </div>
              <div className="flex w-full gap-2 sm:w-auto">
                <Button
                  id={`datos-${p.id}`}
                  variant="outline"
                  className="flex-1 sm:flex-none"
                  onClick={(e) => {
                    opener.current = e.currentTarget
                    setSelected(p.id)
                  }}
                >
                  Ver datos<span className="sr-only"> de {p.full_name || "este paciente"}</span>
                </Button>
                <Button asChild variant="secondary" tone="brand" className="flex-1 sm:flex-none">
                  <Link href={`/schedule?patient=${p.id}`}>
                    <CalendarPlus aria-hidden="true" />
                    Agendar turno<span className="sr-only"> para {p.full_name || "este paciente"}</span>
                  </Link>
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {(cursor || next) && (
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button variant="outline" disabled={!cursor} onClick={() => setCursor(null)}>
            Primera página
          </Button>
          <Button variant="outline" disabled={!next} onClick={() => setCursor(next)}>
            Siguiente
          </Button>
        </div>
      )}
      {creating && (
        <NewPatientModal
          onClose={() => setCreating(false)}
          returnFocus={() => opener.current?.focus()}
          onComplete={(p) => {
            setCreating(false)
            setSelected(p.id)
            setRevision((r) => r + 1)
          }}
        />
      )}
      {selected && (
        <PatientDataModal
          key={selected}
          id={selected}
          administrativeOnly
          mode="read"
          day={new Date().toLocaleDateString("sv-SE")}
          onClose={() => setSelected("")}
          returnFocus={() => (opener.current?.isConnected ? opener.current : document.getElementById("secretary-query"))?.focus()}
          onSaved={() => setRevision((r) => r + 1)}
        />
      )}
    </div>
  )
}
