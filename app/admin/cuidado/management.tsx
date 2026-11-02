"use client"
import { useRef, useState, type ReactNode } from "react"
import { Ban, Check, Clock3, Copy, KeyRound, Mail, Search, Send } from "lucide-react"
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
import { dayInWords, patientDocument, relativeMoment } from "@/lib/ui-patient"
import { cn } from "@/lib/utils"
import { CareAccountInvites, type CareAccountInvitation } from "./account-invites"

type Tone = "warning" | "success" | "danger" | "neutral" | "brand"
const states: Record<string, [string, Tone]> = {
  pending: ["Pendiente", "warning"],
  accepted: ["Aceptada", "success"],
  revoked: ["Revocada", "danger"],
  expired: ["Vencida", "neutral"],
  processing: ["En proceso · resultado por comprobar", "brand"],
  failed: ["Fallida", "danger"],
  used: ["Usada", "success"],
}
export type CareAccessRequest = { id: string; mail: string; when: string }
const when = (value: string) => relativeMoment(value)
const tag = (status: string) => {
  const [label, tone] = states[status] ?? [status, "neutral" as Tone]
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
      setMessage(e instanceof Error ? e.message : "No pudimos buscar. Reintentá.")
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
        setMessage(
          data.mailSent
            ? "Enlace creado y enviado por mail. Si no le llega, copialo y compartilo."
            : "Enlace creado. Copialo y entregalo por tu canal habitual.",
        )
      } else
        setMessage(
          data.replayed && ["invite", "create_reset"].includes(command.kind)
            ? "Operación comprobada. El enlace se mostró una sola vez. Si lo perdiste, revocalo y creá otro."
            : "Cambio confirmado.",
        )
      if (patientId) {
        try {
          await loadDetail(patientId)
        } catch {
          setMessage("Cambio confirmado, pero no pudimos actualizar el detalle. Volvé a elegir la ficha para comprobarlo.")
        }
      }
    } catch (e) {
      if (!(e instanceof Error) || e instanceof TypeError) setUncertain(command)
      setMessage(e instanceof Error ? e.message : "No pudimos confirmar la operación.")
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
        <Card id="cuidado-solicitudes" title="Solicitudes de acceso" count={requests?.length} sub="Personas que pidieron un código desde la presentación del portal de cuidado.">
          {requests === null ? (
            <p role="alert" className="text-body-sm">
              No pudimos cargar las solicitudes. Recargá para reintentar.
            </p>
          ) : requests.length === 0 ? (
            <p className="text-body-sm text-ink-muted">Todavía no hay solicitudes.</p>
          ) : (
            <ul className="divide-y divide-line">
              {requests.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="break-all text-body font-semibold">{r.mail}</p>
                    <p className="text-body-sm text-ink-muted">Pidió un código {r.when}</p>
                  </div>
                  <Button variant={prefill === r.mail ? "secondary" : "outline"} aria-pressed={prefill === r.mail} onClick={() => setPrefill(prefill === r.mail ? "" : r.mail)}>
                    {prefill === r.mail ? <Check aria-hidden="true" /> : <Mail aria-hidden="true" />}
                    Usar este correo<span className="sr-only"> ({r.mail})</span>
                  </Button>
                </li>
              ))}
            </ul>
          )}
          {prefill && <p className="text-body-sm text-ink-muted">Se completa en «Invitar al portal de cuidado» y en la invitación de la ficha que elijas.</p>}
        </Card>
        <CareAccountInvites invitations={accountInvitations} prefill={prefill} />
        <Card id="cuidado-ficha" title="Invitar a una ficha" sub="El código es el enlace de la invitación. Habilita el espacio de cuidado, no la historia clínica completa.">
          <form
            className="grid gap-3 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)_auto] sm:items-end"
            onSubmit={(e) => {
              e.preventDefault()
              void search()
            }}
          >
            <div className="space-y-1.5">
              <label htmlFor="care-hospital" className="block text-body-sm font-semibold">
                Hospital activo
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
                <option value="">Elegí un hospital</option>
                {hospitals.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="care-search" className="block text-body-sm font-semibold">
                Nombre o documento de la ficha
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
              Buscar fichas
            </Button>
          </form>
          {results && (
            <div className="space-y-2" role="group" aria-label="Resultados de fichas">
              {!results.length && <p className="text-body-sm text-ink-muted">No encontramos fichas en ese hospital.</p>}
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
                        void loadDetail(p.id).catch(() => setMessage("No pudimos cargar la ficha. Volvé a elegirla."))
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
                          {patientDocument(p)}
                          {p.birth_date ? ` · nació el ${dayInWords(p.birth_date)}` : ""}
                        </span>
                      </span>
                      {chosen === p.id && <Check className="size-5 text-brand-ink" aria-hidden="true" />}
                    </button>
                  </li>
                ))}
              </ul>
              {cursor && (
                <Button disabled={disabled} variant="outline" onClick={() => void search(true)}>
                  Mostrar más fichas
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
          Comprobar resultado del mismo pedido
        </Button>
      )}
      {link && (
        <section aria-labelledby="cuidado-enlace" className="space-y-3 rounded-card border border-ok-border bg-ok-soft p-4">
          <h2 id="cuidado-enlace" className="text-block">
            Enlace creado
          </h2>
          <div className="flex flex-wrap gap-2">
            <Input aria-label="Enlace creado" value={link} readOnly onFocus={(e) => e.currentTarget.select()} className="min-w-0 flex-1 font-mono text-body-sm" />
            <Button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(link)
                  setMessage("Enlace copiado.")
                } catch {
                  setMessage("Seleccioná y copiá el enlace del campo.")
                }
              }}
            >
              <Copy aria-hidden="true" />
              Copiar enlace
            </Button>
          </div>
          <p className="text-body-sm">Este enlace se muestra una sola vez. La aplicación no envía mensajes.</p>
        </section>
      )}
      {detail && (
        <section className="space-y-4 border-t border-line pt-5" aria-label="Accesos de la ficha">
          <div className="flex flex-wrap items-center gap-3">
            <PatientAvatar name={detail.patient.full_name} size="lg" />
            <div className="min-w-0 flex-1">
              <h2 className="break-words text-section">{detail.patient.full_name}</h2>
              <p className="text-body-sm text-ink-muted tabular-nums">
                {patientDocument(detail.patient)} · {detail.patient.birth_date ? `nació el ${dayInWords(detail.patient.birth_date)}` : "nacimiento no informado"} ·{" "}
                {hospitals.find((h) => h.id === detail.patient.hospital_id)?.name}
              </p>
            </div>
            <Button
              variant="ghost"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(detail.patient.id)
                  setMessage("Identificador de la ficha copiado.")
                } catch {
                  setMessage(`Identificador de la ficha: ${detail.patient.id}`)
                }
              }}
            >
              <Copy aria-hidden="true" />
              Copiar ID de la ficha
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
              <h3 className="text-block">Nueva invitación</h3>
              <fieldset disabled={disabled} className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label htmlFor="invite-email" className="block text-body-sm font-semibold">
                      Correo de quien recibe
                    </label>
                    <Input id="invite-email" name="email" type="email" maxLength={320} required defaultValue={prefill} />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="invite-name" className="block text-body-sm font-semibold">
                      Nombre de quien recibe
                    </label>
                    <Input id="invite-name" name="name" minLength={2} maxLength={120} required />
                  </div>
                </div>
                <fieldset className="space-y-2">
                  <legend className="mb-1 text-body-sm font-semibold">Tipo de vínculo</legend>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Choice name="role" value="caregiver" checked={role === "caregiver"} onChange={() => setRole("caregiver")} title="Cuidador/a" hint="Familiar o persona que acompaña." />
                    <Choice name="role" value="patient" checked={role === "patient"} onChange={() => setRole("patient")} title="Paciente" hint="La persona titular de la ficha." />
                  </div>
                </fieldset>
                {role === "patient" ? (
                  <label className="flex min-h-11 items-start gap-3 py-1">
                    <input className="mt-0.5 size-5 shrink-0 accent-[var(--brand)]" type="checkbox" required name="verified" />
                    <span className="text-body-sm">Verifiqué que la cuenta destinataria corresponde a este paciente.</span>
                  </label>
                ) : (
                  <>
                    <div className="space-y-1.5">
                      <label htmlFor="invite-relationship" className="block text-body-sm font-semibold">
                        Relación de cuidado
                      </label>
                      <Input id="invite-relationship" name="relationship" minLength={2} maxLength={120} required placeholder="Por ejemplo: hija" />
                    </div>
                    <fieldset className="space-y-2">
                      <legend className="mb-1 text-body-sm font-semibold">Quién autorizó</legend>
                      <div className="grid gap-2 sm:grid-cols-2">
                        <Choice name="authorizedBy" value="patient" checked={authorizer === "patient"} onChange={() => setAuthorizer("patient")} title="Paciente" hint="Lo autorizó la persona titular." />
                        <Choice
                          name="authorizedBy"
                          value="representative"
                          checked={authorizer === "representative"}
                          onChange={() => setAuthorizer("representative")}
                          title="Representante"
                          hint="Lo autorizó su representante legal."
                        />
                      </div>
                    </fieldset>
                    <div className="space-y-1.5">
                      <label htmlFor="invite-reference" className="block text-body-sm font-semibold">
                        Referencia administrativa de la autorización
                      </label>
                      <textarea className="field-input" id="invite-reference" name="reference" rows={2} minLength={10} maxLength={500} required aria-describedby="invite-reference-ayuda" />
                      <p id="invite-reference-ayuda" className="text-body-sm text-ink-muted">
                        De 10 a 500 caracteres. Sin datos clínicos ni documentos adjuntos.
                      </p>
                    </div>
                  </>
                )}
                <Button type="submit">
                  <Send aria-hidden="true" />
                  Crear invitación
                </Button>
                <p className="text-body-sm text-ink-muted">Válida por 14 días. Los integrantes también pueden invitar familiares como cuidadores desde el portal; administración puede revocar cualquier acceso.</p>
              </fieldset>
            </form>
            <div className="space-y-4">
              <Card id="cuidado-vinculos" title="Vínculos" count={detail.memberships.length}>
                {!detail.memberships.length ? (
                  <p className="text-body-sm text-ink-muted">Sin vínculos.</p>
                ) : (
                  <ul className="divide-y divide-line">
                    {detail.memberships.map((m) => (
                      <li key={m.id} className="space-y-2 py-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0">
                            <h3 className="break-words text-body font-semibold">{m.name}</h3>
                            <p className="break-all text-body-sm text-ink-muted">
                              {m.role === "patient" ? "Paciente" : "Cuidador/a"} · {m.invitationEmail} · alta {when(m.created_at)}
                              {m.revoked_at ? (m.revoked_by === m.user_id ? ` · dejó de acompañar ${when(m.revoked_at)}` : ` · revocado ${when(m.revoked_at)}`) : ""}
                            </p>
                          </div>
                          {m.revoked_at ? (
                            <StatusTag tone="neutral" dashed icon={<Ban aria-hidden="true" />}>
                              Revocado
                            </StatusTag>
                          ) : (
                            <StatusTag tone="success" icon={<Check aria-hidden="true" />}>
                              Activo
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
                                  title: "Crear recuperación de contraseña",
                                  description: `${m.hasStaffAccess ? "Esta cuenta también tiene perfil de personal. " : ""}El enlace permite cambiar la contraseña global de la cuenta, incluidos otros ámbitos. Dura 3 días y no cambia permisos.`,
                                  label: "Crear recuperación",
                                  command: { kind: "create_reset", userId: m.user_id, operationId: crypto.randomUUID() },
                                })
                              }
                            >
                              <KeyRound aria-hidden="true" />
                              Crear recuperación<span className="sr-only"> para {m.name}</span>
                            </Button>
                            <Button
                              variant="ghost"
                              tone="danger"
                              disabled={disabled}
                              onClick={() =>
                                setConfirmation({
                                  title: "Revocar vínculo",
                                  description: "Retira el acceso a esta ficha. La cuenta, sus otros vínculos y su acceso de trabajo se conservan.",
                                  label: "Revocar vínculo",
                                  command: { kind: "revoke_membership", membershipId: m.id, operationId: crypto.randomUUID() },
                                })
                              }
                            >
                              Revocar vínculo<span className="sr-only"> de {m.name}</span>
                            </Button>
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
              <Card id="cuidado-invitaciones" title="Invitaciones" count={detail.invitations.length}>
                {!detail.invitations.length ? (
                  <p className="text-body-sm text-ink-muted">Sin invitaciones.</p>
                ) : (
                  <ul className="divide-y divide-line">
                    {detail.invitations.map((i) => (
                      <li key={i.id} className="space-y-2 py-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0">
                            <h3 className="break-words text-body font-semibold">{i.name}</h3>
                            <p className="break-all text-body-sm text-ink-muted">
                              {i.email} · {i.role === "patient" ? "Paciente" : "Cuidador/a"} · creada {when(i.created_at)} · vence {when(i.expires_at)}
                              {i.invited_by_membership ? ` · desde el círculo, por ${i.invitedByName ?? "un integrante"}` : ""}
                            </p>
                          </div>
                          {tag(i.status)}
                        </div>
                        <details className="text-body-sm">
                          <summary className="inline-flex min-h-11 cursor-pointer items-center font-semibold text-brand-ink">Comprobación administrativa</summary>
                          <p>
                            {i.identity_verified
                              ? "Identidad del paciente verificada"
                              : `${i.relationship} · Autorizó: ${i.authorized_by === "patient" ? "paciente" : "representante"} · ${i.authorization_reference}`}
                          </p>
                          <p className="break-all text-meta text-ink-muted">Registró: {i.created_by}</p>
                        </details>
                        {["pending", "expired"].includes(i.status) && (
                          <Button
                            variant="ghost"
                            tone="danger"
                            className="-ml-3"
                            disabled={disabled}
                            onClick={() =>
                              setConfirmation({
                                title: "Revocar invitación",
                                description: "Este enlace dejará de permitir la aceptación. Si ya fue aceptado, deberás revocar el vínculo.",
                                label: "Revocar invitación",
                                command: { kind: "revoke_invitation", invitationId: i.id, operationId: crypto.randomUUID() },
                              })
                            }
                          >
                            Revocar invitación<span className="sr-only"> de {i.name}</span>
                          </Button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
              <CareRecipientManagement key={detail.patient.id} patientId={detail.patient.id} />
              <Card id="cuidado-recuperaciones" title="Recuperaciones de las cuentas vinculadas" count={detail.resets.length}>
                {!detail.resets.length ? (
                  <p className="text-body-sm text-ink-muted">Sin recuperaciones.</p>
                ) : (
                  <ul className="divide-y divide-line">
                    {detail.resets.map((r) => (
                      <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                        <div className="min-w-0">
                          <p className="break-words text-body font-semibold">{detail.memberships.find((m) => m.user_id === r.user_id)?.name}</p>
                          <p className="text-body-sm text-ink-muted">Vence {when(r.expires_at)}</p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {tag(r.status)}
                          {["pending", "processing", "expired"].includes(r.status) && (
                            <Button
                              variant="ghost"
                              tone="danger"
                              disabled={disabled}
                              onClick={() =>
                                setConfirmation({
                                  title: "Revocar recuperación",
                                  description:
                                    "Impide volver a usar el enlace. Si el cambio de contraseña ya salió hacia el servicio de cuentas, revocar no puede cancelar esa solicitud.",
                                  label: "Revocar recuperación",
                                  command: { kind: "revoke_reset", resetId: r.id, operationId: crypto.randomUUID() },
                                })
                              }
                            >
                              Revocar recuperación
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
            <AlertDialogCancel disabled={busy}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              onClick={(e) => {
                e.preventDefault()
                if (confirmation) void send(confirmation.command)
              }}
            >
              {busy ? "Comprobando…" : (confirmation?.label ?? "Confirmar")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
