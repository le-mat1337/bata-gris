"use client"
import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { CalendarDays } from "lucide-react"
import { DayInput, isCompleteDay } from "@/components/ui/day-input"
import { useWorkProtection } from "@/components/consultations/work-protection"
export function ConsultationScheduling({
  id,
  patientId,
  confirmed,
}: {
  id: string
  patientId: string
  confirmed: boolean
}) {
  const [due, setDue] = useState("")
  const [message, setMessage] = useState("")
  const [busy, setBusy] = useState(false)
  const [uncertain, setUncertain] = useState(false)
  const [attention, setAttention] = useState<{ id: string; version: number; state: string } | null>(null)
  const [waiting, setWaiting] = useState<{ id: string; version: number; label: string }[]>([])
  const op = useRef<Record<string, unknown> | null>(null)
  const lock = useRef(false)
  useWorkProtection(busy || uncertain)
  useEffect(() => {
    const c = new AbortController()
    const tick = () => {
      if (document.visibilityState === "visible")
        fetch(`/api/scheduling/consultation?id=${id}`, { signal: c.signal })
          .then(async (r) => {
            if (r.ok) {
              const d = await r.json()
              setAttention(d.appointment)
              setWaiting(d.waiting ?? [])
            }
          })
          .catch(() => {})
    }
    tick()
    const t = setInterval(tick, 5000)
    return () => {
      clearInterval(t)
      c.abort()
    }
  }, [id, confirmed])
  async function save(kind: "request" | "finish" | "link", target?: { id: string; version: number }) {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setMessage("")
    op.current ??= {
      operationId: crypto.randomUUID(),
      kind: kind === "request" ? "request" : "status",
      data:
        kind === "request"
          ? { id: crypto.randomUUID(), consultationId: id, dueDate: due }
          : {
              id: target?.id ?? attention?.id,
              version: target?.version ?? attention?.version,
              state: kind === "link" ? "in_progress" : "attended",
              ...(kind === "link" ? { consultationId: id } : {}),
              reason: "",
            },
    }
    try {
      const r = await fetch("/api/scheduling", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(op.current),
        signal: AbortSignal.timeout(15000),
      })
      const d = await r.json()
      if (!r.ok) {
        if (r.status < 500) {
          op.current = null
          setUncertain(false)
        } else setUncertain(true)
        throw Error(d.error)
      }
      if (d.appointment) setAttention(d.appointment)
      setMessage(
        kind === "request"
          ? "Solicitud enviada a secretaría."
          : kind === "link"
            ? "Consulta vinculada a la atención."
            : "Atención terminada. Podés completar el documento después.",
      )
      op.current = null
      setUncertain(false)
    } catch (e) {
      if (op.current) setUncertain(true)
      setMessage(e instanceof Error ? e.message : "No se pudo comprobar la operación")
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  const linkable = !confirmed && !attention ? waiting : []
  // En el borrador solo aparece si hay algo que hacer: una atención en curso o un turno en espera.
  if (!confirmed && attention?.state !== "in_progress" && !linkable.length && !message && !uncertain) return null
  return (
    <section
      aria-labelledby="control-titulo"
      className="space-y-4 rounded-card border border-line bg-surface p-5 shadow-card sm:p-6"
    >
      <h2 id="control-titulo" className="text-section">
        {confirmed ? "Próximo control" : "Atención"}
      </h2>
      {attention?.state === "in_progress" && (
        <Button variant="outline" disabled={busy || uncertain} onClick={() => void save("finish")}>
          Terminar atención y continuar escribiendo
        </Button>
      )}
      {linkable.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {linkable.map((a) => (
            <Button key={a.id} disabled={busy || uncertain} variant="outline" onClick={() => void save("link", a)}>
              Vincular esta consulta y atender · {a.label}
            </Button>
          ))}
        </div>
      )}
      {confirmed && (
        <>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline">
              <Link href={`/schedule?patient=${patientId}&source=${id}`}>
                <CalendarDays aria-hidden="true" />
                Agendar próximo turno
              </Link>
            </Button>
          </div>
          <form
            className="space-y-2"
            onSubmit={(e) => {
              e.preventDefault()
              if (!isCompleteDay(due)) {
                setMessage("Escribí una fecha completa: día, mes y año.")
                return
              }
              void save("request")
            }}
          >
            <fieldset className="space-y-2" aria-describedby="control-ayuda">
              <legend className="text-body-sm font-semibold">O pedile a secretaría que lo coordine antes del</legend>
              <DayInput
                id="control-fecha"
                value={due}
                onChange={setDue}
                disabled={busy || uncertain}
                after={
                  <Button type="submit" variant="secondary" tone="brand" disabled={busy || uncertain}>
                    Pedir a secretaría
                  </Button>
                }
              />
            </fieldset>
            <p id="control-ayuda" className="text-body-sm text-ink-muted">
              Secretaría recibe solo la fecha límite, no el texto clínico. Reservar un control es opcional.
            </p>
          </form>
        </>
      )}
      {message && (
        <p role="status" className="text-body-sm font-medium">
          {message}
        </p>
      )}
      {uncertain && (
        <Button disabled={busy} onClick={() => void save(op.current?.kind === "request" ? "request" : "finish")}>
          Comprobar operación
        </Button>
      )}
    </section>
  )
}
