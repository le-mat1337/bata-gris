"use client"
import { useActionState, useState, type FormEvent, type ReactNode } from "react"
import { Ban, Check, ChevronDown, Clock3, KeyRound, RefreshCw, Search, Send, UserPlus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { NativeSelect } from "@/components/ui/native-select"
import { StatusTag } from "@/components/ui/status-tag"
import { EmptyState } from "@/components/ui/empty-state"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import { confirmAction } from "@/components/ui/confirm-dialog"
import { PatientAvatar } from "@/components/patients/patient-avatar"
import { cn } from "@/lib/utils"
import {
  createInvitationAction,
  createPasswordResetAction,
  deactivateDoctorAction,
  reactivateDoctorAction,
  renewInvitationAction,
  revokeInvitationAction,
  revokePasswordResetAction,
  updateDoctorProfileAction,
} from "@/app/admin/actions"
import { editDoctorFormInitialState, inviteFormInitialState, resetFormInitialState } from "@/app/admin/form-state"
import { ShareLink } from "@/components/admin/share-link"

export type PersonInvitation = { id: string; name: string; email: string; license: string; status: "pending" | "accepted" | "revoked" | "expired"; expires: string }
export type PersonReset = { id: string; name: string; email: string; status: "pending" | "used" | "revoked" | "expired"; revocable: boolean; self: boolean; created: string; expires: string }
export type PersonDoctor = { id: string; name: string; email: string; license: string; created: string; active: boolean }

const INVITATION: Record<PersonInvitation["status"], [string, "warning" | "success" | "danger" | "neutral"]> = {
  pending: ["Pendiente", "warning"],
  accepted: ["Aceptada", "success"],
  revoked: ["Revocada", "danger"],
  expired: ["Vencida", "neutral"],
}
const RESET: Record<PersonReset["status"], [string, "warning" | "success" | "danger" | "neutral"]> = {
  pending: ["Pendiente", "warning"],
  used: ["Usado", "success"],
  revoked: ["Revocado", "danger"],
  expired: ["Vencido", "neutral"],
}
const PAGE = 20

function Card({ id, title, count, sub, actions, children }: { id: string; title: string; count?: number; sub?: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="min-w-0 space-y-4 rounded-card border border-line bg-surface p-5 shadow-card">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <h2 id={id} className="text-section">
              {title}
            </h2>
            {count !== undefined && <span className="tag tone-neutral tabular-nums">{count}</span>}
          </div>
          {sub && <p className="text-body-sm text-ink-muted">{sub}</p>}
        </div>
        {actions}
      </div>
      {children}
    </section>
  )
}
/** Botón de formulario de acción que pide confirmación antes de enviar. */
function confirmFirst(options: Parameters<typeof confirmAction>[0]) {
  return async (event: FormEvent<HTMLFormElement>) => {
    const form = event.currentTarget
    if (form.dataset.confirmed === "1") {
      form.dataset.confirmed = ""
      return
    }
    event.preventDefault()
    if (await confirmAction(options)) {
      form.dataset.confirmed = "1"
      form.requestSubmit()
    }
  }
}
function InviteForm({ hospitals, defaultHospitalId, onDone }: { hospitals: { id: string; name: string }[]; defaultHospitalId: string; onDone: () => void }) {
  const [role, setRole] = useState("doctor")
  const [hospital, setHospital] = useState(
    hospitals.some((h) => h.id === defaultHospitalId) ? defaultHospitalId : hospitals.length === 1 ? hospitals[0].id : hospitals.length ? "" : "new",
  )
  const [state, formAction, pending] = useActionState(createInvitationAction, inviteFormInitialState)
  if (state.status === "success" && state.inviteLink)
    return (
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5">
        <p role="status" className="flex items-start gap-2 rounded-card border border-ok-border bg-ok-soft p-4 text-body-sm">
          <Check className="mt-0.5 size-4 shrink-0 text-ok-ink" aria-hidden="true" />
          {state.message}
        </p>
        <ShareLink id="enlace-invitacion" kind="invite" link={state.inviteLink} name={state.name ?? ""} email={state.email ?? ""} expiresAt={state.expiresAt} />
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={onDone}>
            <UserPlus aria-hidden="true" />
            Invitar a otra persona
          </Button>
        </div>
      </div>
    )
  return (
    <form action={formAction} className="flex min-h-0 flex-1 flex-col">
      <fieldset disabled={pending} className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5">
        {state.status === "error" && state.message && (
          <p role="alert" className="rounded-card border border-danger-border bg-danger-soft p-3 text-body-sm text-danger-ink">
            {state.message}
          </p>
        )}
        <div className="space-y-1.5">
          <label htmlFor="invite-hospital" className="block text-body-sm font-semibold">
            Hospital o consultorio
          </label>
          <NativeSelect id="invite-hospital" name="hospitalId" required value={hospital} onChange={(e) => setHospital(e.target.value)}>
            <option value="">Elegí un hospital</option>
            {hospitals.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name}
              </option>
            ))}
            <option value="new">Nuevo centro…</option>
          </NativeSelect>
          <p className="text-body-sm text-ink-muted">Quienes comparten centro ven los mismos pacientes.</p>
        </div>
        {hospital === "new" && (
          <div className="space-y-1.5">
            <label htmlFor="invite-hospital-name" className="block text-body-sm font-semibold">
              Nombre del centro nuevo
            </label>
            <Input id="invite-hospital-name" name="hospitalName" minLength={2} maxLength={160} required placeholder="Consultorio Dra. Pérez" />
          </div>
        )}
        <fieldset className="space-y-2">
          <legend className="mb-1 text-body-sm font-semibold">Rol</legend>
          {(
            [
              ["doctor", "Médico", "Usa la app clínica: consultas, pacientes y agenda."],
              ["secretary", "Secretaría", "Solo agenda y datos administrativos de pacientes."],
            ] as const
          ).map(([value, title, hint]) => (
            <label key={value} className={cn("flex min-h-11 cursor-pointer items-start gap-3 rounded-control border p-3", role === value ? "border-brand bg-brand-soft" : "border-line-strong bg-surface")}>
              <input type="radio" name="role" value={value} checked={role === value} onChange={() => setRole(value)} className="mt-0.5 size-5 shrink-0 accent-[var(--brand)]" />
              <span>
                <span className="block text-body-sm font-semibold">{title}</span>
                <span className="block text-body-sm text-ink-muted">{hint}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <div className="space-y-1.5">
          <label htmlFor="name" className="block text-body-sm font-semibold">
            Nombre y apellido
          </label>
          <Input id="name" name="name" minLength={2} maxLength={120} required />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="email" className="block text-body-sm font-semibold">
            Email
          </label>
          <Input id="email" name="email" type="email" autoComplete="off" required />
        </div>
        {role === "doctor" && (
          <div className="space-y-1.5">
            <label htmlFor="licenseNumber" className="block text-body-sm font-semibold">
              Matrícula <span className="font-normal text-ink-muted">(opcional)</span>
            </label>
            <Input id="licenseNumber" name="licenseNumber" minLength={2} maxLength={40} aria-describedby="licenseNumber-ayuda" />
            <p id="licenseNumber-ayuda" className="text-body-sm text-ink-muted">
              Si no la sabés, la completa el médico al entrar.
            </p>
          </div>
        )}
        <details className="text-body-sm">
          <summary className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 font-semibold text-brand-ink">
            <ChevronDown className="size-4" aria-hidden="true" />
            Opciones
          </summary>
          <div className="space-y-1.5 pt-2">
            <label htmlFor="expiresInDays" className="block text-body-sm font-semibold">
              Vence en
            </label>
            <div className="flex items-center gap-2">
              <Input id="expiresInDays" name="expiresInDays" type="number" min={1} max={90} placeholder="14" className="w-24 tabular-nums" aria-describedby="expiresInDays-ayuda" />
              <span className="text-body-sm text-ink-muted">días</span>
            </div>
            <p id="expiresInDays-ayuda" className="text-body-sm text-ink-muted">
              Sin completar, vence a los 14 días.
            </p>
          </div>
        </details>
      </fieldset>
      <div className="flex shrink-0 flex-wrap gap-2 border-t border-line px-5 py-4">
        <Button type="submit" disabled={pending}>
          <Send aria-hidden="true" />
          {pending ? "Creando…" : "Crear invitación"}
        </Button>
      </div>
    </form>
  )
}
/** «Reenviar»: confirma antes, porque el enlace anterior deja de servir; después, el nuevo para compartir. */
function RenewPanel({ invitation, onDone }: { invitation: PersonInvitation; onDone: () => void }) {
  const [state, formAction, pending] = useActionState(renewInvitationAction, inviteFormInitialState)
  return (
    <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5">
      {state.status === "success" && state.inviteLink ? (
        <>
          <p role="status" className="flex items-start gap-2 rounded-card border border-ok-border bg-ok-soft p-4 text-body-sm">
            <Check className="mt-0.5 size-4 shrink-0 text-ok-ink" aria-hidden="true" />
            {state.message}
          </p>
          <ShareLink id="enlace-reenvio" kind="invite" link={state.inviteLink} name={state.name ?? invitation.name} email={state.email ?? invitation.email} expiresAt={state.expiresAt} />
          <Button variant="outline" onClick={onDone}>
            Listo
          </Button>
        </>
      ) : (
        <form action={formAction} className="space-y-4">
          {state.status === "error" && state.message && (
            <p role="alert" className="rounded-card border border-danger-border bg-danger-soft p-3 text-body-sm text-danger-ink">
              {state.message}
            </p>
          )}
          <p className="text-body-sm">
            Se crea un enlace nuevo con los mismos datos y vence en 14 días.
            {invitation.status === "pending" && " El enlace anterior deja de servir."}
          </p>
          <input type="hidden" name="invitationId" value={invitation.id} />
          <Button type="submit" disabled={pending}>
            <RefreshCw aria-hidden="true" />
            {pending ? "Creando…" : "Crear enlace nuevo"}
          </Button>
        </form>
      )}
    </div>
  )
}
function DoctorPanel({ doctor }: { doctor: PersonDoctor }) {
  const [resetState, resetAction, resetPending] = useActionState(createPasswordResetAction, resetFormInitialState)
  const [editState, editAction, editPending] = useActionState(updateDoctorProfileAction, editDoctorFormInitialState)
  return (
    <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 py-5">
      <div className="flex flex-wrap items-center gap-2">
        {doctor.active ? (
          <StatusTag tone="success" icon={<Check aria-hidden="true" />}>
            Cuenta activa
          </StatusTag>
        ) : (
          <StatusTag tone="neutral" dashed icon={<Ban aria-hidden="true" />}>
            Cuenta desactivada
          </StatusTag>
        )}
        <span className="text-body-sm text-ink-muted">Alta el {doctor.created}</span>
      </div>
      <form action={editAction} className="space-y-3">
        <h3 className="text-block">Perfil profesional</h3>
        {editState.status !== "idle" && editState.message && (
          <p
            role={editState.status === "error" ? "alert" : "status"}
            className={cn("rounded-control border p-3 text-body-sm", editState.status === "success" ? "border-ok-border bg-ok-soft" : "border-danger-border bg-danger-soft text-danger-ink")}
          >
            {editState.message}
          </p>
        )}
        <input type="hidden" name="doctorId" value={doctor.id} />
        <div className="space-y-1.5">
          <label htmlFor={`name-${doctor.id}`} className="block text-body-sm font-semibold">
            Nombre
          </label>
          <Input id={`name-${doctor.id}`} name="name" defaultValue={doctor.name} required minLength={2} />
        </div>
        <div className="space-y-1.5">
          <label htmlFor={`license-${doctor.id}`} className="block text-body-sm font-semibold">
            Matrícula
          </label>
          <Input id={`license-${doctor.id}`} name="licenseNumber" defaultValue={doctor.license} required minLength={2} />
        </div>
        <Button type="submit" variant="outline" disabled={editPending}>
          <Check aria-hidden="true" />
          {editPending ? "Guardando…" : "Guardar cambios"}
        </Button>
      </form>
      <section className="space-y-2 border-t border-line pt-4" aria-labelledby={`pw-${doctor.id}`}>
        <h3 id={`pw-${doctor.id}`} className="text-block">
          Contraseña
        </h3>
        {resetState.status === "error" && resetState.message && (
          <p role="alert" className="rounded-control border border-danger-border bg-danger-soft p-3 text-body-sm text-danger-ink">
            {resetState.message}
          </p>
        )}
        {resetState.status === "success" && resetState.resetLink ? (
          <>
            <p role="status" className="text-body-sm">
              {resetState.message}
            </p>
            <ShareLink id={`reset-${doctor.id}`} kind="reset" link={resetState.resetLink} name={doctor.name} email={doctor.email} expiresAt={resetState.expiresAt} />
          </>
        ) : (
          <form action={resetAction} className="space-y-2">
            <p className="text-body-sm text-ink-muted">Crea un enlace de un solo uso para que elija una contraseña nueva.</p>
            <input type="hidden" name="doctorId" value={doctor.id} />
            <Button type="submit" variant="outline" disabled={resetPending || !doctor.active}>
              <KeyRound aria-hidden="true" />
              {resetPending ? "Generando…" : "Resetear contraseña"}
            </Button>
            {!doctor.active && <p className="text-body-sm text-ink-muted">Cuenta desactivada: reactivala antes de resetear.</p>}
          </form>
        )}
      </section>
      <section className="space-y-2 border-t border-line pt-4" aria-labelledby={`state-${doctor.id}`}>
        <h3 id={`state-${doctor.id}`} className="text-block">
          Estado de la cuenta
        </h3>
        {doctor.active ? (
          <form
            action={deactivateDoctorAction}
            onSubmit={confirmFirst({
              title: `¿Desactivar la cuenta de ${doctor.name}?`,
              description: "No podrá ingresar. Sus datos se conservan y podés reactivarla cuando quieras.",
              confirmLabel: "Desactivar cuenta",
              tone: "danger",
            })}
            className="space-y-2"
          >
            <p className="text-body-sm text-ink-muted">Bloquea el acceso sin borrar datos. Reversible en cualquier momento.</p>
            <input type="hidden" name="doctorId" value={doctor.id} />
            <Button type="submit" variant="ghost" tone="danger" className="-ml-3">
              <Ban aria-hidden="true" />
              Desactivar cuenta
            </Button>
          </form>
        ) : (
          <form action={reactivateDoctorAction}>
            <input type="hidden" name="doctorId" value={doctor.id} />
            <Button type="submit" variant="outline">
              Reactivar cuenta
            </Button>
          </form>
        )}
      </section>
    </div>
  )
}
/** Personal (rework L4): invitaciones y recuperaciones pendientes primero, médicos con búsqueda y «Gestionar» en un panel. */
export function AdminPersonal({
  hospitals,
  defaultHospitalId,
  invitations,
  resets,
  doctors,
}: {
  hospitals: { id: string; name: string }[]
  defaultHospitalId: string
  invitations: PersonInvitation[]
  resets: PersonReset[]
  doctors: PersonDoctor[]
}) {
  const [query, setQuery] = useState("")
  const [page, setPage] = useState(1)
  const [inviting, setInviting] = useState(0)
  const [managing, setManaging] = useState<string | null>(null)
  const [renewing, setRenewing] = useState<PersonInvitation | null>(null)
  const q = query.trim().toLowerCase()
  const match = (...values: string[]) => !q || values.some((v) => v.toLowerCase().includes(q))
  const pendingInvites = invitations.filter((i) => i.status === "pending" && match(i.name, i.email, i.license))
  const pastInvites = invitations.filter((i) => i.status !== "pending" && match(i.name, i.email, i.license))
  const shownResets = resets.filter((r) => match(r.name, r.email))
  const pendingResets = shownResets.filter((r) => r.revocable)
  const pastResets = shownResets.filter((r) => !r.revocable)
  const list = doctors.filter((d) => match(d.name, d.email, d.license))
  const pages = Math.max(1, Math.ceil(list.length / PAGE))
  const current = Math.min(page, pages)
  const shown = list.slice((current - 1) * PAGE, current * PAGE)
  const managed = doctors.find((d) => d.id === managing) ?? null
  const status = (tone: "warning" | "success" | "danger" | "neutral", text: string) => (
    <StatusTag tone={tone} icon={tone === "warning" ? <Clock3 aria-hidden="true" /> : undefined}>
      {text}
    </StatusTag>
  )
  const older = (count: number, children: ReactNode) =>
    count > 0 && (
      <details className="text-body-sm">
        <summary className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 font-semibold text-brand-ink">
          <ChevronDown className="size-4" aria-hidden="true" />
          Anteriores · {count}
        </summary>
        <ul className="divide-y divide-line">{children}</ul>
      </details>
    )
  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <label className="relative block min-w-0 flex-1">
          <span className="sr-only">Buscar personal</span>
          <Search className="absolute left-4 top-1/2 size-4 -translate-y-1/2 text-ink-muted" aria-hidden="true" />
          <Input value={query} onChange={(e) => {
              setQuery(e.target.value)
              setPage(1)
            }} placeholder="Buscar por nombre, email o matrícula" className="pl-11" />
        </label>
        <Button onClick={() => setInviting((n) => n + 1)}>
          <UserPlus aria-hidden="true" />
          Invitar personal
        </Button>
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card id="admin-invitaciones" title="Invitaciones pendientes" count={pendingInvites.length} sub="El enlace se muestra una sola vez, al crearlo.">
          {pendingInvites.length ? (
            <ul className="divide-y divide-line">
              {pendingInvites.map((i) => (
                <li key={i.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="break-words text-body font-semibold">{i.name}</p>
                    <p className="break-words text-body-sm text-ink-muted">
                      {i.email}
                      {i.license ? ` · ${i.license}` : ""} · vence {i.expires}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {status(INVITATION[i.status][1], INVITATION[i.status][0])}
                    <Button variant="outline" onClick={() => setRenewing(i)}>
                      <RefreshCw aria-hidden="true" />
                      Reenviar<span className="sr-only"> la invitación de {i.name}</span>
                    </Button>
                    <form
                      action={revokeInvitationAction}
                      onSubmit={confirmFirst({ title: `¿Revocar la invitación de ${i.name}?`, description: "El enlace deja de servir para crear la cuenta.", confirmLabel: "Revocar", tone: "danger" })}
                    >
                      <input type="hidden" name="invitationId" value={i.id} />
                      <Button type="submit" variant="ghost" tone="danger">
                        Revocar<span className="sr-only"> la invitación de {i.name}</span>
                      </Button>
                    </form>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-body-sm text-ink-muted">No hay invitaciones pendientes.</p>
          )}
          {older(
            pastInvites.length,
            pastInvites.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="break-words">
                  {i.name} · {i.email}
                </span>
                <span className="flex flex-wrap items-center gap-2">
                  {status(INVITATION[i.status][1], INVITATION[i.status][0])}
                  {i.status !== "accepted" && (
                    <Button variant="ghost" onClick={() => setRenewing(i)}>
                      Invitar de nuevo<span className="sr-only"> a {i.name}</span>
                    </Button>
                  )}
                </span>
              </li>
            )),
          )}
        </Card>
        <Card id="admin-recuperaciones" title="Recuperaciones de contraseña" count={pendingResets.length} sub="Enlaces de un solo uso, creados desde «Gestionar» o pedidos por la persona.">
          {pendingResets.length ? (
            <ul className="divide-y divide-line">
              {pendingResets.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="break-words text-body font-semibold">{r.name}</p>
                    <p className="break-words text-body-sm text-ink-muted">
                      {r.email} · {r.self ? "pedida por la persona" : "creada"} {r.created} · vence {r.expires}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {status(RESET[r.status][1], RESET[r.status][0])}
                    <form
                      action={revokePasswordResetAction}
                      onSubmit={confirmFirst({ title: `¿Revocar la recuperación de ${r.name}?`, description: "El enlace deja de servir.", confirmLabel: "Revocar", tone: "danger" })}
                    >
                      <input type="hidden" name="resetId" value={r.id} />
                      <Button type="submit" variant="ghost" tone="danger">
                        Revocar<span className="sr-only"> la recuperación de {r.name}</span>
                      </Button>
                    </form>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-body-sm text-ink-muted">No hay recuperaciones pendientes.</p>
          )}
          {older(
            pastResets.length,
            pastResets.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="break-words">
                  {r.name} · creada {r.created}
                </span>
                {status(RESET[r.status][1], RESET[r.status][0])}
              </li>
            )),
          )}
        </Card>
      </div>
      <Card id="admin-medicos" title="Médicos con cuenta" count={doctors.length} sub="Editar el perfil profesional, desactivar la cuenta o crear un enlace de recuperación.">
        {list.length ? (
          <div className="space-y-3">
            <div className="hidden overflow-hidden rounded-control border border-line md:block">
              <table className="w-full text-left">
                <thead className="bg-surface-muted">
                  <tr className="text-meta uppercase tracking-wide text-ink-muted">
                    <th className="px-4 py-3 font-medium">Médico</th>
                    <th className="px-4 py-3 font-medium">Matrícula</th>
                    <th className="px-4 py-3 font-medium">Alta</th>
                    <th className="px-4 py-3 font-medium">Cuenta</th>
                    <th className="px-4 py-3">
                      <span className="sr-only">Acciones</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((d) => (
                    <tr key={d.id} className="border-t border-line">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <PatientAvatar name={d.name.replace(/^(Dr|Dra)\.?\s+/i, "")} />
                          <div className="min-w-0">
                            <p className="break-words font-semibold">{d.name}</p>
                            <p className="break-all text-body-sm text-ink-muted">{d.email}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-body-sm tabular-nums">{d.license}</td>
                      <td className="px-4 py-3 text-body-sm">{d.created}</td>
                      <td className="px-4 py-3">{d.active ? status("success", "Activa") : status("neutral", "Desactivada")}</td>
                      <td className="px-4 py-3 text-right">
                        <Button variant="outline" onClick={() => setManaging(d.id)}>
                          Gestionar<span className="sr-only"> la cuenta de {d.name}</span>
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="divide-y divide-line md:hidden">
              {shown.map((d) => (
                <li key={d.id} className="space-y-2 py-3">
                  <div className="flex items-center gap-3">
                    <PatientAvatar name={d.name.replace(/^(Dr|Dra)\.?\s+/i, "")} />
                    <div className="min-w-0 flex-1">
                      <p className="break-words font-semibold">{d.name}</p>
                      <p className="break-all text-body-sm text-ink-muted">
                        {d.email} · <span className="tabular-nums">{d.license}</span>
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    {d.active ? status("success", "Activa") : status("neutral", "Desactivada")}
                    <Button variant="outline" onClick={() => setManaging(d.id)}>
                      Gestionar<span className="sr-only"> la cuenta de {d.name}</span>
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p role="status" className="text-body-sm text-ink-muted">
                Mostrando {(current - 1) * PAGE + 1}–{(current - 1) * PAGE + shown.length} de {list.length}
              </p>
              <div className="flex gap-2">
                <Button variant="outline" disabled={current === 1} onClick={() => setPage(current - 1)}>
                  Anterior
                </Button>
                <Button variant="outline" disabled={current === pages} onClick={() => setPage(current + 1)}>
                  Siguiente
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <EmptyState title={q ? "Ningún médico coincide con la búsqueda." : "Todavía no hay médicos con cuenta."} />
        )}
      </Card>
      <Sheet open={inviting > 0} onOpenChange={(open) => !open && setInviting(0)}>
        <SheetContent side="right" overlayClassName="bg-[#1e293b66]" className="flex w-full flex-col gap-0 border-line bg-surface p-0 sm:max-w-[480px]">
          <div className="shrink-0 border-b border-line px-5 py-4 pr-14">
            <SheetTitle className="text-section">Invitar personal</SheetTitle>
            <SheetDescription className="text-body-sm text-ink-muted">Le llega por mail un enlace de un solo uso; también lo podés compartir por WhatsApp.</SheetDescription>
          </div>
          {inviting > 0 && <InviteForm key={inviting} hospitals={hospitals} defaultHospitalId={defaultHospitalId} onDone={() => setInviting((n) => n + 1)} />}
        </SheetContent>
      </Sheet>
      <Sheet open={!!renewing} onOpenChange={(open) => !open && setRenewing(null)}>
        <SheetContent side="right" overlayClassName="bg-[#1e293b66]" className="flex w-full flex-col gap-0 border-line bg-surface p-0 sm:max-w-[480px]">
          <div className="shrink-0 border-b border-line px-5 py-4 pr-14">
            <SheetTitle className="break-words text-section">Reenviar la invitación de {renewing?.name}</SheetTitle>
            <SheetDescription className="break-all text-body-sm text-ink-muted">{renewing?.email}</SheetDescription>
          </div>
          {renewing && <RenewPanel key={renewing.id} invitation={renewing} onDone={() => setRenewing(null)} />}
        </SheetContent>
      </Sheet>
      <Sheet open={!!managed} onOpenChange={(open) => !open && setManaging(null)}>
        <SheetContent side="right" overlayClassName="bg-[#1e293b66]" className="flex w-full flex-col gap-0 border-line bg-surface p-0 sm:max-w-[480px]">
          <div className="shrink-0 border-b border-line px-5 py-4 pr-14">
            <SheetTitle className="break-words text-section">{managed?.name}</SheetTitle>
            <SheetDescription className="break-all text-body-sm text-ink-muted">{managed?.email}</SheetDescription>
          </div>
          {managed && <DoctorPanel key={managed.id} doctor={managed} />}
        </SheetContent>
      </Sheet>
    </div>
  )
}
