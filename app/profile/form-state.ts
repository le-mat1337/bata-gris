/** Estado del formulario de perfil (fuera de actions.ts: un archivo "use server" solo exporta funciones). */
export type ProfileValues = { name: string; license_number: string }
export type ProfileFormState = {
  status: "idle" | "saved" | "error"
  message?: string
  fieldErrors?: Partial<Record<keyof ProfileValues, string>>
  values?: ProfileValues
  savedAt?: number
}

export const profileInitialState: ProfileFormState = { status: "idle" }
