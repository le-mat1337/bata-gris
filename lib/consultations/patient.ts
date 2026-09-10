import type { ConsultationPatient, NewConsultationPatientInput } from "./types"

/**
 * Helpers puros de la ficha administrativa del paciente (Sesión 12).
 *
 * Sin dependencias de UI ni de Supabase: se usan en el server (mappers/API),
 * en la UI (edad calculada) y en los schemas Zod (validación de fecha). No
 * loguean nada ni reciben PHI fuera de lo estrictamente necesario para calcular.
 */

/** Normaliza un string opcional: trim y `""` → null. */
export function normalizeEmptyString(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

/**
 * Construye el nombre completo desde nombre + apellido. Si no hay ninguno de
 * los dos, cae al `fallbackFullName` (compat con filas/legacy que solo traen
 * `fullName`). Devuelve null si no hay nada utilizable.
 */
export function buildFullName(
  firstName: string | null | undefined,
  lastName: string | null | undefined,
  fallbackFullName?: string | null,
): string | null {
  const first = normalizeEmptyString(firstName)
  const last = normalizeEmptyString(lastName)
  const composed = [first, last].filter((part): part is string => part !== null).join(" ").trim()
  if (composed.length > 0) return composed
  return normalizeEmptyString(fallbackFullName)
}

const BIRTH_DATE_RE = /^\d{4}-\d{2}-\d{2}$/

/**
 * Parseo estricto de una fecha de nacimiento `YYYY-MM-DD` a un Date UTC a
 * medianoche. Rechaza formatos distintos y fechas calendario inválidas
 * (p. ej. `2021-02-30`). Devuelve null si no es válida.
 */
function parseBirthDate(birthDate: string | Date): Date | null {
  if (birthDate instanceof Date) {
    return Number.isNaN(birthDate.getTime()) ? null : birthDate
  }
  if (typeof birthDate !== "string" || !BIRTH_DATE_RE.test(birthDate.trim())) return null
  const [year, month, day] = birthDate.trim().split("-").map((n) => Number.parseInt(n, 10))
  const date = new Date(Date.UTC(year, month - 1, day))
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null
  }
  return date
}

/**
 * Edad en años cumplidos desde la fecha de nacimiento. Devuelve null si la
 * fecha es inválida, futura, o si la edad resultante cae fuera de [0, 130].
 */
export function calculateAgeFromBirthDate(birthDate: string | Date, now: Date = new Date()): number | null {
  const date = parseBirthDate(birthDate)
  if (!date) return null

  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
  if (date.getTime() > today.getTime()) return null

  let age = today.getUTCFullYear() - date.getUTCFullYear()
  const beforeBirthday =
    today.getUTCMonth() < date.getUTCMonth() ||
    (today.getUTCMonth() === date.getUTCMonth() && today.getUTCDate() < date.getUTCDate())
  if (beforeBirthday) age -= 1

  if (age < 0 || age > 130) return null
  return age
}

/**
 * Valida que una fecha de nacimiento sea utilizable: formato correcto, fecha
 * calendario real, no futura y con edad calculada en [0, 130]. Usada por el
 * schema Zod del endpoint y por la UI.
 */
export function isValidBirthDate(birthDate: string): boolean {
  return parseBirthDate(birthDate) !== null && calculateAgeFromBirthDate(birthDate) !== null
}

/**
 * Edad a mostrar para un paciente: prioriza `birth_date` (fuente nueva) y cae a
 * la columna `age` legacy si no hay fecha o no es válida. Devuelve null si no
 * hay ninguna disponible.
 */
export function resolvePatientAge(
  birthDate: string | null | undefined,
  legacyAge: number | null | undefined,
): number | null {
  if (birthDate) {
    const fromBirth = calculateAgeFromBirthDate(birthDate)
    if (fromBirth != null) return fromBirth
  }
  return typeof legacyAge === "number" && legacyAge >= 0 && legacyAge <= 130 ? legacyAge : null
}

/** Campos editables; nombres legacy completos permanecen visibles sin dividirlos. */
export function patientToInput(patient: Omit<ConsultationPatient, "id"> | null): NewConsultationPatientInput {
  if (!patient) return {}
  return {
    firstName: patient.first_name ?? undefined,
    lastName: patient.last_name ?? undefined,
    fullName: !patient.first_name && !patient.last_name ? patient.full_name ?? undefined : undefined,
    dni: patient.dni ?? undefined,
    birthDate: patient.birth_date ?? undefined,
    gender: patient.gender ?? "unknown",
    nationality: patient.nationality ?? undefined,
    address: patient.address ?? undefined,
    locality: patient.locality ?? undefined,
    country: patient.country ?? undefined,
    postalCode: patient.postal_code ?? undefined,
    phone: patient.phone ?? undefined,
    email: patient.email ?? undefined,
    coverage: patient.coverage ?? undefined,
    coverageStatus: patient.coverage_status ?? "unknown",
    complementaryStudies: patient.complementary_studies ?? undefined,
  }
}
