"use client"
import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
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
  const [attention, setAttention] = useState<{ id: string; version: number; state: string } | null>(
    null,
  )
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
  async function save(
    kind: "request" | "finish" | "link",
    target?: { id: string; version: number },
  ) {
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
  return (
    <section className="space-y-3 rounded-xl border p-4">
      <h2 className="font-semibold">Atención y próximo control</h2>
      {attention?.state === "in_progress" && (
        <Button variant="outline" disabled={busy || uncertain} onClick={() => void save("finish")}>
          Terminar atención y continuar escribiendo
        </Button>
      )}
      {!confirmed &&
        !attention &&
        waiting.map((a) => (
          <Button
            key={a.id}
            disabled={busy || uncertain}
            variant="outline"
            onClick={() => void save("link", a)}
          >
            Vincular esta consulta y atender · {a.label}
          </Button>
        ))}
      {confirmed && (
        <>
          <Button asChild variant="outline">
            <Link href={`/schedule?patient=${patientId}&source=${id}`}>Agendar próximo turno</Link>
          </Button>
          <form
            className="flex flex-wrap items-end gap-3"
            onSubmit={(e) => {
              e.preventDefault()
              void save("request")
            }}
          >
            <label>
              Solicitar control a secretaría antes del
              <Input
                type="date"
                required
                value={due}
                onChange={(e) => setDue(e.target.value)}
                disabled={busy || uncertain}
              />
            </label>
            <Button disabled={busy || uncertain}>Delegar coordinación</Button>
          </form>
          <p className="text-sm text-muted-foreground">
            El texto clínico de seguimiento no se comparte con secretaría. Podés finalizar sin
            reservar un control.
          </p>
        </>
      )}
      {message && <p role="status">{message}</p>}
      {uncertain && (
        <Button
          disabled={busy}
          onClick={() => void save(op.current?.kind === "request" ? "request" : "finish")}
        >
          Comprobar operación
        </Button>
      )}
    </section>
  )
}
