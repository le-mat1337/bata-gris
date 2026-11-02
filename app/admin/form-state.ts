/**
 * Estado del formulario de invitación, compartido entre la server action
 * (app/admin/actions.ts) y el client component (invite-doctor-form.tsx).
 * Vive fuera del archivo "use server" porque ese solo puede exportar funciones async.
 */
export type InviteFormState = {
  status: "idle" | "success" | "error"
  message?: string
  inviteLink?: string
  // Para el mensaje que se comparte por WhatsApp o mail.
  name?: string
  email?: string
  expiresAt?: string
  // El mail salió (o quedó en la bandeja de pruebas); el enlace se muestra igual.
  mailSent?: boolean
}

export const inviteFormInitialState: InviteFormState = { status: "idle" }

/** Estado del form "resetear contraseña" (el link se muestra una sola vez). */
export type ResetFormState = {
  status: "idle" | "success" | "error"
  message?: string
  resetLink?: string
  expiresAt?: string
  mailSent?: boolean
}

export const resetFormInitialState: ResetFormState = { status: "idle" }

/** Estado del form de edición de perfil profesional. */
export type EditDoctorFormState = {
  status: "idle" | "success" | "error"
  message?: string
}

export const editDoctorFormInitialState: EditDoctorFormState = { status: "idle" }
