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

// Respaldo es-AR para quien todavía no pasa `t` (páginas y componentes de los tramos patients y consultations).
// Se quita cuando todas las llamadas reciban el traductor.
const LEGACY_LABELS: Record<BackDestination, string> = {
  consultations: "Consultas", // i18n-ignore: respaldo es-AR sin traductor (ver arriba)
  metrics: "Métricas", // i18n-ignore: respaldo es-AR sin traductor (ver arriba)
  patient: "Ficha del paciente", // i18n-ignore: respaldo es-AR sin traductor (ver arriba)
  patients: "Pacientes", // i18n-ignore: respaldo es-AR sin traductor (ver arriba)
  schedule: "Agenda", // i18n-ignore: respaldo es-AR sin traductor (ver arriba)
  home: "Inicio", // i18n-ignore: respaldo es-AR sin traductor (ver arriba)
}

export function backLabel(destination: BackDestination, t?: Translator<"staffShell">) {
  return t ? t(`back.${destination}`) : LEGACY_LABELS[destination]
}
export const consultationsBack = (t?: Translator<"staffShell">): BackTarget => ({
  href: "/consultations",
  label: backLabel("consultations", t),
})
export const patientsBack = (t?: Translator<"staffShell">): BackTarget => ({ href: "/patients", label: backLabel("patients", t) })

/** Sin traductor: etiquetas es-AR (respaldo). Con traductor, usar consultationsBack(t) y patientsBack(t). */
export const CONSULTATIONS_BACK: BackTarget = consultationsBack()
export const PATIENTS_BACK: BackTarget = patientsBack()

export function backTarget(
  raw: unknown,
  fallback: BackTarget = CONSULTATIONS_BACK,
  t?: Translator<"staffShell">,
): BackTarget {
  if (typeof raw !== "string" || raw.length > 512 || !raw.startsWith("/") || raw.startsWith("//") || /[\\\s]/.test(raw))
    return fallback
  const match = TARGETS.find(([pattern]) => pattern.test(raw))
  return match ? { href: raw, label: backLabel(match[1], t) } : fallback
}

export const withReturnTo = (href: string, returnTo: string) => `${href}?returnTo=${encodeURIComponent(returnTo)}`
