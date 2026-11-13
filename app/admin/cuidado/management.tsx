"use client"
import { useRef, useState, type ReactNode } from "react"
import { Ban, Check, Clock3, Copy, KeyRound, Mail, Search, Send } from "lucide-react"
import { useTranslations } from "next-intl"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { NativeSelect } from "@/components/ui/native-select"
import { StatusTag } from "@/components/ui/status-tag"
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from "@/components/ui/alert-dialog"
import type { CareAdminPatient, CareAdminDetail, CareCommand, CareRole } from "@/lib/care/contracts"
import { CareRecipientManagement } from "@/components/care/recipient-management"
import { PatientAvatar } from "@/components/patients/patient-avatar"
import { usePatientText } from "@/components/patients/use-patient-text"
import { patientDocument, relativeMoment } from "@/lib/ui-patient"
import { cn } from "@/lib/utils"
import { useFormat } from "@/lib/i18n/use-format"
import type { Translator } from "@/lib/i18n/types"
import { CareAccountInvites, type CareAccountInvitation } from "./account-invites"

type Tone = "warning" | "success" | "danger" | "neutral" | "brand"
// Tono de cada estado; el texto sale de admin.states.care.<estado>. Un estado desconocido se muestra como llegó.
const TONES = {
  pending: "warning",
  accepted: "success",
  revoked: "danger",
  expired: "neutral",
  processing: "brand",
  failed: "danger",
  used: "success",
} satisfies Record<string, Tone>
export type CareAccessRequest = { id: string; mail: string; when: string }
const sr = (chunks: ReactNode) => <span className="sr-only">{chunks}</span>
const tag = (status: string, t: Translator<"admin">) => {
  const known = Object.hasOwn(TONES, status) ? (status as keyof typeof TONES) : null
  const [label, tone]: [string, Tone] = known ? [t(`states.care.${known}`), TONES[known]] : [status, "neutral"]
  return (
    <StatusTag tone={tone} icon={status === "pending" ? <Clock3 aria-hidden="true" /> : undefined}>
      {label}
    </StatusTag>
  )
}
function Card({ id, title, count, sub, children, className }: { id: string; title: string; count?: number; sub?: string; children: ReactNode; className?: string }) {
  return (
    <section aria-labelledby={id} className={cn("min-w-0 space-y-4 rounded-card border border-line bg-surface p-5 shadow-card", className)}>
      <div className="space-y-0.5">
        <div className="flex items-center gap-2">
          <h2 id={id} className="text-section">
            {title}
          </h2>
          {count !== undefined && <span className="tag tone-neutral tabular-nums">{count}</span>}
        </div>
        {sub && <p className="text-body-sm text-ink-muted">{sub}</p>}
      </div>
      {children}
    </section>
  )
}
function Choice({ name, value, checked, onChange, title, hint }: { name: string; value: string; checked: boolean; onChange: () => void; title: string; hint: string }) {
  return (
    <label className={cn("flex min-h-11 cursor-pointer items-start gap-3 rounded-control border p-3", checked ? "border-brand bg-brand-soft" : "border-line-strong bg-surface")}>
      <input type="radio" name={name} value={value} checked={checked} onChange={onChange} required className="mt-0.5 size-5 shrink-0 accent-[var(--brand)]" />
      <span>
        <span className="block text-body-sm font-semibold">{title}</span>
        <span className="block text-body-sm text-ink-muted">{hint}</span>
      </span>
    </label>
  )
}
/** Accesos de cuidado (rework L4): solicitudes, búsqueda de la ficha e invitaciones, con la piel de Administración. */
export function CareManagement({
  hospitals,
  requests,
  accountInvitations,
}: {
  hospitals: { id: string; name: string }[]
  requests: CareAccessRequest[] | null
  accountInvitations: CareAccountInvitation[]
}) {
  const t = useTranslations("admin"),
    format = useFormat(),
    text = usePatientText()
  const when = (value: string) => relativeMoment(value, new Date(), text)
  // Fecha de nacimiento en palabras («1 de enero de 1986»), como día de calendario sin zona.
  const birthDay = (day: string) => format.dateTime(`${day}T12:00:00Z`, { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" })
  const [hospitalId, setHospital] = useState(hospitals.length === 1 ? hospitals[0].id : ""),
    [query, setQuery] = useState("")
  const [results, setResults] = useState<CareAdminPatient[] | null>(null),
    [cursor, setCursor] = useState<string | null>(null)
  const [detail, setDetail] = useState<CareAdminDetail | null>(null),
    [role, setRole] = useState<CareRole>("caregiver"),
    [authorizer, setAuthorizer] = useState("")
  const [prefill, setPrefill] = useState("")
  const [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [link, setLink] = useState("")
  const [uncertain, setUncertain] = useState<CareCommand | null>(null)
  const [confirmation, setConfirmation] = useState<{ title: string; description: string; label: string; command: CareCommand } | null>(null)
  const locked = useRef(false),
    generation = useRef(0)
  async function loadDetail(id: string) {
    const generationId = ++generation.current
    setDetail(null)
    const response = await fetch(`/api/admin/care/patients/${id}`, { cache: "no-store" })
    const data = await response.json()
    if (!response.ok) throw Error(data.error)
    if (generationId === generation.current) setDetail(data)
  }
  async function search(more = false) {
    if (locked.current) return
    locked.current = true
    setBusy(true)
    setMessage("")
    setDetail(null)
    setLink("")
    generation.current++
    try {
      const response = await fetch("/api/admin/care/patients/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hospitalId, query, cursor: more ? cursor : null }),
        cache: "no-store",
      })
      const data = await response.json()
      if (!response.ok) throw Error(data.error)
      setResults((previous) => (more ? [...(previous ?? []), ...data.patients] : data.patients))
      setCursor(data.cursor)
    } catch (e) {
      setResults(null)
      setMessage(e instanceof Error ? e.message : t("care.searchFailed"))
    } finally {
      locked.current = false
      setBusy(false)
    }
  }
  async function send(command: CareCommand) {
    if (locked.current) return
    locked.current = true
    setBusy(true)
    setLink("")
    setMessage("")
    setUncertain(command)
    const patientId = detail?.patient.id
    try {
      const response = await fetch("/api/admin/care/commands", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(command),
        cache: "no-store",
      })
      const data = await response.json()
      if (!response.ok) {
        setUncertain(response.status === 503 ? command : null)
        throw Error(data.error)
      }
      setUncertain(null)
      if (data.link) {
        setLink(new URL(data.link, window.location.origin).href)
        setMessage(data.mailSent ? t("care.linkMailed") : t("care.linkCreated"))
      } else setMessage(data.replayed && ["invite", "create_reset"].includes(command.kind) ? t("care.replayed") : t("care.changeConfirmed"))
      if (patientId) {
        try {
          await loadDetail(patientId)
        } catch {
          setMessage(t("care.detailRefreshFailed"))
        }
      }
    } catch (e) {
      if (!(e instanceof Error) || e instanceof TypeError) setUncertain(command)
      setMessage(e instanceof Error ? e.message : t("care.unconfirmed"))
    } finally {
      locked.current = false
      setBusy(false)
      setConfirmation(null)
    }
  }
  const disabled = busy || Boolean(uncertain)
  const chosen = detail?.patient.id
  return (
    <div className="space-y-4">
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card id="cuidado-solicitudes" title={t("care.requests.title")} count={requests?.length} sub={t("care.requests.sub")}>
          {requests === null ? (
            <p role="alert" className="text-body-sm">
              {t("care.requests.loadError")}
            </p>
          ) : requests.length === 0 ? (
            <p className="text-body-sm text-ink-muted">{t("care.requests.empty")}</p>
          ) : (
            <ul className="divide-y divide-line">
              {requests.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="break-all text-body font-semibold">{r.mail}</p>
                    <p className="text-body-sm text-ink-muted">{t("care.requests.requested", { when: r.when })}</p>
                  </div>
                  <Button variant={prefill === r.mail ? "secondary" : "outline"} aria-pressed={prefill === r.mail} onClick={() => setPrefill(prefill === r.mail ? "" : r.mail)}>
                    {prefill === r.mail ? <Check aria-hidden="true" /> : <Mail aria-hidden="true" />}
                    {t.rich("care.requests.useEmail", { mail: r.mail, sr })}
                  </Button>
                </li>
              ))}
            </ul>
          )}
          {prefill && <p className="text-body-sm text-ink-muted">{t("care.requests.prefillHint")}</p>}
        </Card>
        <CareAccountInvites invitations={accountInvitations} prefill={prefill} />
        <Card id="cuidado-ficha" title={t("care.record.title")} sub={t("care.record.sub")}>
          <form
            className="grid gap-3 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)_auto] sm:items-end"
            onSubmit={(e) => {
              e.preventDefault()
              void search()
            }}
          >
            <div className="space-y-1.5">
              <label htmlFor="care-hospital" className="block text-body-sm font-semibold">
                {t("care.record.hospital")}
              </label>
              <NativeSelect
                id="care-hospital"
                value={hospitalId}
                required
                disabled={disabled}
                onChange={(e) => {
                  setHospital(e.target.value)
                  setResults(null)
                  setDetail(null)
                  setCursor(null)
                  setLink("")
                  generation.current++
                }}
              >
                <option value="">{t("common.chooseHospital")}</option>
                {hospitals.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="care-search" className="block text-body-sm font-semibold">
                {t("care.record.search")}
              </label>
              <Input
                id="care-search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value)
                  setCursor(null)
                }}
                maxLength={100}
                disabled={disabled}
              />
            </div>
            <Button variant="outline" disabled={disabled || !hospitalId}>
              <Search aria-hidden="true" />
              {t("care.record.searchButton")}
            </Button>
          </form>
          {results && (
            <div className="space-y-2" role="group" aria-label={t("care.record.results")}>
              {!results.length && <p className="text-body-sm text-ink-muted">{t("care.record.noResults")}</p>}
              <ul className="space-y-1">
                {results.map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      aria-pressed={chosen === p.id}
                      data-patient-id={p.id}
                      disabled={disabled}
                      onClick={() => {
                        setLink("")
                        setMessage("")
                        void loadDetail(p.id).catch(() => setMessage(t("care.record.loadFailed")))
                      }}
                      className={cn(
                        "flex min-h-14 w-full items-center gap-3 rounded-control px-3 py-2 text-left",
                        chosen === p.id ? "bg-brand-soft ring-2 ring-inset ring-brand" : "hover:bg-surface-muted",
                      )}
                    >
                      <PatientAvatar name={p.full_name} />
                      <span className="min-w-0 flex-1">
                        <span className="block break-words font-semibold">{p.full_name}</span>
                        <span className="block text-body-sm text-ink-muted tabular-nums">
                          {patientDocument(p, text)}
                          {p.birth_date ? ` · ${t("care.record.born", { date: birthDay(p.birth_date) })}` : ""}
                        </span>
                      </span>
                      {chosen === p.id && <Check className="size-5 text-brand-ink" aria-hidden="true" />}
                    </button>
                  </li>
                ))}
              </ul>
              {cursor && (
                <Button disabled={disabled} variant="outline" onClick={() => void search(true)}>
                  {t("care.record.more")}
                </Button>
              )}
            </div>
          )}
        </Card>
      </div>
      {message && (
        <p role="status" className="break-words rounded-control border border-line bg-surface-muted p-3 text-body-sm">
          {message}
        </p>
      )}
      {uncertain && (
        <Button onClick={() => void send(uncertain)} disabled={busy}>
          {t("care.checkResult")}
        </Button>
      )}
      {link && (
        <section aria-labelledby="cuidado-enlace" className="space-y-3 rounded-card border border-ok-border bg-ok-soft p-4">
          <h2 id="cuidado-enlace" className="text-block">
            {t("care.link.title")}
          </h2>
          <div className="flex flex-wrap gap-2">
            <Input aria-label={t("care.link.title")} value={link} readOnly onFocus={(e) => e.currentTarget.select()} className="min-w-0 flex-1 font-mono text-body-sm" />
            <Button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(link)
                  setMessage(t("common.linkCopied"))
                } catch {
                  setMessage(t("common.copyManually"))
                }
              }}
            >
              <Copy aria-hidden="true" />
              {t("care.link.copy")}
            </Button>
          </div>
          <p className="text-body-sm">{t("care.link.onlyOnce")}</p>
        </section>
      )}
      {detail && (
        <section className="space-y-4 border-t border-line pt-5" aria-label={t("care.detail.label")}>
          <div className="flex flex-wrap items-center gap-3">
            <PatientAvatar name={detail.patient.full_name} size="lg" />
            <div className="min-w-0 flex-1">
              <h2 className="break-words text-section">{detail.patient.full_name}</h2>
              <p className="text-body-sm text-ink-muted tabular-nums">
                {patientDocument(detail.patient, text)} ·{" "}
                {detail.patient.birth_date ? t("care.record.born", { date: birthDay(detail.patient.birth_date) }) : t("care.record.birthUnknown")} ·{" "}
                {hospitals.find((h) => h.id === detail.patient.hospital_id)?.name}
              </p>
            </div>
            <Button
              variant="ghost"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(detail.patient.id)
                  setMessage(t("care.detail.idCopied"))
                } catch {
                  setMessage(t("care.detail.idValue", { id: detail.patient.id }))
                }
              }}
            >
              <Copy aria-hidden="true" />
              {t("care.detail.copyId")}
            </Button>
          </div>
          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
            <form
              key={`${detail.patient.id}:${prefill}`}
              className="space-y-4 rounded-card border border-line bg-surface p-5 shadow-card"
              onSubmit={(e) => {
                e.preventDefault()
                const f = new FormData(e.currentTarget)
                const common = {
                  operationId: crypto.randomUUID(),
                  patientId: detail.patient.id,
                  hospitalId: detail.patient.hospital_id,
                  email: String(f.get("email")),
                  name: String(f.get("name")),
                }
                const input =
                  role === "patient"
                    ? { ...common, role, identityVerified: true as const }
                    : {
                        ...common,
                        role,
                        relationship: String(f.get("relationship")),
                        authorizedBy: f.get("authorizedBy") as "patient" | "representative",
                        authorizationReference: String(f.get("reference")),
                      }
                void send({ kind: "invite", input })
              }}
            >
              <h3 className="text-block">{t("care.invite.title")}</h3>
              <fieldset disabled={disabled} className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label htmlFor="invite-email" className="block text-body-sm font-semibold">
                      {t("care.invite.email")}
                    </label>
                    <Input id="invite-email" name="email" type="email" maxLength={320} required defaultValue={prefill} />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="invite-name" className="block text-body-sm font-semibold">
                      {t("care.invite.name")}
                    </label>
                    <Input id="invite-name" name="name" minLength={2} maxLength={120} required />
                  </div>
                </div>
                <fieldset className="space-y-2">
                  <legend className="mb-1 text-body-sm font-semibold">{t("care.invite.kind")}</legend>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Choice
                      name="role"
                      value="caregiver"
                      checked={role === "caregiver"}
                      onChange={() => setRole("caregiver")}
                      title={t("care.invite.caregiver")}
                      hint={t("care.invite.caregiverHint")}
                    />
                    <Choice name="role" value="patient" checked={role === "patient"} onChange={() => setRole("patient")} title={t("care.invite.patient")} hint={t("care.invite.patientHint")} />
                  </div>
                </fieldset>
                {role === "patient" ? (
                  <label className="flex min-h-11 items-start gap-3 py-1">
                    <input className="mt-0.5 size-5 shrink-0 accent-[var(--brand)]" type="checkbox" required name="verified" />
                    <span className="text-body-sm">{t("care.invite.verified")}</span>
                  </label>
                ) : (
                  <>
                    <div className="space-y-1.5">
                      <label htmlFor="invite-relationship" className="block text-body-sm font-semibold">
                        {t("care.invite.relationship")}
                      </label>
                      <Input id="invite-relationship" name="relationship" minLength={2} maxLength={120} required placeholder={t("care.invite.relationshipPlaceholder")} />
                    </div>
                    <fieldset className="space-y-2">
                      <legend className="mb-1 text-body-sm font-semibold">{t("care.invite.authorizedBy")}</legend>
                      <div className="grid gap-2 sm:grid-cols-2">
                        <Choice
                          name="authorizedBy"
                          value="patient"
                          checked={authorizer === "patient"}
                          onChange={() => setAuthorizer("patient")}
                          title={t("care.invite.patient")}
                          hint={t("care.invite.byPatientHint")}
                        />
                        <Choice
                          name="authorizedBy"
                          value="representative"
                          checked={authorizer === "representative"}
                          onChange={() => setAuthorizer("representative")}
                          title={t("care.invite.representative")}
                          hint={t("care.invite.byRepresentativeHint")}
                        />
                      </div>
                    </fieldset>
                    <div className="space-y-1.5">
                      <label htmlFor="invite-reference" className="block text-body-sm font-semibold">
                        {t("care.invite.reference")}
                      </label>
                      <textarea className="field-input" id="invite-reference" name="reference" rows={2} minLength={10} maxLength={500} required aria-describedby="invite-reference-ayuda" />
                      <p id="invite-reference-ayuda" className="text-body-sm text-ink-muted">
                        {t("care.invite.referenceHint")}
                      </p>
                    </div>
                  </>
                )}
                <Button type="submit">
                  <Send aria-hidden="true" />
                  {t("common.createInvitation")}
                </Button>
                <p className="text-body-sm text-ink-muted">{t("care.invite.validity")}</p>
              </fieldset>
            </form>
            <div className="space-y-4">
              <Card id="cuidado-vinculos" title={t("care.memberships.title")} count={detail.memberships.length}>
                {!detail.memberships.length ? (
                  <p className="text-body-sm text-ink-muted">{t("care.memberships.empty")}</p>
                ) : (
                  <ul className="divide-y divide-line">
                    {detail.memberships.map((m) => (
                      <li key={m.id} className="space-y-2 py-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0">
                            <h3 className="break-words text-body font-semibold">{m.name}</h3>
                            <p className="break-all text-body-sm text-ink-muted">
                              {m.role === "patient" ? t("care.invite.patient") : t("care.invite.caregiver")} · {m.invitationEmail} ·{" "}
                              {t("care.memberships.added", { when: when(m.created_at) })}
                              {m.revoked_at
                                ? ` · ${m.revoked_by === m.user_id ? t("care.memberships.left", { when: when(m.revoked_at) }) : t("care.memberships.revokedAt", { when: when(m.revoked_at) })}`
                                : ""}
                            </p>
                          </div>
                          {m.revoked_at ? (
                            <StatusTag tone="neutral" dashed icon={<Ban aria-hidden="true" />}>
                              {t("care.memberships.revoked")}
                            </StatusTag>
                          ) : (
                            <StatusTag tone="success" icon={<Check aria-hidden="true" />}>
                              {t("care.memberships.active")}
                            </StatusTag>
                          )}
                        </div>
                        {!m.revoked_at && (
                          <div className="flex flex-wrap gap-2">
                            <Button
                              variant="outline"
                              disabled={disabled}
                              onClick={() =>
                                setConfirmation({
                                  title: t("care.memberships.resetTitle"),
                                  description: t("care.memberships.resetDescription", { staff: String(m.hasStaffAccess) }),
                                  label: t("care.memberships.resetLabel"),
                                  command: { kind: "create_reset", userId: m.user_id, operationId: crypto.randomUUID() },
                                })
                              }
                            >
                              <KeyRound aria-hidden="true" />
                              {t.rich("care.memberships.resetButton", { name: m.name, sr })}
                            </Button>
                            <Button
                              variant="ghost"
                              tone="danger"
                              disabled={disabled}
                              onClick={() =>
                                setConfirmation({
                                  title: t("care.memberships.revokeTitle"),
                                  description: t("care.memberships.revokeDescription"),
                                  label: t("care.memberships.revokeTitle"),
                                  command: { kind: "revoke_membership", membershipId: m.id, operationId: crypto.randomUUID() },
                                })
                              }
                            >
                              {t.rich("care.memberships.revokeButton", { name: m.name, sr })}
                            </Button>
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
              <Card id="cuidado-invitaciones" title={t("care.invitations.title")} count={detail.invitations.length}>
                {!detail.invitations.length ? (
                  <p className="text-body-sm text-ink-muted">{t("care.invitations.empty")}</p>
                ) : (
                  <ul className="divide-y divide-line">
                    {detail.invitations.map((i) => (
                      <li key={i.id} className="space-y-2 py-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0">
                            <h3 className="break-words text-body font-semibold">{i.name}</h3>
                            <p className="break-all text-body-sm text-ink-muted">
                              {i.email} · {i.role === "patient" ? t("care.invite.patient") : t("care.invite.caregiver")} ·{" "}
                              {t("care.invitations.created", { when: when(i.created_at) })} · {t("common.expires", { when: when(i.expires_at) })}
                              {i.invited_by_membership ? ` · ${t("care.invitations.fromCircle", { name: i.invitedByName ?? t("care.invitations.someMember") })}` : ""}
                            </p>
                          </div>
                          {tag(i.status, t)}
                        </div>
                        <details className="text-body-sm">
                          <summary className="inline-flex min-h-11 cursor-pointer items-center font-semibold text-brand-ink">{t("care.invitations.check")}</summary>
                          <p>
                            {i.identity_verified
                              ? t("care.invitations.identityVerified")
                              : t("care.invitations.authorization", {
                                  relationship: i.relationship ?? "",
                                  by: i.authorized_by === "patient" ? "patient" : "representative",
                                  reference: i.authorization_reference ?? "",
                                })}
                          </p>
                          <p className="break-all text-meta text-ink-muted">{t("care.invitations.recordedBy", { id: i.created_by })}</p>
                        </details>
                        {["pending", "expired"].includes(i.status) && (
                          <Button
                            variant="ghost"
                            tone="danger"
                            className="-ml-3"
                            disabled={disabled}
                            onClick={() =>
                              setConfirmation({
                                title: t("care.invitations.revokeTitle"),
                                description: t("care.invitations.revokeDescription"),
                                label: t("care.invitations.revokeTitle"),
                                command: { kind: "revoke_invitation", invitationId: i.id, operationId: crypto.randomUUID() },
                              })
                            }
                          >
                            {t.rich("care.invitations.revokeButton", { name: i.name, sr })}
                          </Button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
              <CareRecipientManagement key={detail.patient.id} patientId={detail.patient.id} />
              <Card id="cuidado-recuperaciones" title={t("care.resets.title")} count={detail.resets.length}>
                {!detail.resets.length ? (
                  <p className="text-body-sm text-ink-muted">{t("care.resets.empty")}</p>
                ) : (
                  <ul className="divide-y divide-line">
                    {detail.resets.map((r) => (
                      <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                        <div className="min-w-0">
                          <p className="break-words text-body font-semibold">{detail.memberships.find((m) => m.user_id === r.user_id)?.name}</p>
                          <p className="text-body-sm text-ink-muted">{t("care.resets.expires", { when: when(r.expires_at) })}</p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {tag(r.status, t)}
                          {["pending", "processing", "expired"].includes(r.status) && (
                            <Button
                              variant="ghost"
                              tone="danger"
                              disabled={disabled}
                              onClick={() =>
                                setConfirmation({
                                  title: t("care.resets.revokeTitle"),
                                  description: t("care.resets.revokeDescription"),
                                  label: t("care.resets.revokeTitle"),
                                  command: { kind: "revoke_reset", resetId: r.id, operationId: crypto.randomUUID() },
                                })
                              }
                            >
                              {t("care.resets.revokeTitle")}
                            </Button>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </div>
          </div>
        </section>
      )}
      <AlertDialog
        open={Boolean(confirmation)}
        onOpenChange={(open) => {
          if (!open && !busy) setConfirmation(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirmation?.title}</AlertDialogTitle>
            <AlertDialogDescription>{confirmation?.description}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              onClick={(e) => {
                e.preventDefault()
                if (confirmation) void send(confirmation.command)
              }}
            >
              {busy ? t("care.dialog.checking") : (confirmation?.label ?? t("care.dialog.confirm"))}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
