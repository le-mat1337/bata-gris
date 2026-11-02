"use client"
import { useState } from "react"
import { useRouter } from "next/navigation"
import { Check, ChevronDown, RefreshCw, Send } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { StatusTag } from "@/components/ui/status-tag"
import { confirmAction } from "@/components/ui/confirm-dialog"
import { ShareLink } from "@/components/admin/share-link"

export type CareAccountInvitation = { id: string; name: string; email: string; status: "pending" | "accepted" | "revoked" | "expired"; expires: string }
type Result = { link: string; name: string; email: string; expiresAt?: string; mailSent: boolean }

const STATES: Record<CareAccountInvitation["status"], [string, "warning" | "success" | "danger" | "neutral"]> = {
  pending: ["Pendiente", "warning"],
  accepted: ["Aceptada", "success"],
  revoked: ["Revocada", "danger"],
  expired: ["Vencida", "neutral"],
}

async function command(body: Record<string, unknown>) {
  const response = await fetch("/api/admin/care/commands", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ operationId: crypto.randomUUID(), ...body }),
    cache: "no-store",
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw Error(data.error ?? "No pudimos confirmar la operación. Revisá la lista antes de reintentar.")
  return data as { link: string | null; mailSent?: boolean; expiresAt?: string }
}

/**
 * Invitación al portal de cuidado sin ficha de hospital (ADR-034): crea la cuenta y la persona carga
 * después a quien cuida. «Usar este correo» de las solicitudes completa el mail.
 */
export function CareAccountInvites({ invitations, prefill }: { invitations: CareAccountInvitation[]; prefill: string }) {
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
      const data = await command({ kind: "invite_account", email, name, replace })
      if (data.link) setResult({ link: new URL(data.link, window.location.origin).href, name, email, expiresAt: data.expiresAt, mailSent: Boolean(data.mailSent) })
      router.refresh()
    } catch (e) {
      setError(e instanceof Error ? e.message : "No pudimos crear la invitación.")
    } finally {
      setBusy(false)
    }
  }
  async function revoke(i: CareAccountInvitation) {
    if (!(await confirmAction({ title: `¿Revocar la invitación de ${i.name}?`, description: "El enlace deja de servir para crear la cuenta.", confirmLabel: "Revocar", tone: "danger" }))) return
    setBusy(true)
    setError("")
    try {
      await command({ kind: "revoke_account_invitation", invitationId: i.id })
      setResult(null)
      router.refresh()
    } catch (e) {
      setError(e instanceof Error ? e.message : "No pudimos revocarla.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-labelledby="cuidado-portal" className="min-w-0 space-y-4 rounded-card border border-line bg-surface p-5 shadow-card">
      <div className="space-y-0.5">
        <div className="flex items-center gap-2">
          <h2 id="cuidado-portal" className="text-section">
            Invitar al portal de cuidado
          </h2>
          <span className="tag tone-neutral tabular-nums">{pending.length}</span>
        </div>
        <p className="text-body-sm text-ink-muted">Para quien cuida a un familiar, sin ficha en un hospital. Le llega un mail para crear su cuenta y después carga a la persona que cuida.</p>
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
            {result.mailSent ? `Le mandamos la invitación por mail a ${result.email}. Si no le llega, compartile el enlace:` : "Invitación creada. Mandale el enlace ahora: se muestra una sola vez."}
          </p>
          <ShareLink id="enlace-portal" kind="care-invite" link={result.link} name={result.name} email={result.email} expiresAt={result.expiresAt} />
          <Button variant="outline" onClick={() => setResult(null)}>
            Invitar a otra persona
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
                Nombre y apellido
              </label>
              <Input id="portal-name" name="name" minLength={2} maxLength={120} required />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="portal-email" className="block text-body-sm font-semibold">
                Email
              </label>
              <Input id="portal-email" name="email" type="email" maxLength={320} required defaultValue={prefill} />
            </div>
          </fieldset>
          <Button type="submit" disabled={busy}>
            <Send aria-hidden="true" />
            {busy ? "Creando…" : "Crear invitación"}
          </Button>
        </form>
      )}
      {pending.length > 0 && (
        <ul className="divide-y divide-line" aria-label="Invitaciones al portal pendientes">
          {pending.map((i) => (
            <li key={i.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="break-words text-body font-semibold">{i.name}</p>
                <p className="break-all text-body-sm text-ink-muted">
                  {i.email} · vence {i.expires}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <StatusTag tone="warning">Pendiente</StatusTag>
                <Button variant="outline" disabled={busy} onClick={() => void invite(i.email, i.name, true)}>
                  <RefreshCw aria-hidden="true" />
                  Reenviar<span className="sr-only"> la invitación de {i.name}</span>
                </Button>
                <Button variant="ghost" tone="danger" disabled={busy} onClick={() => void revoke(i)}>
                  Revocar<span className="sr-only"> la invitación de {i.name}</span>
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
            Anteriores · {past.length}
          </summary>
          <ul className="divide-y divide-line">
            {past.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="break-words">
                  {i.name} · {i.email}
                </span>
                <span className="flex flex-wrap items-center gap-2">
                  <StatusTag tone={STATES[i.status][1]}>{STATES[i.status][0]}</StatusTag>
                  {i.status !== "accepted" && (
                    <Button variant="ghost" disabled={busy} onClick={() => void invite(i.email, i.name, false)}>
                      Invitar de nuevo<span className="sr-only"> a {i.name}</span>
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
