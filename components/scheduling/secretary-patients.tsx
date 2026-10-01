"use client"
import { useEffect, useState } from "react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { NewPatientModal } from "@/components/patients/new-patient-modal"
import { PatientDataModal } from "@/components/patients/patient-data-modal"
type Patient = { id: string; full_name: string; dni: string | null; created_at: string }
export function SecretaryPatients({
  initiallyCreating = false,
  initialId,
}: {
  initiallyCreating?: boolean
  initialId?: string
}) {
  const [query, setQuery] = useState("")
  const [rows, setRows] = useState<Patient[]>([])
  const [creating, setCreating] = useState(initiallyCreating)
  const [selected, setSelected] = useState(initialId ?? "")
  const [error, setError] = useState("")
  const [revision, setRevision] = useState(0)
  const [cursor, setCursor] = useState<{ date: string; id: string } | null>(null)
  const [next, setNext] = useState<typeof cursor>(null)
  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(() => {
      fetch("/api/patients/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query, cursor }),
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
          if (!controller.signal.aborted)
            setError(e.message || "No se pudieron cargar los pacientes")
        })
    }, 200)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [query, cursor, revision])
  return (
    <div className="mx-auto max-w-5xl space-y-5 p-4 sm:p-8">
      <header className="page-banner tone-patient flex flex-wrap justify-between gap-4">
        <h1 className="text-2xl font-semibold">Pacientes</h1>
        <Button onClick={() => setCreating(true)}>Agregar paciente</Button>
      </header>
      <label className="block">
        Buscar por nombre o documento
        <Input
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setCursor(null)
          }}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      <div className="space-y-3">
        {rows.map((p) => (
          <article
            key={p.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4"
          >
            <div>
              <h2 className="font-semibold">{p.full_name}</h2>
              <p className="text-sm">Documento: {p.dni || "No informado"}</p>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setSelected(p.id)}>
                Ver ficha
              </Button>
              <Button asChild>
                <Link href={`/schedule?patient=${p.id}`}>Agendar turno</Link>
              </Button>
            </div>
          </article>
        ))}
      </div>
      {!rows.length && !error && <p>Sin pacientes para esta búsqueda.</p>}
      <div className="flex gap-2">
        <Button variant="outline" disabled={!cursor} onClick={() => setCursor(null)}>
          Volver al inicio
        </Button>
        <Button variant="outline" disabled={!next} onClick={() => setCursor(next)}>
          Siguiente
        </Button>
      </div>
      {creating && (
        <NewPatientModal
          onClose={() => setCreating(false)}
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
          day={new Date().toISOString().slice(0, 10)}
          onClose={() => setSelected("")}
          returnFocus={() => {}}
          onSaved={() => setRevision((r) => r + 1)}
        />
      )}
    </div>
  )
}
