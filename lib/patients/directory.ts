import { calculateAgeFromBirthDate } from "@/lib/consultations/patient"
import type { ConsultationStatus } from "@/lib/consultations/types"
export type DirectoryCursor = {
  id: string
  date: string | null
  name: string | null
}
export type BriefConsultation = {
  id: string
  status: ConsultationStatus
  created_at: string
  follow_up_date?: string
}
import type { ExtendedPatient } from "./presentation"
export type DirectoryPatient = ExtendedPatient & {
  id: string
  full_name: string | null
  dni: string | null
  birth_date: string | null
  age: number | null
  coverage: string | null
  coverage_status: string | null
  pending_count: number
  latest: BriefConsultation | null
  phone?: string | null
  locality?: string | null
  email?: string | null
}
/** El día del dispositivo se convierte a calendario UTC para reutilizar la política 0–130 años. */
export function patientAge(p: Pick<DirectoryPatient, "birth_date" | "age">, day: string) {
  if (p.birth_date) {
    const today = new Date(day + "T00:00:00Z")
    const years = calculateAgeFromBirthDate(p.birth_date, today)
    if (years === null) return "No informada"
    if (years >= 2) return `${years} años`
    const birth = new Date(p.birth_date + "T00:00:00Z")
    const months =
      (today.getUTCFullYear() - birth.getUTCFullYear()) * 12 +
      today.getUTCMonth() -
      birth.getUTCMonth() -
      (today.getUTCDate() < birth.getUTCDate() ? 1 : 0)
    if (months > 0) return `${months} ${months === 1 ? "mes" : "meses"}`
    const days = Math.floor((today.getTime() - birth.getTime()) / 86400000)
    return `${days} ${days === 1 ? "día" : "días"}`
  }
  return typeof p.age === "number" && p.age >= 0 && p.age <= 130
    ? `${p.age} años (registrada)`
    : "No informada"
}
export function patientCoverage(p: Pick<DirectoryPatient, "coverage" | "coverage_status">) {
  if (p.coverage_status === "without_coverage") return "Sin cobertura"
  return (
    p.coverage?.trim() ||
    (p.coverage_status === "with_coverage" ? "Con cobertura · sin nombre" : "No informada")
  )
}
export function initials(name: string | null) {
  return (
    name
      ?.trim()
      .split(/\s+/)
      .filter(Boolean)
      .filter((_, i, a) => i === 0 || i === a.length - 1)
      .map((s) => s[0])
      .join("")
      .toUpperCase() || "—"
  )
}
