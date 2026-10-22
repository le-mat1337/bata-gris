// «Volver» desde la consulta: solo rutas internas conocidas (mockup 01, C-12).
export type BackTarget = { href: string; label: string }

export const CONSULTATIONS_BACK: BackTarget = { href: "/consultations", label: "Consultas" }

const TARGETS: [RegExp, string][] = [
  [/^\/metrics(?:\/records)?(?:\?|$)/, "Métricas"],
  [/^\/patients\/[\w-]+(?:\?|$)/, "Ficha del paciente"],
  [/^\/patients(?:\?|$)/, "Pacientes"],
  [/^\/schedule(?:\?|$)/, "Agenda"],
  [/^\/consultations(?:\?|$)/, "Consultas"],
  [/^\/(?:\?|$)/, "Inicio"],
]

export function backTarget(raw: unknown): BackTarget {
  if (typeof raw !== "string" || raw.length > 512 || !raw.startsWith("/") || raw.startsWith("//") || /[\\\s]/.test(raw))
    return CONSULTATIONS_BACK
  const match = TARGETS.find(([pattern]) => pattern.test(raw))
  return match ? { href: raw, label: match[1] } : CONSULTATIONS_BACK
}

export const withReturnTo = (href: string, returnTo: string) => `${href}?returnTo=${encodeURIComponent(returnTo)}`
