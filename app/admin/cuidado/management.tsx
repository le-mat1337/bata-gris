"use client"
import { useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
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
import { careDate, careDateTime } from "@/lib/care/datetime"
const states: Record<string, string> = {
  pending: "Pendiente",
  accepted: "Aceptada",
  revoked: "Revocada",
  expired: "Vencida",
  processing: "En proceso · resultado por comprobar",
  failed: "Fallida",
  used: "Usada",
}
const date = (value: string) => careDateTime(value)
export function CareManagement({ hospitals }: { hospitals: { id: string; name: string }[] }) {
  const [hospitalId, setHospital] = useState(""),
    [query, setQuery] = useState("")
  const [results, setResults] = useState<CareAdminPatient[] | null>(null),
    [cursor, setCursor] = useState<string | null>(null)
  const [detail, setDetail] = useState<CareAdminDetail | null>(null),
    [role, setRole] = useState<CareRole>("caregiver")
  const [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [link, setLink] = useState("")
  const [uncertain, setUncertain] = useState<CareCommand | null>(null)
  const [confirmation, setConfirmation] = useState<{
    title: string
    description: string
    command: CareCommand
  } | null>(null)
  const locked = useRef(false),
    generation = useRef(0)
  async function loadDetail(id: string) {
    const generationId = ++generation.current
    setDetail(null)
    const response = await fetch(`/api/admin/care/patients/${id}`, {
      cache: "no-store",
    })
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
        body: JSON.stringify({
          hospitalId,
          query,
          cursor: more ? cursor : null,
        }),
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
        setMessage("Enlace creado. Copialo y entregalo por tu canal habitual.")
      } else
        setMessage(
          data.replayed && ["invite", "create_reset"].includes(command.kind)
            ? `Operación comprobada (${data.id}). El enlace se mostró una sola vez. Si lo perdiste, revocalo y creá otro.`
            : "Cambio confirmado.",
        )
      if (patientId) {
        try {
          await loadDetail(patientId)
        } catch {
          setMessage(
            "Cambio confirmado, pero no pudimos actualizar el detalle. Volvé a elegir la ficha para comprobarlo.",
          )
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
  return (
    <div className="space-y-6">
      <form
        className="space-y-3 rounded-xl border p-4"
        onSubmit={(e) => {
          e.preventDefault()
          void search()
        }}
      >
        <Label htmlFor="care-hospital">Hospital activo</Label>
        <select
          id="care-hospital"
          className="min-h-11 w-full rounded-md border bg-white px-3"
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
          <option value="">Seleccioná un hospital</option>
          {hospitals.map((h) => (
            <option key={h.id} value={h.id}>
              {h.name}
            </option>
          ))}
        </select>
        <Label htmlFor="care-search">Nombre o documento de la ficha</Label>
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
        <Button disabled={disabled || !hospitalId}>Buscar fichas</Button>
      </form>
      {message && (
        <p role="status" className="rounded-lg border bg-slate-50 p-3 break-words">
          {message}
        </p>
      )}
      {uncertain && (
        <Button onClick={() => void send(uncertain)} disabled={busy}>
          Comprobar resultado del mismo pedido
        </Button>
      )}
      {link && (
        <section className="space-y-2 rounded-xl border bg-green-50 p-4">
          <h2 className="font-semibold">Enlace creado</h2>
          <Input
            aria-label="Enlace creado"
            value={link}
            readOnly
            onFocus={(e) => e.currentTarget.select()}
          />
          <Button
            variant="outline"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(link)
                setMessage("Enlace copiado.")
              } catch {
                setMessage("Seleccioná y copiá el enlace del campo.")
              }
            }}
          >
            Copiar enlace
          </Button>
          <p className="text-sm">
            Este enlace se muestra una sola vez. La aplicación no envía mensajes.
          </p>
        </section>
      )}
      {results && (
        <section className="space-y-3" aria-label="Resultados de fichas">
          <h2 className="text-lg font-semibold">Elegí la ficha</h2>
          {!results.length && <p>No encontramos fichas en ese hospital.</p>}
          {results.map((p) => (
            <button
              key={p.id}
              disabled={disabled}
              onClick={() => {
                setLink("")
                setMessage("")
                void loadDetail(p.id).catch(() =>
                  setMessage("No pudimos cargar la ficha. Volvé a elegirla."),
                )
              }}
              className="block w-full rounded-xl border p-4 text-left hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-indigo-600"
            >
              <strong>{p.full_name}</strong>
              <span className="block text-sm">
                {p.document_type ?? "Documento"} {p.document_country ?? ""}:{" "}
                {p.dni ?? "No informado"} · Nacimiento: {p.birth_date ? careDate(p.birth_date) : "No informado"}
              </span>
              <span className="block break-all text-xs text-muted-foreground">ID: {p.id}</span>
            </button>
          ))}
          {cursor && (
            <Button disabled={disabled} variant="outline" onClick={() => void search(true)}>
              Mostrar más fichas
            </Button>
          )}
        </section>
      )}
      {detail && (
        <section className="space-y-6" aria-label="Accesos de la ficha">
          <header className="rounded-xl border bg-slate-50 p-4">
            <h2 className="text-xl font-semibold">{detail.patient.full_name}</h2>
            <p>
              Documento: {detail.patient.dni ?? "No informado"} · Nacimiento:{" "}
              {detail.patient.birth_date ? careDate(detail.patient.birth_date) : "No informado"}
            </p>
            <p className="break-all text-xs">Ficha: {detail.patient.id}</p>
          </header>
          <CareRecipientManagement key={detail.patient.id} patientId={detail.patient.id}/>
          <form
            key={detail.patient.id}
            className="space-y-3 rounded-xl border p-4"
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
            <h3 className="text-lg font-semibold">Invitar a esta ficha</h3>
            <fieldset disabled={disabled} className="space-y-3">
              <div>
                <Label htmlFor="invite-email">Correo destinatario</Label>
                <Input id="invite-email" name="email" type="email" maxLength={320} required />
              </div>
              <div>
                <Label htmlFor="invite-name">Nombre del destinatario</Label>
                <Input id="invite-name" name="name" minLength={2} maxLength={120} required />
              </div>
              <div>
                <Label htmlFor="invite-role">Tipo de vínculo</Label>
                <select
                  id="invite-role"
                  className="min-h-11 w-full rounded-md border bg-white px-3"
                  value={role}
                  onChange={(e) => setRole(e.target.value as CareRole)}
                >
                  <option value="caregiver">Cuidador/a</option>
                  <option value="patient">Paciente</option>
                </select>
              </div>
              {role === "patient" ? (
                <label className="flex items-start gap-3">
                  <input className="mt-1 h-5 w-5" type="checkbox" required name="verified" />
                  <span>Verifiqué que la cuenta destinataria corresponde a este paciente.</span>
                </label>
              ) : (
                <>
                  <div>
                    <Label htmlFor="invite-relationship">Relación de cuidado</Label>
                    <Input
                      id="invite-relationship"
                      name="relationship"
                      minLength={2}
                      maxLength={120}
                      required
                    />
                  </div>
                  <div>
                    <Label htmlFor="invite-authorizer">Quién autorizó</Label>
                    <select
                      className="min-h-11 w-full rounded-md border bg-white px-3"
                      id="invite-authorizer"
                      name="authorizedBy"
                      required
                      defaultValue=""
                    >
                      <option value="" disabled>
                        Seleccioná quién autorizó
                      </option>
                      <option value="patient">Paciente</option>
                      <option value="representative">Representante</option>
                    </select>
                  </div>
                  <div>
                    <Label htmlFor="invite-reference">
                      Referencia administrativa de la autorización
                    </Label>
                    <textarea
                      className="min-h-24 w-full rounded-md border p-3"
                      id="invite-reference"
                      name="reference"
                      minLength={10}
                      maxLength={500}
                      required
                    />
                    <p className="text-sm text-muted-foreground">
                      De 10 a 500 caracteres. Sin datos clínicos ni documentos adjuntos.
                    </p>
                  </div>
                </>
              )}
              <Button>Crear invitación</Button>
              <p className="text-sm">
                Válida por 14 días. Solo administración puede habilitar o revocar.
              </p>
            </fieldset>
          </form>
          <section className="space-y-3">
            <h3 className="text-lg font-semibold">Invitaciones</h3>
            {!detail.invitations.length && <p>Sin invitaciones.</p>}
            {detail.invitations.map((i) => (
              <article className="space-y-2 rounded-xl border p-4" key={i.id}>
                <p className="break-words">
                  <strong>{i.name}</strong> · {i.email}
                </p>
                <p>
                  {i.role === "patient" ? "Paciente" : "Cuidador/a"} · {states[i.status]}
                </p>
                <p className="text-sm">
                  Creada: {date(i.created_at)} · Vence: {date(i.expires_at)}
                </p>
                <details>
                  <summary className="cursor-pointer">Comprobación administrativa</summary>
                  <p className="text-sm">
                    {i.identity_verified
                      ? "Identidad del paciente verificada"
                      : `${i.relationship} · Autorizó: ${i.authorized_by === "patient" ? "paciente" : "representante"} · ${i.authorization_reference}`}
                  </p>
                  <p className="break-all text-xs">Registró: {i.created_by}</p>
                </details>
                {["pending", "expired"].includes(i.status) && (
                  <Button
                    variant="outline"
                    disabled={disabled}
                    onClick={() =>
                      setConfirmation({
                        title: "Revocar invitación",
                        description:
                          "Este enlace dejará de permitir la aceptación. Si ya fue aceptado, deberás revocar el vínculo.",
                        command: {
                          kind: "revoke_invitation",
                          invitationId: i.id,
                          operationId: crypto.randomUUID(),
                        },
                      })
                    }
                  >
                    Revocar invitación
                  </Button>
                )}
              </article>
            ))}
          </section>
          <section className="space-y-3">
            <h3 className="text-lg font-semibold">Vínculos actuales e históricos</h3>
            {!detail.memberships.length && <p>Sin vínculos.</p>}
            {detail.memberships.map((m) => (
              <article key={m.id} className="space-y-2 rounded-xl border p-4">
                <h4 className="font-semibold">{m.name}</h4>
                <p className="break-words text-sm">Correo de invitación: {m.invitationEmail}</p>
                <p className="break-all text-xs text-muted-foreground">Cuenta: {m.user_id}</p>
                <p>
                  {m.role === "patient" ? "Paciente" : "Cuidador/a"} ·{" "}
                  {m.revoked_at ? `Revocado: ${date(m.revoked_at)}` : "Activo"}
                </p>
                <p className="text-sm">Alta: {date(m.created_at)}</p>
                {!m.revoked_at && (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="outline"
                      disabled={disabled}
                      onClick={() =>
                        setConfirmation({
                          title: "Revocar vínculo",
                          description:
                            "Retira el acceso a esta ficha. La cuenta, sus otros vínculos y su acceso de trabajo se conservan.",
                          command: {
                            kind: "revoke_membership",
                            membershipId: m.id,
                            operationId: crypto.randomUUID(),
                          },
                        })
                      }
                    >
                      Revocar vínculo
                    </Button>
                    <Button
                      variant="outline"
                      disabled={disabled}
                      onClick={() =>
                        setConfirmation({
                          title: "Crear recuperación de contraseña",
                          description: `${m.hasStaffAccess ? "Esta cuenta también tiene perfil de personal. " : ""}El enlace permite cambiar la contraseña global de la cuenta, incluidos otros ámbitos. Dura 3 días y no cambia permisos.`,
                          command: {
                            kind: "create_reset",
                            userId: m.user_id,
                            operationId: crypto.randomUUID(),
                          },
                        })
                      }
                    >
                      Crear recuperación
                    </Button>
                  </div>
                )}
              </article>
            ))}
          </section>
          <section className="space-y-3">
            <h3 className="text-lg font-semibold">Recuperaciones de las cuentas vinculadas</h3>
            {!detail.resets.length && <p>Sin recuperaciones.</p>}
            {detail.resets.map((r) => (
              <article className="space-y-2 rounded-xl border p-4" key={r.id}>
                <p>
                  {detail.memberships.find((m) => m.user_id === r.user_id)?.name} ·{" "}
                  {states[r.status]}
                </p>
                <p className="text-sm">Vence: {date(r.expires_at)}</p>
                {["pending", "processing", "expired"].includes(r.status) && (
                  <Button
                    variant="outline"
                    disabled={disabled}
                    onClick={() =>
                      setConfirmation({
                        title: "Revocar recuperación",
                        description:
                          "Impide volver a usar el enlace. Si el cambio de contraseña ya salió hacia el servicio de cuentas, revocar no puede cancelar esa solicitud.",
                        command: {
                          kind: "revoke_reset",
                          resetId: r.id,
                          operationId: crypto.randomUUID(),
                        },
                      })
                    }
                  >
                    Revocar recuperación
                  </Button>
                )}
              </article>
            ))}
          </section>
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
              {busy ? "Comprobando…" : "Confirmar"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
