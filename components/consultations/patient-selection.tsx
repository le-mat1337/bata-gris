"use client"

import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { PatientDialog, deviceDay } from "@/components/patients/patient-form"
import { QuickStart } from "./quick-start"
import { PatientAvatar } from "@/components/patients/patient-avatar"
import type { ExtendedPatient } from "@/lib/patients/presentation"
import { patientAge } from "@/lib/patients/directory"
import { dayInWords, patientDocument } from "@/lib/ui-patient"
import { cn } from "@/lib/utils"
import { useWorkProtection } from "./work-protection"
import { CheckCircle2, Play, Plus, Search } from "lucide-react"

export type PatientIdentity = ExtendedPatient & {
  id: string
  full_name: string | null
  dni: string | null
  birth_date: string | null
  created_at: string
}

export function PatientSelection({
  onClose,
  onStarted,
  returnFocus,
  onSelected,
}: {
  onClose?: () => void
  onStarted?: (id: string) => void
  returnFocus?: () => void
  onSelected?: (patient: PatientIdentity) => void
}) {
  const router = useRouter()
  const [query, setQuery] = useState("")
  const [rows, setRows] = useState<PatientIdentity[]>([])
  const [selected, setSelected] = useState<PatientIdentity | null>(null)
  const [adding, setAdding] = useState(false)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [uncertain, setUncertain] = useState(false)
  const [error, setError] = useState("")
  const [searchError, setSearchError] = useState("")
  const [retry, setRetry] = useState(0)
  const lock = useRef(false)
  // This identifier contains no patient data. Reusing it reconciles a lost response.
  const operation = useRef<string | null>(null)
  const search = useRef<HTMLInputElement>(null)
  useWorkProtection(busy || uncertain)
  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      setLoading(true)
      setSearchError("")
      try {
        const r = await fetch("/api/patients/search", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query }),
          cache: "no-store",
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]),
        })
        const data = await r.json()
        if (!r.ok) throw Error("No se pudo buscar. Reintentá conservando la selección.")
        if (!controller.signal.aborted) setRows(data.patients)
      } catch {
        if (!controller.signal.aborted)
          setSearchError("No se pudo buscar. Reintentá conservando la selección.")
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }, 250)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [query, retry])
  async function start(chosen: PatientIdentity | null = selected) {
    if (lock.current || !chosen) return
    if (onSelected && chosen) {
      onSelected(chosen)
      return
    }
    setSelected(chosen)
    lock.current = true
    setBusy(true)
    setError("")
    operation.current ??= crypto.randomUUID()
    try {
      const r = await fetch("/api/consultations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          operationId: operation.current,
          patientId: chosen!.id,
        }),
        signal: AbortSignal.timeout(20000),
      })
      const d = await r.json()
      if (!r.ok || !d.consultationId) throw Error(d.error ?? "No se pudo comprobar el inicio de la consulta.")
      setUncertain(false)
      if (onStarted) onStarted(d.consultationId)
      else router.replace(`/consultations/${d.consultationId}`)
    } catch (e) {
      setUncertain(true)
      setError(e instanceof Error ? e.message : "No se pudo comprobar el inicio.")
      lock.current = false
      setBusy(false)
    }
  }
  if (adding)
    return (
      <QuickStart
        onClose={() => setAdding(false)}
        onStarted={(id) => {
          if (onStarted) onStarted(id)
          else router.replace(`/consultations/${id}`)
        }}
      />
    )
  const today = deviceDay()
  const describe = (p: PatientIdentity) =>
    [
      patientDocument(p),
      p.birth_date ? patientAge({ birth_date: p.birth_date, age: null }, today) : null,
      p.birth_date ? `Nació el ${dayInWords(p.birth_date)}` : "Nacimiento no informado",
    ]
      .filter(Boolean)
      .join(" · ")
  const firstName = selected?.full_name?.trim().split(/\s+/)[0]
  return (
    <PatientDialog
      busy={busy || uncertain}
      title={onSelected ? "Asociar ficha de paciente" : "Nueva consulta"}
      description={onSelected ? "Elegí la ficha que corresponde." : "Elegí al paciente. La consulta empieza cuando confirmás."}
      onRequestClose={() => {
        if (busy || uncertain) return
        if (onClose) onClose()
        else router.push("/consultations")
      }}
      onOpenAutoFocus={(e) => {
        e.preventDefault()
        search.current?.focus()
      }}
      onCloseAutoFocus={(event) => {
        if (returnFocus) {
          event.preventDefault()
          returnFocus()
        }
      }}
      footer={
        onSelected ? null : (
          <>
            <Button
              variant="outline"
              disabled={busy || uncertain}
              onClick={() => {
                if (onClose) onClose()
                else router.push("/consultations")
              }}
            >
              Cancelar
            </Button>
            <Button disabled={busy || !selected} onClick={() => void start()}>
              <Play aria-hidden="true" />
              {busy
                ? "Iniciando consulta…"
                : uncertain
                  ? "Comprobar y continuar"
                  : firstName
                    ? `Iniciar consulta con ${firstName}`
                    : "Iniciar consulta"}
            </Button>
          </>
        )
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">
          <div className="relative min-w-0 flex-1 basis-56">
            <Search aria-hidden="true" className="absolute left-4 top-1/2 size-4 -translate-y-1/2 text-ink-muted" />
            <input
              ref={search}
              className="field-input pl-11"
              aria-label="Buscar por nombre, apellido o documento"
              placeholder="Nombre, apellido o documento"
              autoComplete="off"
              value={query}
              disabled={busy || uncertain}
              onChange={(e) => {
                setQuery(e.target.value)
                setLoading(true)
              }}
            />
          </div>
          <Button variant="outline" disabled={busy || uncertain || !!onSelected} onClick={() => setAdding(true)}>
            <Plus aria-hidden="true" />
            Nuevo paciente
          </Button>
        </div>
        <div role="group" aria-label="Resultados de pacientes" aria-busy={loading} className="space-y-1">
          {loading ? (
            <p role="status" className="px-1 text-body-sm text-ink-muted">
              Buscando pacientes…
            </p>
          ) : searchError ? (
            <div role="alert" className="flex flex-wrap items-center gap-3 rounded-control border border-danger-border bg-danger-soft px-4 py-3 text-body-sm text-danger-ink">
              <p className="min-w-0 flex-1 font-medium">{searchError}</p>
              <Button variant="outline" onClick={() => setRetry((n) => n + 1)}>
                Reintentar búsqueda
              </Button>
            </div>
          ) : !rows.length ? (
            <p className="px-1 text-body-sm text-ink-muted">No encontramos pacientes. Podés crear una ficha con «Nuevo paciente».</p>
          ) : (
            <>
              <p className="px-1 text-meta text-ink-muted" role="status">
                {query.trim()
                  ? `${rows.length} ${rows.length === 1 ? "paciente encontrado" : "pacientes encontrados"}`
                  : "Incorporados recientemente"}
              </p>
              <ul className="space-y-1">
                {rows.map((p) => {
                  const chosen = selected?.id === p.id
                  return (
                    <li key={p.id}>
                      <button
                        type="button"
                        aria-pressed={chosen}
                        disabled={busy || uncertain}
                        onClick={() => {
                          setError("")
                          if (onSelected) void start(p)
                          else setSelected(p)
                        }}
                        className={cn(
                          "flex min-h-16 w-full items-center gap-3 rounded-control px-3 py-2 text-left",
                          chosen ? "bg-brand-soft ring-2 ring-inset ring-brand" : "hover:bg-surface-muted",
                        )}
                      >
                        <PatientAvatar name={p.full_name} size="sm" />
                        <span className="min-w-0 flex-1">
                          <span className="block break-words text-body font-semibold">
                            {onSelected ? "Asociar a " : ""}
                            {p.full_name || "Nombre no informado"}
                          </span>
                          <span className="block text-body-sm tabular-nums text-ink-muted">{describe(p)}</span>
                        </span>
                        {chosen && <CheckCircle2 aria-hidden="true" className="size-5 shrink-0 text-brand-ink" />}
                      </button>
                    </li>
                  )
                })}
              </ul>
            </>
          )}
        </div>
        {selected && !onSelected && (
          <div role="status" className="rounded-control border border-brand-border bg-brand-soft p-3">
            <p className="text-body-sm">Vas a iniciar la consulta con</p>
            <p className="break-words text-body font-semibold tabular-nums">
              {selected.full_name || "Nombre no informado"} · {describe(selected)}
            </p>
            {uncertain && (
              <p className="mt-1 text-body-sm text-ink-muted">Verificá que los datos correspondan al paciente.</p>
            )}
          </div>
        )}
        {error && (
          <p role="alert" className="text-body-sm font-medium text-danger-ink">
            {error}
            {uncertain && " Comprobá el inicio con el mismo intento para evitar duplicados."}
          </p>
        )}
      </div>
    </PatientDialog>
  )
}
