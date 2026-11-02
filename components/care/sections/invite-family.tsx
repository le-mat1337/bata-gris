"use client"
import { useCallback, useEffect, useRef, useState } from "react"
import { Copy, Mail, MessageCircle, Send, Trash2, UserPlus } from "lucide-react"
import type { CarePatientSummary } from "@/lib/care/contracts"
import { memberCommandSchema, memberInvitationsReadSchema, type MemberCommand, type MemberInvitation } from "@/lib/care/member-invitations"
import { CareRequestError, useCareIO } from "../use-care-io"
import { useToast } from "../proto/shell"
import { firstName } from "../proto/people"
import { Card, CardTitle, Empty, ErrorBox, Note, Tag, btnSm } from "./ui"

// CU-10: un integrante invita a otro familiar a compartir el cuidado, sin pedirle al hospital.
// Revisión explícita antes de crear; el enlace se muestra una sola vez y Bata Gris no lo envía.
const STATUS: Record<MemberInvitation["status"], [string, "amber" | "green" | "neutral"]> = {
  pending: ["Pendiente", "amber"],
  accepted: ["Aceptada", "green"],
  revoked: ["Revocada", "neutral"],
  expired: ["Vencida", "neutral"],
}
const day = (s: string) => new Date(s).toLocaleDateString("es-AR", { day: "numeric", month: "long" })

export function InviteFamily({ patient, enabled, onDenied, startOpen = false }: { patient: CarePatientSummary; enabled: boolean; onDenied: () => void; startOpen?: boolean }) {
  const io = useCareIO(`/api/care/circles/${patient.circleId}/invitations`, enabled, onDenied)
  const toast = useToast()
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
      if (!(e instanceof CareRequestError && e.status === 0)) setError("No pudimos consultar las invitaciones. Reintentá.")
    }
  }, [io])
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
      return setFormError(bad.has("name") || !bad.size ? "Escribí el nombre (de 2 a 120 letras)." : bad.has("email") ? "Revisá el mail." : `Escribí qué es de ${first} (por ejemplo: tía, hijo, vecina).`)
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
      setFormError(e instanceof Error ? e.message : "No pudimos crear la invitación.")
    } finally {
      setBusy(false)
    }
  }
  async function revoke(i: MemberInvitation) {
    setBusy(true)
    try {
      await io("", { kind: "member_revoke_invitation", operationId: crypto.randomUUID(), invitationId: i.id })
      toast("Invitación revocada")
      setRevoking(null)
      await reload()
    } catch (e) {
      toast(e instanceof Error ? e.message : "No pudimos revocarla", "error")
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
  const message = link && command ? `Hola ${firstName(command.name)}, te invito a compartir el cuidado de ${first} en Bata Gris. Entrá a este enlace para crear tu cuenta con este mail (${command.email}). Vale 14 días: ${link}` : ""
  const input = (key: keyof typeof form, label: string, opts: { type?: string; hint?: string; ref?: React.Ref<HTMLInputElement>; auto?: string }) => (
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
    <Card label="invitar" className="space-y-4">
      <CardTitle id="invitar" icon={UserPlus}>
        Familiares que comparten el cuidado
      </CardTitle>
      <p className="text-care-muted">Sumá a otra persona de la familia para repartir el cuidado de {first}. No hace falta pedirle nada al hospital.</p>
      {step === "idle" && (
        <button type="button" className="cuidado-btn w-full sm:w-auto" onClick={() => setStep("form")}>
          <UserPlus className="h-5 w-5" aria-hidden="true" />
          Invitar a un familiar
        </button>
      )}
      {step === "form" && (
        <form
          className="space-y-4 rounded-2xl border border-care-line p-4"
          aria-label="Invitar a un familiar"
          noValidate
          onSubmit={(e) => {
            e.preventDefault()
            review()
          }}
        >
          {input("name", "Nombre", { ref: nameRef, auto: "name" })}
          {input("email", "Mail", { type: "email", auto: "email", hint: "Con este mail va a crear su cuenta." })}
          {input("relationship", `Qué es de ${first}`, { hint: "Por ejemplo: tía, hijo, vecina." })}
          {formError && (
            <p role="alert" className="rounded-2xl bg-care-danger-soft p-3 text-[0.9375rem]">
              {formError}
            </p>
          )}
          <div className="flex flex-col gap-2 sm:flex-row">
            <button className="cuidado-btn sm:flex-1">Revisar invitación</button>
            <button type="button" className="cuidado-btn-outline" onClick={reset}>
              Cancelar
            </button>
          </div>
        </form>
      )}
      {step === "review" && command && (
        <div role="group" aria-labelledby="if-rev" className="space-y-3 rounded-2xl border border-care-line p-4">
          <h3 id="if-rev" className="font-medium">
            Revisá antes de crear la invitación
          </h3>
          <dl className="space-y-1 text-[0.9375rem]">
            <div>
              <dt className="inline text-care-muted">Persona: </dt>
              <dd className="inline font-medium [overflow-wrap:anywhere]">
                {command.name} · {command.relationship}
              </dd>
            </div>
            <div>
              <dt className="inline text-care-muted">Mail: </dt>
              <dd className="inline font-medium [overflow-wrap:anywhere]">{command.email}</dd>
            </div>
          </dl>
          <ul className="list-disc space-y-1 pl-5 text-[0.9375rem]">
            <li>
              Va a poder ver y cargar lo mismo que vos en el cuidado de {first}: medicación, indicaciones, diario, turnos y gastos.
            </li>
            <li>No ve tu espacio personal de Bienestar.</li>
            <li>El enlace vale 14 días. Bata Gris no lo envía: lo compartís vos.</li>
          </ul>
          {formError && (
            <p role="alert" className="rounded-2xl bg-care-danger-soft p-3 text-[0.9375rem]">
              {formError}
              {uncertain && " Podés reintentar: si ya se había creado, no se duplica."}
            </p>
          )}
          <div className="flex flex-col gap-2 sm:flex-row">
            <button type="button" className="cuidado-btn sm:flex-1" disabled={busy} onClick={() => void create()}>
              <Send className="h-5 w-5" aria-hidden="true" />
              {busy ? "Creando…" : uncertain ? "Reintentar" : "Crear invitación"}
            </button>
            <button type="button" className="cuidado-btn-outline" disabled={busy || uncertain} onClick={() => setStep("form")}>
              Corregir
            </button>
          </div>
        </div>
      )}
      {step === "done" && (
        <div role="status" className="space-y-3 rounded-2xl bg-care-green-soft p-4">
          {link ? (
            <>
              <p className="font-medium">
                {mailSent
                  ? `Le mandamos la invitación por mail a ${command ? firstName(command.name) : "esa persona"}. Si no le llega, compartí este enlace:`
                  : `Invitación creada. Compartí este enlace con ${command ? firstName(command.name) : "esa persona"}:`}
              </p>
              <label className="sr-only" htmlFor="if-link">
                Enlace de invitación
              </label>
              <input id="if-link" className="cuidado-field text-[0.9375rem]" readOnly value={link} onFocus={(e) => e.currentTarget.select()} />
              <p className="text-[0.9375rem]">Se muestra una sola vez. Si lo perdés, revocá la invitación y creá otra.</p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={`cuidado-btn-outline ${btnSm}`}
                  onClick={() =>
                    navigator.clipboard
                      ?.writeText(link)
                      .then(() => toast("Enlace copiado"))
                      .catch(() => toast("No pudimos copiarlo. Seleccioná el enlace y copialo.", "error"))
                  }
                >
                  <Copy className="h-5 w-5" aria-hidden="true" />
                  Copiar enlace
                </button>
                <a className={`cuidado-btn-outline ${btnSm}`} href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer noopener">
                  <MessageCircle className="h-5 w-5" aria-hidden="true" />
                  Enviar por WhatsApp
                </a>
                <a className={`cuidado-btn-outline ${btnSm}`} href={`mailto:${command?.email ?? ""}?subject=${encodeURIComponent(`Compartir el cuidado de ${first} en Bata Gris`)}&body=${encodeURIComponent(message)}`}>
                  <Mail className="h-5 w-5" aria-hidden="true" />
                  Enviar por mail
                </a>
              </div>
            </>
          ) : (
            <p>La invitación ya estaba creada. El enlace se mostró una sola vez: si lo perdiste, revocala y creá otra.</p>
          )}
          <button type="button" className={`cuidado-btn-ghost ${btnSm} -ml-3`} onClick={reset}>
            Listo
          </button>
        </div>
      )}
      {error && <ErrorBox onRetry={() => void reload()}>{error}</ErrorBox>}
      {items && items.length > 0 && (
        <div className="space-y-2">
          <h3 className="font-medium">Invitaciones</h3>
          <ul className="divide-y divide-care-line" aria-label="Invitaciones de familiares">
            {items.map((i) => (
              <li key={i.id} className="space-y-2 py-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium [overflow-wrap:anywhere]">{i.name}</p>
                    <p className="text-[0.9375rem] text-care-muted">
                      {i.maskedEmail} · invitó {i.self ? "vos" : i.createdByName} · {i.status === "pending" ? `vence el ${day(i.expiresAt)}` : `creada el ${day(i.createdAt)}`}
                    </p>
                  </div>
                  <Tag tone={STATUS[i.status][1]}>{STATUS[i.status][0]}</Tag>
                </div>
                {canRevoke(i) &&
                  (revoking?.id === i.id ? (
                    <div role="group" aria-label={`Revocar la invitación de ${i.name}`} className="flex flex-wrap items-center gap-2">
                      <span className="text-[0.9375rem]">El enlace deja de funcionar. ¿Revocar?</span>
                      <button type="button" className={`cuidado-btn-outline ${btnSm} !text-care-danger-ink`} disabled={busy} onClick={() => void revoke(i)}>
                        Sí, revocar
                      </button>
                      <button type="button" className={`cuidado-btn-ghost ${btnSm}`} disabled={busy} onClick={() => setRevoking(null)}>
                        No
                      </button>
                    </div>
                  ) : (
                    <button type="button" className={`cuidado-btn-ghost ${btnSm} -ml-3 !text-care-danger-ink`} onClick={() => setRevoking(i)}>
                      <Trash2 className="h-5 w-5" aria-hidden="true" />
                      Revocar<span className="sr-only"> la invitación de {i.name}</span>
                    </button>
                  ))}
              </li>
            ))}
          </ul>
        </div>
      )}
      {items && items.length === 0 && step === "idle" && <Empty>Todavía no invitaste a nadie desde acá.</Empty>}
      <Note>Al aceptar, la persona aparece en «Quiénes cuidan». Administración del hospital también ve estas invitaciones y puede retirar un acceso.</Note>
    </Card>
  )
}
