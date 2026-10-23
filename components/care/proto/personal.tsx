"use client"
import { useCareAccess } from "../frame/access"

// Pantallas personales sin datos de un paciente: nombres y vínculos salen de la sesión del marco.
export function usePeople() {
  const { people, view } = useCareAccess()
  return { people, name: view?.session.profile?.name ?? null, ready: Boolean(view) }
}
