/**
 * Estado del formulario de aceptación, compartido entre la server action
 * (actions.ts) y el client component (accept-form.tsx). Vive fuera del archivo
 * "use server" porque ese solo puede exportar funciones async.
 */
export type AcceptFormState = { status: "idle" | "error"; message?: string }

export const acceptFormInitialState: AcceptFormState = { status: "idle" }
