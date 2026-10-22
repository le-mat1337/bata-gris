"use client"

import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { QuickStart } from "./quick-start"
import { PatientAvatar } from "@/components/patients/patient-avatar"
import type { ExtendedPatient } from "@/lib/patients/presentation"
import { documentLabel } from "@/lib/patients/presentation"
import { calendarLabel } from "@/lib/home/dates"
import { useWorkProtection } from "./work-protection"
import { ArrowRight, CheckCircle2, Plus, Search } from "lucide-react"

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
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy && !uncertain) {
          if (onClose) onClose()
          else router.push("/consultations")
        }
      }}
    >
      <DialogContent
        onCloseAutoFocus={(event) => {
          if (returnFocus) {
            event.preventDefault()
            returnFocus()
          }
        }}
        className="voice-flow max-h-[90dvh] max-w-xl overflow-y-auto overscroll-contain tone-patient patient-dialog"
        onOpenAutoFocus={(e) => {
          e.preventDefault()
          search.current?.focus()
        }}
        onEscapeKeyDown={(e) => {
          if (busy || uncertain) e.preventDefault()
        }}
        onInteractOutside={(e) => e.preventDefault()}
      >
        <div>
          <DialogTitle className="text-2xl text-foreground">
            {onSelected ? "Asociar ficha de paciente" : "Nueva consulta"}
          </DialogTitle>
          <DialogDescription className="mt-1">Elegí al paciente para comenzar.</DialogDescription>
        </div>
        <div className="flex flex-wrap gap-2">
          <div className="relative min-w-40 flex-1">
            <Search className="absolute left-3 top-3 size-4 text-muted-foreground" />
            <Input
              ref={search}
              className="pl-9"
              aria-label="Buscar por nombre, apellido o documento"
              placeholder="Nombre, apellido o documento"
              value={query}
              disabled={busy || uncertain}
              onChange={(e) => {
                setQuery(e.target.value)
                setLoading(true)
              }}
            />
          </div>
          <Button
            variant="outline"
            tone="patient"
            disabled={busy || uncertain || !!onSelected}
            onClick={() => setAdding(true)}
          >
            <Plus className="mr-2 size-4" />
            Nuevo paciente
          </Button>
        </div>
        <div
          className="max-h-64 overflow-y-auto overscroll-contain rounded-xl border border-border bg-white"
          aria-label="Resultados de pacientes"
          aria-busy={loading}
        >
          {loading ? (
            <p role="status" className="p-4">
              Buscando pacientes…
            </p>
          ) : searchError ? (
            <div className="p-4">
              <p role="alert">{searchError}</p>
              <Button variant="outline" onClick={() => setRetry((n) => n + 1)}>
                Reintentar búsqueda
              </Button>
            </div>
          ) : !rows.length ? (
            <p className="p-4">No encontramos pacientes. Podés crear una ficha.</p>
          ) : (
            rows.map((p) => (
              <button
                key={p.id}
                type="button"
                aria-pressed={selected?.id === p.id}
                disabled={busy || uncertain}
                onClick={() => {
                  setError("")
                  void start(p)
                }}
                className={`flex min-h-16 w-full items-center gap-3 border-b p-3 text-left last:border-0 ${selected?.id === p.id ? "bg-brand-soft" : "hover:bg-brand-soft"}`}
              >
                <PatientAvatar name={p.full_name} />
                <span className="min-w-0 flex-1">
                  <span className="block break-words font-semibold">
                    {onSelected ? "Asociar a " : ""}
                    {p.full_name || "Nombre no informado"}
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {documentLabel(p)} · Nacimiento:{" "}
                    {p.birth_date ? calendarLabel(p.birth_date) : "No informado"}
                  </span>
                </span>
                {selected?.id === p.id && (
                  <CheckCircle2 className="size-5 shrink-0 text-primary" />
                )}
              </button>
            ))
          )}
        </div>
        {uncertain && (
          <div className="rounded-lg bg-accent/60 p-4" role="status">
            <p className="mb-2 text-sm font-semibold">
              Paciente seleccionado
            </p>
            {selected ? (
              <>
                <p className="font-semibold">{selected.full_name}</p>
                <p className="text-sm">
                  {documentLabel(selected)} · Nacimiento:{" "}
                  {selected.birth_date ? calendarLabel(selected.birth_date) : "No informado"}
                </p>
                <p className="mt-2 text-xs text-muted-foreground">
                  Verificá que los datos correspondan al paciente.
                </p>
              </>
            ) : (
              <p className="text-sm">Seleccioná una persona de los resultados.</p>
            )}
          </div>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
            {uncertain && " Comprobá el inicio con el mismo intento para evitar duplicados."}
          </p>
        )}
        <div className={uncertain ? "flex flex-wrap items-center justify-between gap-3 border-t pt-4" : "hidden"}>
          {uncertain && (
            <Button disabled={busy || (!selected)} onClick={() => void start()}>
              {busy ? "Iniciando…" : uncertain ? "Comprobar y continuar" : "Iniciar consulta"}
              <ArrowRight className="ml-2 size-4" />
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
