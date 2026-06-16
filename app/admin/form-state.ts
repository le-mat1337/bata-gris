/**
 * Estado del formulario de invitación, compartido entre la server action
 * (app/admin/actions.ts) y el client component (invite-doctor-form.tsx).
 * Vive fuera del archivo "use server" porque ese solo puede exportar funciones async.
 */
export type InviteFormState = {
  status: "idle" | "success" | "error"
  message?: string
  inviteLink?: string
}

export const inviteFormInitialState: InviteFormState = { status: "idle" }
