"use client"
import { careDateTime } from "@/lib/care/datetime"
import { useCallback, useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import type { RecipientCommand } from "@/lib/care/summaries"
type Access = {
  circleId: string | null
  doctors: { id: string; name: string }[]
  authorizations: {
    id: string
    doctorId: string
    name: string
    at: string
    revoked: boolean
  }[]
}
export function CareRecipientManagement({ patientId }: { patientId: string }) {
  const [data, setData] = useState<Access | null>(null),
    [doctor, setDoctor] = useState(""),
    [message, setMessage] = useState(""),
    [pending, setPending] = useState<RecipientCommand | null>(null),
    [busy, setBusy] = useState(false)
  const alive = useRef(true),
    lock = useRef(false),
    base = `/api/admin/care/patients/${patientId}/recipients`
  const load = useCallback(async () => {
    const r = await fetch(base, {
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    })
    if (!r.ok) throw Error("No pudimos comprobar las autorizaciones.")
    const d = await r.json()
    if (alive.current) setData(d)
  }, [base])
  useEffect(() => {
    alive.current = true
    void load().catch(() =>
      setMessage("No pudimos comprobar las autorizaciones."),
    )
    return () => {
      alive.current = false
    }
  }, [load])
  async function send(c: RecipientCommand) {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setPending(c)
    setMessage("")
    try {
      const r = await fetch(base, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(c),
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
      })
      const result = await r.json()
      if (!alive.current) return
      if (!r.ok) {
        if (r.status < 500) setPending(null)
        throw Error(result.error)
      }
      setPending(null)
      setMessage(
        c.action === "authorize"
          ? "Destinatario habilitado. El círculo debe publicar explícitamente una versión."
          : "Autorización revocada y publicaciones retiradas. Una nueva autorización no las reactivará.",
      )
      await load()
    } catch (e) {
      if (alive.current)
        setMessage(
          e instanceof Error
            ? e.message
            : "Resultado incierto. Comprobá el mismo pedido.",
        )
    } finally {
      lock.current = false
      if (alive.current) setBusy(false)
    }
  }
  return (
    <section
      className="min-w-0 space-y-4 rounded-card border border-line bg-surface p-5 shadow-card"
      aria-label="Destinatarios médicos de resúmenes"
    >
      <h3 className="text-section">
        Destinatarios médicos de resúmenes
      </h3>
      <p className="text-body-sm text-ink-muted">
        Habilitá un médico activo del mismo hospital para recibir versiones que
        el círculo decida compartir. Esta gestión no permite consultar el diario
        ni los resúmenes.
      </p>
      {message && (
        <p role="status" className="text-body-sm">
          {message}
        </p>
      )}
      {pending && (
        <Button disabled={busy} onClick={() => void send(pending)}>
          Comprobar el mismo pedido de autorización
        </Button>
      )}
      {data?.circleId ? (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault()
            void send({
              action: "authorize",
              operationId: crypto.randomUUID(),
              id: crypto.randomUUID(),
              doctorId: doctor,
              expectedVersion: 0,
            })
          }}
        >
          <label className="block space-y-1.5 text-body-sm font-semibold">
            Médico destinatario
            <select
              aria-label="Médico destinatario"
              className="field-input font-normal"
              value={doctor}
              required
              disabled={busy || Boolean(pending)}
              onChange={(e) => setDoctor(e.target.value)}
            >
              <option value="">Elegí el médico</option>
              {data.doctors.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>
          <Button disabled={busy || Boolean(pending) || !doctor}>
            Habilitar destinatario
          </Button>
        </form>
      ) : (
        data && (
          <p className="text-body-sm text-ink-muted">Primero creá el círculo mediante una invitación a esta ficha.</p>
        )
      )}
      {data?.authorizations.map((a) => (
        <article className="space-y-1 rounded-control border border-line p-3 text-body-sm" key={a.id}>
          <p>
            {a.name} · {a.revoked ? "Revocada" : "Habilitada"} · {careDateTime(a.at)}
          </p>
          {!a.revoked && (
            <details>
              <summary className="inline-flex min-h-11 cursor-pointer items-center font-semibold text-brand-ink">
                Revocar acceso a resúmenes
              </summary>
              <p>
                También retira las publicaciones asociadas. No afecta otras
                fichas ni recupera copias descargadas.
              </p>
              <Button
                variant="outline"
                disabled={busy || Boolean(pending)}
                onClick={() =>
                  void send({
                    action: "revoke",
                    operationId: crypto.randomUUID(),
                    id: a.id,
                    doctorId: a.doctorId,
                    expectedVersion: 1,
                  })
                }
              >
                Confirmar revocación de destinatario
              </Button>
            </details>
          )}
        </article>
      ))}
    </section>
  )
}
