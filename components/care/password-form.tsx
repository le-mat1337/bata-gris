"use client"
import { useActionState } from "react"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
export type CareFormState = { message?: string; done?: boolean }
export function CarePasswordForm({
  action,
  mode,
}: {
  action: (state: CareFormState, form: FormData) => Promise<CareFormState>
  mode: "signup" | "reset"
}) {
  const [state, submit, pending] = useActionState(action, {})
  return (
    <>
      {state.done ? (
        <>
          <p className="care-alert care-enabled" role="status">
            {state.message}
          </p>
          <a className="care-btn" href="/login?care=1">
            Ingresar →
          </a>
        </>
      ) : (
        <form action={submit}>
          <div className="care-field">
            <label htmlFor="care-password">
              {mode === "reset" ? "Nueva contraseña" : "Contraseña"}
            </label>
            <Input
              className="care-input"
              id="care-password"
              name="password"
              type="password"
              autoComplete="new-password"
              placeholder="Mínimo 12 caracteres"
              minLength={12}
              maxLength={72}
              required
              aria-describedby="care-password-help"
            />
          </div>
          <div className="care-field">
            <label htmlFor="care-confirmation">Confirmá la contraseña</label>
            <Input
              className="care-input"
              id="care-confirmation"
              name="confirmation"
              type="password"
              autoComplete="new-password"
              minLength={12}
              maxLength={72}
              required
            />
          </div>
          <p id="care-password-help" className="care-note">
            Usá de 12 a 72 caracteres. Los acentos, la ñ y los emojis ocupan más espacio.
          </p>
          <Button className="care-btn" disabled={pending}>
            {pending
              ? "Un momento…"
              : mode === "signup"
                ? "Crear cuenta →"
                : "Guardar contraseña →"}
          </Button>
          {state.message && (
            <p className="care-alert" role="alert">
              {state.message}
            </p>
          )}
        </form>
      )}
    </>
  )
}
export function CareAcceptForm({
  action,
}: {
  action: (state: CareFormState, form: FormData) => Promise<CareFormState>
}) {
  const [state, submit, pending] = useActionState(action, {})
  return (
    <form action={submit}>
      <Button className="care-btn" disabled={pending}>
        {pending ? "Comprobando…" : "Aceptar invitación →"}
      </Button>
      {state.message && (
        <p className="care-alert" role="alert">
          {state.message}
        </p>
      )}
    </form>
  )
}
