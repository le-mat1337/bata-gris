/**
 * Estado del formulario de reset de contraseña, compartido entre la server
 * action (actions.ts) y el client component (reset-form.tsx). Vive fuera del
 * archivo "use server" porque ese solo puede exportar funciones async.
 */
export type ResetPasswordFormState = { status: "idle" | "error"; message?: string }

export const resetPasswordFormInitialState: ResetPasswordFormState = { status: "idle" }
