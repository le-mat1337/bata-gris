"use client"
import { useState, type ReactNode } from "react"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { Check, ChevronDown, RefreshCw, Send } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { StatusTag } from "@/components/ui/status-tag"
import { confirmAction } from "@/components/ui/confirm-dialog"
import { ShareLink } from "@/components/admin/share-link"

export type CareAccountInvitation = { id: string; name: string; email: string; status: "pending" | "accepted" | "revoked" | "expired"; expires: string }
type Result = { link: string; name: string; email: string; expiresAt?: string; mailSent: boolean }

// Tono de cada estado; el texto sale de admin.states.invitation.<estado>.
const TONES: Record<CareAccountInvitation["status"], "warning" | "success" | "danger" | "neutral"> = {
  pending: "warning",
  accepted: "success",
  revoked: "danger",
  expired: "neutral",
}
const sr = (chunks: ReactNode) => <span className="sr-only">{chunks}</span>

/** Sin texto del servidor, `fallback` (ya traducido) explica el fallo. */
async function command(body: Record<string, unknown>, fallback: string) {
  const response = await fetch("/api/admin/care/commands", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ operationId: crypto.randomUUID(), ...body }),
    cache: "no-store",
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw Error(data.error ?? fallback)
  return data as { link: string | null; mailSent?: boolean; expiresAt?: string }
}

/**
 * Invitación al portal de cuidado sin ficha de hospital (ADR-034): crea la cuenta y la persona carga
 * después a quien cuida. «Usar este correo» de las solicitudes completa el mail.
 */
export function CareAccountInvites({ invitations, prefill }: { invitations: CareAccountInvitation[]; prefill: string }) {
  const t = useTranslations("admin")
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [result, setResult] = useState<Result | null>(null)
  const pending = invitations.filter((i) => i.status === "pending")
  const past = invitations.filter((i) => i.status !== "pending")

  async function invite(email: string, name: string, replace: boolean) {
    setBusy(true)
    setError("")
    setResult(null)
    try {
      const data = await command({ kind: "invite_account", email, name, replace }, t("errors.unconfirmedCheckList"))
      if (data.link) setResult({ link: new URL(data.link, window.location.origin).href, name, email, expiresAt: data.expiresAt, mailSent: Boolean(data.mailSent) })
      router.refresh()
    } catch (e) {
      setError(e instanceof Error ? e.message : t("care.portal.createFailed"))
    } finally {
      setBusy(false)
    }
  }
  async function revoke(i: CareAccountInvitation) {
    if (
      !(await confirmAction({
        title: t("common.revokeInvitationTitle", { name: i.name }),
        description: t("common.revokeInvitationDescription"),
        confirmLabel: t("common.revoke"),
        cancelLabel: t("common.cancel"),
        tone: "danger",
      }))
    )
      return
    setBusy(true)
    setError("")
    try {
      await command({ kind: "revoke_account_invitation", invitationId: i.id }, t("errors.unconfirmedCheckList"))
      setResult(null)
      router.refresh()
    } catch (e) {
      setError(e instanceof Error ? e.message : t("care.portal.revokeFailed"))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-labelledby="cuidado-portal" className="min-w-0 space-y-4 rounded-card border border-line bg-surface p-5 shadow-card">
      <div className="space-y-0.5">
        <div className="flex items-center gap-2">
          <h2 id="cuidado-portal" className="text-section">
            {t("care.portal.title")}
          </h2>
          <span className="tag tone-neutral tabular-nums">{pending.length}</span>
        </div>
        <p className="text-body-sm text-ink-muted">{t("care.portal.sub")}</p>
      </div>
      {error && (
        <p role="alert" className="rounded-card border border-danger-border bg-danger-soft p-3 text-body-sm text-danger-ink">
          {error}
        </p>
      )}
      {result ? (
        <div className="space-y-4">
          <p role="status" className="flex items-start gap-2 rounded-card border border-ok-border bg-ok-soft p-4 text-body-sm">
            <Check className="mt-0.5 size-4 shrink-0 text-ok-ink" aria-hidden="true" />
            {result.mailSent ? t("common.sent", { what: "invitation", email: result.email }) : t("care.portal.created")}
          </p>
          <ShareLink id="enlace-portal" kind="care-invite" link={result.link} name={result.name} email={result.email} expiresAt={result.expiresAt} />
          <Button variant="outline" onClick={() => setResult(null)}>
            {t("common.inviteAnother")}
          </Button>
        </div>
      ) : (
        <form
          key={prefill}
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault()
            const f = new FormData(e.currentTarget)
            void invite(String(f.get("email")), String(f.get("name")), false)
          }}
        >
          <fieldset disabled={busy} className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="portal-name" className="block text-body-sm font-semibold">
                {t("common.fullName")}
              </label>
              <Input id="portal-name" name="name" minLength={2} maxLength={120} required />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="portal-email" className="block text-body-sm font-semibold">
                {t("common.email")}
              </label>
              <Input id="portal-email" name="email" type="email" maxLength={320} required defaultValue={prefill} />
            </div>
          </fieldset>
          <Button type="submit" disabled={busy}>
            <Send aria-hidden="true" />
            {busy ? t("common.creating") : t("common.createInvitation")}
          </Button>
        </form>
      )}
      {pending.length > 0 && (
        <ul className="divide-y divide-line" aria-label={t("care.portal.pendingList")}>
          {pending.map((i) => (
            <li key={i.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="break-words text-body font-semibold">{i.name}</p>
                <p className="break-all text-body-sm text-ink-muted">
                  {i.email} · {t("common.expires", { when: i.expires })}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <StatusTag tone="warning">{t("states.invitation.pending")}</StatusTag>
                <Button variant="outline" disabled={busy} onClick={() => void invite(i.email, i.name, true)}>
                  <RefreshCw aria-hidden="true" />
                  {t.rich("common.resend", { name: i.name, sr })}
                </Button>
                <Button variant="ghost" tone="danger" disabled={busy} onClick={() => void revoke(i)}>
                  {t.rich("common.revokeInvitationButton", { name: i.name, sr })}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {past.length > 0 && (
        <details className="text-body-sm">
          <summary className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 font-semibold text-brand-ink">
            <ChevronDown className="size-4" aria-hidden="true" />
            {t("common.earlier", { count: past.length })}
          </summary>
          <ul className="divide-y divide-line">
            {past.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="break-words">
                  {i.name} · {i.email}
                </span>
                <span className="flex flex-wrap items-center gap-2">
                  <StatusTag tone={TONES[i.status]}>{t(`states.invitation.${i.status}`)}</StatusTag>
                  {i.status !== "accepted" && (
                    <Button variant="ghost" disabled={busy} onClick={() => void invite(i.email, i.name, false)}>
                      {t.rich("common.inviteAgain", { name: i.name, sr })}
                    </Button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}
