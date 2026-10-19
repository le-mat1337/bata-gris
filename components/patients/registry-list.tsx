"use client"
import { careDateTime } from "@/lib/care/datetime"
import { documentLabel, type ExtendedPatient } from "@/lib/patients/presentation"
import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { CONSULTATION_PRESENTATION } from "@/lib/consultations/presentation"
import type { ConsultationStatus } from "@/lib/consultations/types"
import { useListMemory, type Filters, type Cursor } from "./list-memory"

export type PatientIdentity = ExtendedPatient & {
  id: string
  full_name: string | null
  dni: string | null
  birth_date: string | null
  created_at: string
}
type Row = PatientIdentity & {
  status?: ConsultationStatus
  patient?: PatientIdentity | null
  follow_up_required?: boolean
  interconsultation_decision?: string
}
export function Identity({ patient }: { patient: PatientIdentity }) {
  return (
    <div className="min-w-0 break-words">
      <p className="font-semibold">{patient.full_name || "Paciente sin nombre informado"}</p>
      <p className="text-sm text-muted-foreground">
        {documentLabel(patient)} · Nacimiento: {patient.birth_date || "No informado"}
      </p>
      <p className="text-xs text-muted-foreground break-all">Ficha: {patient.id}</p>
    </div>
  )
}
export function RegistryList({
  kind,
  patientId,
  onSelect,
  initialQuery = "",
  scope,
  pending = false,
  compact,
  disabled = false,
}: {
  kind: "patients" | "consultations"
  patientId?: string
  onSelect?: (p: PatientIdentity) => void
  initialQuery?: string
  scope?: string
  pending?: boolean
  compact?: number
  disabled?: boolean
}) {
  const memory = useListMemory()
  const key = scope || `${kind}:${patientId || "all"}`
  const [saved] = useState(() => (initialQuery ? undefined : memory?.get(key)))
  const [filters, setFilters] = useState<Filters>(
    saved?.filters || { query: initialQuery, ...(pending ? { status: "pending" } : {}) },
  )
  const [form, setForm] = useState(filters)
  const [pages, setPages] = useState<(Cursor | null)[]>(saved?.pages || [null])
  const [rows, setRows] = useState<Row[]>([])
  const [next, setNext] = useState<Cursor | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const before = useRef(filters.before)
  const region = useRef<HTMLDivElement>(null)
  const restore = useRef(true)
  useEffect(() => {
    const controller = new AbortController()
    fetch(`/api/${kind}/search`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...filters, patientId }),
      cache: "no-store",
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]),
    })
      .then(async (r) => {
        if (!r.ok) throw new Error()
        return r.json()
      })
      .then((data) => {
        if (controller.signal.aborted) return
        setRows(data[kind])
        setNext(data.next)
        before.current = data.before
        setError("")
        if (restore.current) {
          restore.current = false
          requestAnimationFrame(() => {
            if (saved?.focus) document.getElementById(saved.focus)?.focus({ preventScroll: true })
            if (saved) window.scrollTo(0, saved.scroll)
          })
        }
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setError("No se pudo cargar el listado. Reintentá sin cambiar tus filtros.")
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [kind, filters, patientId, saved])
  useEffect(() => {
    const rememberPosition = () =>
      memory?.set(key, {
        filters: { ...filters, before: before.current },
        pages,
        scroll: window.scrollY,
        focus: document.activeElement?.id,
      })
    window.addEventListener("scroll", rememberPosition, { passive: true })
    return () => window.removeEventListener("scroll", rememberPosition)
  }, [memory, key, filters, pages])
  const remember = (id: string) =>
    memory?.set(key, {
      filters: { ...filters, before: before.current },
      pages,
      scroll: window.scrollY,
      focus: id,
    })
  const move = (cursor: Cursor | null, stack: (Cursor | null)[]) => {
    setLoading(true)
    setError("")
    setPages(stack)
    setFilters({ ...filters, before: before.current, cursor })
    region.current?.focus()
  }
  return (
    <div className="space-y-4" ref={region} tabIndex={-1}>
      {!compact && (
        <form
          className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault()
            setLoading(true)
            setError("")
            before.current = undefined
            setPages([null])
            setFilters({ ...form, before: undefined, cursor: null })
          }}
        >
          {!patientId && (
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor={`${key}-search`}>Buscar por nombre, apellido o documento</Label>
              <Input
                id={`${key}-search`}
                value={form.query}
                maxLength={150}
                autoComplete="off"
                onChange={(e) => setForm({ ...form, query: e.target.value })}
              />
            </div>
          )}
          {kind === "consultations" && (
            <>
              <div className="space-y-2">
                <Label htmlFor={`${key}-status`}>Estado</Label>
                <select
                  className="flex min-h-11 w-full rounded-md border bg-background px-3"
                  id={`${key}-status`}
                  value={form.status || ""}
                  onChange={(e) => setForm({ ...form, status: e.target.value || undefined })}
                >
                  <option value="">Todos los estados</option>
                  <option value="pending">Todas las pendientes</option>
                  {Object.entries(CONSULTATION_PRESENTATION).map(([value, p]) => (
                    <option key={value} value={value}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {(["from", "to"] as const).map((field) => (
                  <div key={field} className="min-w-0 space-y-2">
                    <Label htmlFor={`${key}-${field}`}>
                      {field === "from" ? "Desde (UTC)" : "Hasta (UTC)"}
                    </Label>
                    <Input
                      id={`${key}-${field}`}
                      type="date"
                      value={form[field] || ""}
                      onChange={(e) => setForm({ ...form, [field]: e.target.value || undefined })}
                    />
                  </div>
                ))}
              </div>
            </>
          )}
          <Button type="submit" disabled={loading}>
            Aplicar filtros
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={loading}
            onClick={() => {
              setLoading(true)
              setError("")
              before.current = undefined
              setPages([null])
              setFilters({ ...filters, before: undefined, cursor: null })
            }}
          >
            Actualizar
          </Button>
        </form>
      )}
      {!compact && (
        <p className="text-sm text-muted-foreground">
          Más recientes primero · Página {pages.length}. Filtros y posición se conservan al volver
          durante esta sesión de navegación; se descartan al recargar.
        </p>
      )}
      {loading ? (
        <p role="status">Cargando…</p>
      ) : error ? (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      ) : rows.length === 0 ? (
        <p role="status" className="rounded-xl border bg-card p-6">
          No hay resultados para estos filtros.
        </p>
      ) : (
        <div className="space-y-3">
          {rows.slice(0, compact || rows.length).map((row) => {
            const id = `${key}-row-${row.id}`
            const p = kind === "patients" ? row : row.patient
            return (
              <article key={row.id} className="space-y-3 rounded-xl border bg-card p-4">
                {p ? (
                  <Identity patient={p} />
                ) : (
                  <p className="font-semibold">Paciente sin identificar</p>
                )}
                {row.status && (
                  <div className="flex flex-wrap gap-2">
                    <Badge variant="outline">
                      {CONSULTATION_PRESENTATION[row.status]?.label || row.status}
                    </Badge>
                    <span className="text-sm">
                      {careDateTime(row.created_at)}
                    </span>
                    {row.follow_up_required && <Badge variant="outline">Seguimiento</Badge>}
                    {row.interconsultation_decision === "pending" && (
                      <Badge variant="outline">Interconsulta pendiente</Badge>
                    )}
                  </div>
                )}
                {onSelect ? (
                  <Button
                    id={id}
                    type="button"
                    variant="outline"
                    disabled={disabled}
                    onClick={() => onSelect(row)}
                  >
                    Seleccionar esta ficha
                  </Button>
                ) : (
                  <Link
                    id={id}
                    prefetch={false}
                    onClick={() => remember(id)}
                    className="inline-flex min-h-11 items-center font-semibold text-primary underline"
                    href={`/${kind}/${row.id}`}
                  >
                    {kind === "patients"
                      ? "Ver ficha e historial"
                      : CONSULTATION_PRESENTATION[row.status!]?.action || "Ver consulta"}
                  </Link>
                )}
              </article>
            )
          })}
        </div>
      )}
      {!compact && (
        <div className="flex flex-wrap gap-3">
          <Button
            variant="outline"
            disabled={loading || pages.length < 2}
            onClick={() => move(pages[pages.length - 2], pages.slice(0, -1))}
          >
            Anterior
          </Button>
          <Button
            variant="outline"
            disabled={loading || !!error || !next}
            onClick={() => next && move(next, [...pages, next])}
          >
            Siguiente
          </Button>
        </div>
      )}
      {compact && (
        <div className="flex flex-wrap gap-3">
          <Link
            className="inline-flex min-h-11 items-center text-primary underline"
            href="/consultations"
          >
            Ver todas las consultas
          </Link>
          {error && (
            <Button
              variant="outline"
              onClick={() => {
                setLoading(true)
                before.current = undefined
                setPages([null])
                setFilters({ ...filters, before: undefined, cursor: null })
              }}
            >
              Reintentar
            </Button>
          )}
        </div>
      )}
    </div>
  )
}
