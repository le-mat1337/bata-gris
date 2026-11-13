"use client"
import { careDateTime } from "@/lib/care/datetime"
import { useCallback, useEffect, useRef, useState } from "react"
import { useLocale, useTranslations } from "next-intl"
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
// Se monta en administración (app/admin/cuidado): esa área recibe careNetwork (lib/i18n/areas.ts).
export function CareRecipientManagement({ patientId }: { patientId: string }) {
  const t = useTranslations("careNetwork.recipients")
  const locale = useLocale()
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
    if (!r.ok) throw Error(t("checkError"))
    const d = await r.json()
    if (alive.current) setData(d)
  }, [base, t])
  useEffect(() => {
    alive.current = true
    void load().catch(() => setMessage(t("checkError")))
    return () => {
      alive.current = false
    }
  }, [load, t])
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
        c.action === "authorize" ? t("enabled") : t("revokedDone"),
      )
      await load()
    } catch (e) {
      if (alive.current)
        setMessage(
          e instanceof Error ? e.message : t("uncertain"),
        )
    } finally {
      lock.current = false
      if (alive.current) setBusy(false)
    }
  }
  return (
    <section
      className="min-w-0 space-y-4 rounded-card border border-line bg-surface p-5 shadow-card"
      aria-label={t("title")}
    >
      <h3 className="text-section">{t("title")}</h3>
      <p className="text-body-sm text-ink-muted">{t("intro")}</p>
      {message && (
        <p role="status" className="text-body-sm">
          {message}
        </p>
      )}
      {pending && (
        <Button disabled={busy} onClick={() => void send(pending)}>
          {t("retry")}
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
            {t("doctor")}
            <select
              aria-label={t("doctor")}
              className="field-input font-normal"
              value={doctor}
              required
              disabled={busy || Boolean(pending)}
              onChange={(e) => setDoctor(e.target.value)}
            >
              <option value="">{t("chooseDoctor")}</option>
              {data.doctors.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>
          <Button disabled={busy || Boolean(pending) || !doctor}>
            {t("enable")}
          </Button>
        </form>
      ) : (
        data && (
          <p className="text-body-sm text-ink-muted">{t("noCircle")}</p>
        )
      )}
      {data?.authorizations.map((a) => (
        <article className="space-y-1 rounded-control border border-line p-3 text-body-sm" key={a.id}>
          <p>
            {a.name} · {a.revoked ? t("status.revoked") : t("status.enabled")} · {careDateTime(a.at, undefined, locale)}
          </p>
          {!a.revoked && (
            <details>
              <summary className="inline-flex min-h-11 cursor-pointer items-center font-semibold text-brand-ink">
                {t("revokeAccess")}
              </summary>
              <p>{t("revokeDetail")}</p>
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
                {t("confirmRevoke")}
              </Button>
            </details>
          )}
        </article>
      ))}
    </section>
  )
}
