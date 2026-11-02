"use client"

import { useActionState, useEffect, useRef, useState } from "react"
import { AuthAlert } from "@/components/auth/auth-card"
import { SubmitButton } from "@/components/auth/new-password-fields"
import { CareAlert } from "@/components/care/frame/pieces"
import { requestPasswordReset, type RecoverState } from "./actions"

const SENT = "Si ese mail tiene una cuenta, te mandamos un enlace para elegir una contraseña nueva. Revisá también la carpeta de spam. El enlace vence en 3 días."
const LIMITED = "Ya pediste varios enlaces hoy. Usá el último que te llegó o volvé a intentar mañana."
const ERROR = "No pudimos procesar el pedido. Revisá el mail y volvé a intentar."

/** Pedido de recuperación: el resultado queda en pantalla y nunca dice si la cuenta existe. */
export function RecoverForm({ care }: { care: boolean }) {
  const [state, action, pending] = useActionState<RecoverState, FormData>(requestPasswordReset, { status: "idle" })
  const [email, setEmail] = useState("")
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (state.attempt) field.current?.focus()
  }, [state.attempt])
  const notice =
    state.status === "sent" ? { tone: "info" as const, text: SENT } : state.status === "limited" ? { tone: "info" as const, text: LIMITED } : state.status === "error" ? { tone: "danger" as const, text: ERROR } : null
  if (care)
    return (
      <>
        {notice && (
          <CareAlert tone={notice.tone === "info" ? "info" : undefined} role={notice.tone === "info" ? "status" : undefined}>
            <p>{notice.text}</p>
          </CareAlert>
        )}
        <form action={action} className="space-y-4">
          <div>
            <label className="cuidado-label" htmlFor="email">
              Tu email
            </label>
            <input ref={field} id="email" name="email" type="email" className="cuidado-field" autoComplete="email" placeholder="tu@mail.com" spellCheck={false} maxLength={320} required value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <button type="submit" className="cuidado-btn w-full" disabled={pending} aria-busy={pending || undefined}>
            {pending ? "Enviando…" : "Mandarme el enlace"}
          </button>
        </form>
      </>
    )
  return (
    <>
      {notice && (
        <AuthAlert tone={notice.tone}>
          <p>{notice.text}</p>
        </AuthAlert>
      )}
      <form action={action} className="flex flex-col gap-4">
        <div className="space-y-1.5">
          <label htmlFor="email" className="block text-body-sm font-semibold">
            Email
          </label>
          <input ref={field} id="email" name="email" type="email" autoComplete="email" spellCheck={false} maxLength={320} required value={email} onChange={(e) => setEmail(e.target.value)} className="field-input" />
        </div>
        <SubmitButton label="Mandarme el enlace" pendingLabel="Enviando…" />
      </form>
    </>
  )
}
