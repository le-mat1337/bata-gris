import { readMetricRows } from "@/lib/metrics/read-rows"
import type { createClient } from "@/lib/supabase/server"
import type { DoctorUsageDailyPoint, DoctorUsageSummary } from "@/lib/metrics/types"
import { getDoctorUsageDailySeries, getDoctorUsageSummary } from "@/lib/metrics/queries"

/**
 * Agregados del dashboard del médico autenticado (Sesión 16) — SERVER-SIDE.
 *
 * Devuelve CÓDIGOS (modalidad, estado, género, tramo de edad), no textos: la pantalla los muestra con
 * staffShell.dashboard.* en su idioma (ADR-042).
 *
 * Reglas (ver docs/SECURITY_AND_PRIVACY.md):
 * - Operan con el cliente de SESIÓN (anon key + cookies + RLS). La RLS acota
 *   `consultations` y `patients` al médico autenticado: por eso NO reciben
 *   `doctorId` y NO usan service role. Datos de otro médico jamás entran.
 * - Solo leen columnas técnicas/estado y campos MÍNIMOS agregables del paciente
 *   (género, fecha de nacimiento/edad). NUNCA `clinical_summary`, `ai_output`,
 *   `doctor_validated_output`, ni nombre/DNI/email/teléfono/dirección.
 * - Producen SOLO agregados (conteos por bucket). Nunca filas individuales de
 *   paciente. Si una query falla, loguea solo el código y lanza un error genérico.
 */

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>

/** Bucket disjunto de modalidad de carga (código: staffShell.dashboard.inputModes.*). */
export interface InputModeDistributionPoint {
  inputMode: InputMode
  count: number
}

/** Bucket disjunto de estado actual de la consulta (código: staffShell.dashboard.statuses.*). */
export interface StatusDistributionPoint {
  status: string
  count: number
}

/** Bucket de género (código: staffShell.dashboard.genders.*; nunca el valor crudo del enum). */
export interface GenderDistributionPoint {
  gender: Gender
  count: number
}

/** Bucket de edad («No informada» se muestra con staffShell.dashboard.ageUnknown). */
export interface AgeDistributionPoint {
  bucket: string
  count: number
}

/** Objeto agregado completo que consume la home del médico. */
export interface DoctorDashboardData {
  usageSummary: DoctorUsageSummary
  dailySeries: DoctorUsageDailyPoint[]
  statusDistribution: StatusDistributionPoint[]
  inputModeDistribution: InputModeDistributionPoint[]
  genderDistribution: GenderDistributionPoint[]
  ageDistribution: AgeDistributionPoint[]
}

// ── Modalidad de carga (buckets disjuntos, orden estable) ──────────────────
const INPUT_MODE_ORDER = ["audio", "manual", "mixed", "unknown"] as const
export type InputMode = (typeof INPUT_MODE_ORDER)[number]
const isInputMode = (value: string): value is InputMode => (INPUT_MODE_ORDER as readonly string[]).includes(value)

// ── Estado actual de la consulta (buckets disjuntos, orden de flujo) ───────
const STATUS_ORDER = ["draft", "validated"] as const

// ── Género (código cerrado; un valor desconocido cae en "unknown") ─────────
const GENDER_ORDER = ["female", "male", "non_binary", "other", "unknown"] as const
export type Gender = (typeof GENDER_ORDER)[number]
const isGender = (value: string): value is Gender => (GENDER_ORDER as readonly string[]).includes(value)

// ── Edad (buckets fijos; orden de presentación) ────────────────────────────
// «No informada» es la clave interna del tramo sin edad (se conserva); se traduce solo al mostrar.
const UNKNOWN_AGE = "No informada" // i18n-ignore: clave interna del tramo, no texto de pantalla
const AGE_BUCKETS = ["0-17", "18-29", "30-44", "45-59", "60-74", "75+", UNKNOWN_AGE] as const

interface ConsultationDistributionRow {
  status: string
  input_mode: string | null
}

interface PatientDistributionRow {
  gender: string | null
  birth_date: string | null
  age: number | null
}

/**
 * Distribuciones por estado y modalidad de carga (RLS-bound). Lee la tabla
 * `consultations` UNA sola vez, solo `status` e `input_mode`: sin contenido
 * clínico. Devuelve buckets disjuntos en orden estable; los buckets en cero se
 * incluyen para que los gráficos rendericen consistentes.
 */
async function getConsultationDistributions(supabase: SupabaseServerClient): Promise<{
  statusDistribution: StatusDistributionPoint[]
  inputModeDistribution: InputModeDistributionPoint[]
}> {
  const rows = await readMetricRows<ConsultationDistributionRow>(
    supabase,
    "consultations",
    "status, input_mode",
  )

  const statusCounts = new Map<string, number>()
  const inputModeCounts = new Map<InputMode, number>()
  for (const row of rows) {
    statusCounts.set(row.status, (statusCounts.get(row.status) ?? 0) + 1)
    const mode: InputMode = row.input_mode && isInputMode(row.input_mode) ? row.input_mode : "unknown"
    inputModeCounts.set(mode, (inputModeCounts.get(mode) ?? 0) + 1)
  }

  // Estado: orden de flujo; agrega "transcribed" legacy al final solo si existe.
  const statusKeys: string[] = [...STATUS_ORDER]
  const statusDistribution: StatusDistributionPoint[] = statusKeys.map((status) => ({
    status,
    count: statusCounts.get(status) ?? 0,
  }))

  const inputModeDistribution: InputModeDistributionPoint[] = INPUT_MODE_ORDER.map((inputMode) => ({
    inputMode,
    count: inputModeCounts.get(inputMode) ?? 0,
  }))

  return { statusDistribution, inputModeDistribution }
}

/** Calcula la edad en años a partir de una fecha de nacimiento ISO (UTC-safe). */
function ageFromBirthDate(birthDate: string): number | null {
  const birth = new Date(birthDate)
  if (Number.isNaN(birth.getTime())) return null
  const now = new Date()
  let age = now.getUTCFullYear() - birth.getUTCFullYear()
  const monthDiff = now.getUTCMonth() - birth.getUTCMonth()
  if (monthDiff < 0 || (monthDiff === 0 && now.getUTCDate() < birth.getUTCDate())) {
    age -= 1
  }
  return age >= 0 && age <= 130 ? age : null
}

/** Asigna una edad numérica a su bucket de presentación. */
function ageToBucket(age: number): string {
  if (age <= 17) return "0-17"
  if (age <= 29) return "18-29"
  if (age <= 44) return "30-44"
  if (age <= 59) return "45-59"
  if (age <= 74) return "60-74"
  return "75+"
}

/**
 * Distribuciones por género y edad de los pacientes PROPIOS (RLS-bound). Lee
 * `patients` solo en `gender`, `birth_date` y `age` (legacy): nunca nombre, DNI,
 * contacto ni dirección. Devuelve SOLO agregados por bucket (jamás pacientes
 * individuales). Edad: prioriza `birth_date`; si no, `age` legacy; si ninguno,
 * "No informada".
 */
async function getPatientDistributions(supabase: SupabaseServerClient): Promise<{
  genderDistribution: GenderDistributionPoint[]
  ageDistribution: AgeDistributionPoint[]
}> {
  const rows = await readMetricRows<PatientDistributionRow>(supabase, "patients", "gender, birth_date, age")

  const genderCounts = new Map<Gender, number>()
  const ageCounts = new Map<string, number>()
  for (const row of rows) {
    const gender: Gender = row.gender && isGender(row.gender) ? row.gender : "unknown"
    genderCounts.set(gender, (genderCounts.get(gender) ?? 0) + 1)

    let age: number | null = null
    if (row.birth_date) age = ageFromBirthDate(row.birth_date)
    if (age === null && typeof row.age === "number") age = row.age
    const bucket = age === null ? UNKNOWN_AGE : ageToBucket(age)
    ageCounts.set(bucket, (ageCounts.get(bucket) ?? 0) + 1)
  }

  const genderDistribution: GenderDistributionPoint[] = GENDER_ORDER.map((gender) => ({
    gender,
    count: genderCounts.get(gender) ?? 0,
  }))

  const ageDistribution: AgeDistributionPoint[] = AGE_BUCKETS.map((bucket) => ({
    bucket,
    count: ageCounts.get(bucket) ?? 0,
  }))

  return { genderDistribution, ageDistribution }
}

/**
 * Reúne TODOS los agregados del dashboard del médico autenticado en paralelo.
 * Reutiliza la capa de métricas de la Sesión 14 (resumen + serie diaria) y suma
 * distribuciones por estado/modalidad (consultas) y género/edad (pacientes).
 * Todo RLS-bound, sin contenido clínico ni PII de paciente.
 */
export async function getDoctorDashboardData(supabase: SupabaseServerClient): Promise<DoctorDashboardData> {
  const [usageSummary, dailySeries, consultationDistributions, patientDistributions] = await Promise.all([
    getDoctorUsageSummary(supabase),
    getDoctorUsageDailySeries(supabase, { days: 30, throwOnError: true }),
    getConsultationDistributions(supabase),
    getPatientDistributions(supabase),
  ])

  return {
    usageSummary,
    dailySeries,
    statusDistribution: consultationDistributions.statusDistribution,
    inputModeDistribution: consultationDistributions.inputModeDistribution,
    genderDistribution: patientDistributions.genderDistribution,
    ageDistribution: patientDistributions.ageDistribution,
  }
}
