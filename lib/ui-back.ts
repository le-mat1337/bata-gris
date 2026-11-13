import type { Translator } from "@/lib/i18n/types"

// «Volver» desde la consulta: solo rutas internas conocidas (mockup 01, C-12).
export type BackTarget = { href: string; label: string }
/** Destino del «Volver» como código; la etiqueta sale de staffShell.back.* en el idioma de la pantalla (ADR-042). */
export type BackDestination = "consultations" | "metrics" | "patient" | "patients" | "schedule" | "home"

const TARGETS: [RegExp, BackDestination][] = [
  [/^\/metrics(?:\/records)?(?:\?|$)/, "metrics"],
  [/^\/patients\/[\w-]+(?:\?|$)/, "patient"],
  [/^\/patients(?:\?|$)/, "patients"],
  [/^\/schedule(?:\?|$)/, "schedule"],
  [/^\/consultations(?:\?|$)/, "consultations"],
  [/^\/inicio(?:\?|$)/, "home"],
]

export function backLabel(destination: BackDestination, t: Translator<"staffShell">) {
  return t(`back.${destination}`)
}
export const consultationsBack = (t: Translator<"staffShell">): BackTarget => ({
  href: "/consultations",
  label: backLabel("consultations", t),
})
export const patientsBack = (t: Translator<"staffShell">): BackTarget => ({ href: "/patients", label: backLabel("patients", t) })

/** Destino seguro de `returnTo` con su etiqueta en el idioma de `t`; si no es una ruta conocida, `fallback`. */
export function backTarget(raw: unknown, fallback: BackTarget, t: Translator<"staffShell">): BackTarget {
  if (typeof raw !== "string" || raw.length > 512 || !raw.startsWith("/") || raw.startsWith("//") || /[\\\s]/.test(raw))
    return fallback
  const match = TARGETS.find(([pattern]) => pattern.test(raw))
  return match ? { href: raw, label: backLabel(match[1], t) } : fallback
}

export const withReturnTo = (href: string, returnTo: string) => `${href}?returnTo=${encodeURIComponent(returnTo)}`
