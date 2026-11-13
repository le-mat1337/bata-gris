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
import { spanishText, type PatientsT } from "./text"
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
/** Edad para mostrar: años, meses o días desde la fecha de nacimiento, o la edad registrada en una ficha anterior. */
export type AgeValue = { unit: "years" | "months" | "days" | "recorded"; count: number }
/** El día del dispositivo se convierte a calendario UTC para reutilizar la política 0–130 años. Sin edad conocida, null. */
export function patientAgeValue(p: Pick<DirectoryPatient, "birth_date" | "age">, day: string): AgeValue | null {
  if (p.birth_date) {
    const today = new Date(day + "T00:00:00Z")
    const years = calculateAgeFromBirthDate(p.birth_date, today)
    if (years === null) return null
    if (years >= 2) return { unit: "years", count: years }
    const birth = new Date(p.birth_date + "T00:00:00Z")
    const months =
      (today.getUTCFullYear() - birth.getUTCFullYear()) * 12 +
      today.getUTCMonth() -
      birth.getUTCMonth() -
      (today.getUTCDate() < birth.getUTCDate() ? 1 : 0)
    if (months > 0) return { unit: "months", count: months }
    return { unit: "days", count: Math.floor((today.getTime() - birth.getTime()) / 86400000) }
  }
  return typeof p.age === "number" && p.age >= 0 && p.age <= 130 ? { unit: "recorded", count: p.age } : null
}
export function ageText(value: AgeValue | null, t: PatientsT = spanishText().t) {
  return value ? t(`age.${value.unit}`, { count: value.count }) : t("age.unknown")
}
/** «43 años», «8 meses», «5 días», «43 años (registrada)» o «No informada». */
export function patientAge(p: Pick<DirectoryPatient, "birth_date" | "age">, day: string, t: PatientsT = spanishText().t) {
  return ageText(patientAgeValue(p, day), t)
}
export function patientCoverage(p: Pick<DirectoryPatient, "coverage" | "coverage_status">, t: PatientsT = spanishText().t) {
  if (p.coverage_status === "without_coverage") return t("coverage.status.without_coverage")
  return (
    p.coverage?.trim() ||
    (p.coverage_status === "with_coverage" ? t("coverage.unnamed") : t("coverage.status.unknown"))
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
