"use client"
import { useCallback, useEffect, useRef, useState, type ReactNode, type Ref } from "react"
import { useTranslations } from "next-intl"
import { Copy, Mail, MessageCircle, Send, Trash2, UserPlus } from "lucide-react"
import type { CarePatientSummary } from "@/lib/care/contracts"
import { memberCommandSchema, memberInvitationsReadSchema, type MemberCommand, type MemberInvitation } from "@/lib/care/member-invitations"
import { CareRequestError, useCareIO } from "../use-care-io"
import { useToast } from "../proto/shell"
import { firstName } from "../proto/people"
import { Card, CardTitle, Empty, ErrorBox, Note, Tag, btnSm } from "./ui"
import { useFormat } from "@/lib/i18n/use-format"

// CU-10: un integrante invita a otro familiar a compartir el cuidado, sin pedirle al hospital.
// Revisión explícita antes de crear; el enlace se muestra una sola vez y Bata Gris no lo envía.
// Estado → tono; el texto es careNetwork.invite.status.<estado>.
const STATUS: Record<MemberInvitation["status"], "amber" | "green" | "neutral"> = {
  pending: "amber",
  accepted: "green",
  revoked: "neutral",
  expired: "neutral",
}
const sr = (chunks: ReactNode) => <span className="sr-only">{chunks}</span>

export function InviteFamily({ patient, enabled, onDenied, startOpen = false }: { patient: CarePatientSummary; enabled: boolean; onDenied: () => void; startOpen?: boolean }) {
  const io = useCareIO(`/api/care/circles/${patient.circleId}/invitations`, enabled, onDenied)
  const toast = useToast()
  const t = useTranslations("careNetwork")
  const tc = useTranslations("common")
  const f = useFormat()
  const day = (s: string) => f.dateTime(s, { day: "numeric", month: "long" })
  const first = firstName(patient.name)
  const [items, setItems] = useState<MemberInvitation[] | null>(null)
  const [error, setError] = useState("")
  const [step, setStep] = useState<"idle" | "form" | "review" | "done">(startOpen ? "form" : "idle")
  const [form, setForm] = useState({ name: "", email: "", relationship: "" })
  const [formError, setFormError] = useState("")
  const [command, setCommand] = useState<Extract<MemberCommand, { kind: "member_invite" }> | null>(null)
  const [uncertain, setUncertain] = useState(false)
  const [link, setLink] = useState<string | null>(null)
  const [mailSent, setMailSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [revoking, setRevoking] = useState<MemberInvitation | null>(null)
  const nameRef = useRef<HTMLInputElement>(null)
  const reload = useCallback(async () => {
    try {
      setItems(memberInvitationsReadSchema.parse(await io("")).items)
      setError("")
    } catch (e) {
      if (!(e instanceof CareRequestError && e.status === 0)) setError(t("invite.loadError"))
    }
  }, [io, t])
  useEffect(() => {
    if (enabled) void Promise.resolve().then(reload)
  }, [enabled, reload])
  useEffect(() => {
    if (step === "form") nameRef.current?.focus()
  }, [step])

  function review() {
    const parsed = memberCommandSchema.safeParse({ kind: "member_invite", operationId: crypto.randomUUID(), ...form })
    if (!parsed.success || parsed.data.kind !== "member_invite") {
      // Se avisa el primer campo con problema en el orden en que se ven en pantalla.
      const bad = new Set(parsed.success ? [] : parsed.error.issues.map((i) => String(i.path[0])))
      return setFormError(bad.has("name") || !bad.size ? t("invite.nameError") : bad.has("email") ? t("invite.emailError") : t("invite.relationshipError", { name: first }))
    }
    setFormError("")
    setCommand(parsed.data)
    setStep("review")
  }
  async function create() {
    if (!command) return
    setBusy(true)
    setFormError("")
    try {
      const r = (await io("", command)) as { link: string | null; replayed?: boolean; mailSent?: boolean }
      setUncertain(false)
      setLink(r.link ? new URL(r.link, window.location.origin).href : null)
      setMailSent(Boolean(r.mailSent))
      setStep("done")
      void reload()
    } catch (e) {
      const status = e instanceof CareRequestError ? e.status : 0
      // Sin respuesta segura se conserva el mismo pedido para reintentarlo sin duplicar.
      setUncertain(status === 0 || status >= 500)
      setFormError(e instanceof Error ? e.message : t("invite.createError"))
    } finally {
      setBusy(false)
    }
  }
  async function revoke(i: MemberInvitation) {
    setBusy(true)
    try {
      await io("", { kind: "member_revoke_invitation", operationId: crypto.randomUUID(), invitationId: i.id })
      toast(t("invite.revoked"))
      setRevoking(null)
      await reload()
    } catch (e) {
      toast(e instanceof Error ? e.message : t("invite.revokeError"), "error")
    } finally {
      setBusy(false)
    }
  }
  function reset() {
    setStep("idle")
    setForm({ name: "", email: "", relationship: "" })
    setCommand(null)
    setLink(null)
    setFormError("")
    setUncertain(false)
  }
  // El mensaje para la persona invitada sale en el idioma de quien lo envía.
  const message = link && command ? t("invite.message", { name: firstName(command.name), person: first, email: command.email, link }) : ""
  const input = (key: keyof typeof form, label: string, opts: { type?: string; hint?: string; ref?: Ref<HTMLInputElement>; auto?: string }) => (
    <div>
      <label className="cuidado-label" htmlFor={`if-${key}`}>
        {label}
      </label>
      {opts.hint && (
        <p id={`if-${key}-ayuda`} className="cuidado-hint mb-1.5">
          {opts.hint}
        </p>
      )}
      <input ref={opts.ref} id={`if-${key}`} className="cuidado-field" type={opts.type ?? "text"} autoComplete={opts.auto ?? "off"} maxLength={key === "email" ? 320 : 120} aria-describedby={opts.hint ? `if-${key}-ayuda` : undefined} value={form[key]} onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))} />
    </div>
  )
  const canRevoke = (i: MemberInvitation) => i.status === "pending" && (i.self || patient.role === "patient")
  return (
    <Card label="invitar" /* i18n-ignore: id del título */ className="space-y-4">
      <CardTitle id="invitar" icon={UserPlus}>
        {t("invite.title")}
      </CardTitle>
      <p className="text-care-muted">{t("invite.intro", { name: first })}</p>
      {step === "idle" && (
        <button type="button" className="cuidado-btn w-full sm:w-auto" onClick={() => setStep("form")}>
          <UserPlus className="h-5 w-5" aria-hidden="true" />
          {t("invite.invite")}
        </button>
      )}
      {step === "form" && (
        <form
          className="space-y-4 rounded-2xl border border-care-line p-4"
          aria-label={t("invite.invite")}
          noValidate
          onSubmit={(e) => {
            e.preventDefault()
            review()
          }}
        >
          {input("name", t("invite.name"), { ref: nameRef, auto: "name" })}
          {input("email", t("invite.email"), { type: "email", auto: "email", hint: t("invite.emailHint") })}
          {input("relationship", t("invite.relationship", { name: first }), { hint: t("invite.relationshipHint") })}
          {formError && (
            <p role="alert" className="rounded-2xl bg-care-danger-soft p-3 text-[0.9375rem]">
              {formError}
            </p>
          )}
          <div className="flex flex-col gap-2 sm:flex-row">
            <button className="cuidado-btn sm:flex-1">{t("invite.review")}</button>
            <button type="button" className="cuidado-btn-outline" onClick={reset}>
              {tc("ui.cancel")}
            </button>
          </div>
        </form>
      )}
      {step === "review" && command && (
        <div role="group" aria-labelledby="if-rev" className="space-y-3 rounded-2xl border border-care-line p-4">
          <h3 id="if-rev" className="font-medium">
            {t("invite.reviewTitle")}
          </h3>
          <dl className="space-y-1 text-[0.9375rem]">
            <div>
              <dt className="inline text-care-muted">
                {t("invite.person")}{" "}
              </dt>
              <dd className="inline font-medium [overflow-wrap:anywhere]">
                {command.name} · {command.relationship}
              </dd>
            </div>
            <div>
              <dt className="inline text-care-muted">
                {t("invite.emailLabel")}{" "}
              </dt>
              <dd className="inline font-medium [overflow-wrap:anywhere]">{command.email}</dd>
            </div>
          </dl>
          <ul className="list-disc space-y-1 pl-5 text-[0.9375rem]">
            <li>{t("invite.canSee", { name: first })}</li>
            <li>{t("invite.noWellbeing")}</li>
            <li>{t("invite.linkValid")}</li>
          </ul>
          {formError && (
            <p role="alert" className="rounded-2xl bg-care-danger-soft p-3 text-[0.9375rem]">
              {formError}
              {uncertain && (
                <>
                  {" "}
                  {t("invite.retryHint")}
                </>
              )}
            </p>
          )}
          <div className="flex flex-col gap-2 sm:flex-row">
            <button type="button" className="cuidado-btn sm:flex-1" disabled={busy} onClick={() => void create()}>
              <Send className="h-5 w-5" aria-hidden="true" />
              {busy ? t("invite.creating") : uncertain ? t("invite.retry") : t("invite.create")}
            </button>
            <button type="button" className="cuidado-btn-outline" disabled={busy || uncertain} onClick={() => setStep("form")}>
              {t("invite.edit")}
            </button>
          </div>
        </div>
      )}
      {step === "done" && (
        <div role="status" className="space-y-3 rounded-2xl bg-care-green-soft p-4">
          {link ? (
            <>
              <p className="font-medium">
                {mailSent ? t("invite.mailed", { name: command ? firstName(command.name) : t("invite.thatPerson") }) : t("invite.created", { name: command ? firstName(command.name) : t("invite.thatPerson") })}
              </p>
              <label className="sr-only" htmlFor="if-link">
                {t("invite.linkLabel")}
              </label>
              <input id="if-link" className="cuidado-field text-[0.9375rem]" readOnly value={link} onFocus={(e) => e.currentTarget.select()} />
              <p className="text-[0.9375rem]">{t("invite.shownOnce")}</p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={`cuidado-btn-outline ${btnSm}`}
                  onClick={() =>
                    navigator.clipboard
                      ?.writeText(link)
                      .then(() => toast(t("invite.copied")))
                      .catch(() => toast(t("invite.copyError"), "error"))
                  }
                >
                  <Copy className="h-5 w-5" aria-hidden="true" />
                  {t("invite.copy")}
                </button>
                <a className={`cuidado-btn-outline ${btnSm}`} href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer noopener">
                  <MessageCircle className="h-5 w-5" aria-hidden="true" />
                  {t("invite.whatsapp")}
                </a>
                <a className={`cuidado-btn-outline ${btnSm}`} href={`mailto:${command?.email ?? ""}?subject=${encodeURIComponent(t("invite.mailSubject", { name: first }))}&body=${encodeURIComponent(message)}`}>
                  <Mail className="h-5 w-5" aria-hidden="true" />
                  {t("invite.mail")}
                </a>
              </div>
            </>
          ) : (
            <p>{t("invite.alreadyCreated")}</p>
          )}
          <button type="button" className={`cuidado-btn-ghost ${btnSm} -ml-3`} onClick={reset}>
            {t("invite.done")}
          </button>
        </div>
      )}
      {error && <ErrorBox onRetry={() => void reload()}>{error}</ErrorBox>}
      {items && items.length > 0 && (
        <div className="space-y-2">
          <h3 className="font-medium">{t("invite.listTitle")}</h3>
          <ul className="divide-y divide-care-line" aria-label={t("invite.listLabel")}>
            {items.map((i) => (
              <li key={i.id} className="space-y-2 py-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium [overflow-wrap:anywhere]">{i.name}</p>
                    <p className="text-[0.9375rem] text-care-muted">
                      {i.maskedEmail} · {t("invite.invitedBy", { self: i.self ? "yes" : "no", name: i.createdByName })} · {i.status === "pending" ? t("invite.expires", { date: day(i.expiresAt) }) : t("invite.createdOn", { date: day(i.createdAt) })}
                    </p>
                  </div>
                  <Tag tone={STATUS[i.status]}>{t(`invite.status.${i.status}`)}</Tag>
                </div>
                {canRevoke(i) &&
                  (revoking?.id === i.id ? (
                    <div role="group" aria-label={t("invite.revokeGroup", { name: i.name })} className="flex flex-wrap items-center gap-2">
                      <span className="text-[0.9375rem]">{t("invite.revokeQuestion")}</span>
                      <button type="button" className={`cuidado-btn-outline ${btnSm} !text-care-danger-ink`} disabled={busy} onClick={() => void revoke(i)}>
                        {t("invite.yesRevoke")}
                      </button>
                      <button type="button" className={`cuidado-btn-ghost ${btnSm}`} disabled={busy} onClick={() => setRevoking(null)}>
                        {t("invite.no")}
                      </button>
                    </div>
                  ) : (
                    <button type="button" className={`cuidado-btn-ghost ${btnSm} -ml-3 !text-care-danger-ink`} onClick={() => setRevoking(i)}>
                      <Trash2 className="h-5 w-5" aria-hidden="true" />
                      {t.rich("invite.revoke", { name: i.name, sr })}
                    </button>
                  ))}
              </li>
            ))}
          </ul>
        </div>
      )}
      {items && items.length === 0 && step === "idle" && <Empty>{t("invite.empty")}</Empty>}
      <Note>{t("invite.note")}</Note>
    </Card>
  )
}
