"use client"
import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { useLocale, useTranslations } from "next-intl"
import { Button } from "@/components/ui/button"
import { CalendarDays } from "lucide-react"
import { DayInput, isCompleteDay } from "@/components/ui/day-input"
import { useWorkProtection } from "@/components/consultations/work-protection"
import { clockLabel } from "./schedule-utils"
// i18n-ignore: rótulo que arma la base (consultation_appointment) para un turno en espera sin horario.
const SQL_WALK_IN = "Llegada sin turno"
export function ConsultationScheduling({
  id,
  patientId,
  confirmed,
}: {
  id: string
  patientId: string
  confirmed: boolean
}) {
  const t = useTranslations("schedule.consultation")
  const ts = useTranslations("schedule")
  const locale = useLocale()
  // El rótulo viene de SQL en español («Llegada sin turno» o «HH:MM»): se muestra en el idioma de la pantalla.
  const waitingLabel = (label: string) => (label === SQL_WALK_IN ? ts("walkIn") : clockLabel(label, locale))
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
        kind === "request" ? t("requestSent") : kind === "link" ? t("linked") : t("finished"),
      )
      op.current = null
      setUncertain(false)
    } catch (e) {
      if (op.current) setUncertain(true)
      setMessage(e instanceof Error ? e.message : t("unverified"))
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
        {confirmed ? t("nextFollowUp") : t("visit")}
      </h2>
      {attention?.state === "in_progress" && (
        <Button variant="outline" disabled={busy || uncertain} onClick={() => void save("finish")}>
          {t("finishAndWrite")}
        </Button>
      )}
      {linkable.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {linkable.map((a) => (
            <Button key={a.id} disabled={busy || uncertain} variant="outline" onClick={() => void save("link", a)}>
              {t("link", { label: waitingLabel(a.label) })}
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
                {t("bookNext")}
              </Link>
            </Button>
          </div>
          <form
            className="space-y-2"
            onSubmit={(e) => {
              e.preventDefault()
              if (!isCompleteDay(due)) {
                setMessage(ts("completeDate"))
                return
              }
              void save("request")
            }}
          >
            <fieldset className="space-y-2" aria-describedby="control-ayuda">
              <legend className="text-body-sm font-semibold">{t("askLegend")}</legend>
              <DayInput
                id="control-fecha"
                value={due}
                onChange={setDue}
                disabled={busy || uncertain}
                after={
                  <Button type="submit" variant="secondary" tone="brand" disabled={busy || uncertain}>
                    {t("ask")}
                  </Button>
                }
              />
            </fieldset>
            <p id="control-ayuda" className="text-body-sm text-ink-muted">
              {t("askHelp")}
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
          {t("check")}
        </Button>
      )}
    </section>
  )
}
