import "server-only"

import { createAdminClient } from "@/lib/supabase/admin"

/**
 * Analytics de USO por profesional para el panel /admin (Sesión 15).
 *
 * ⚠️ BYPASEA RLS: usa createAdminClient() (service role). Por eso estas funciones
 * SOLO pueden invocarse DESPUÉS de requireAdmin() (la page lo hace). Nunca exponer
 * en una ruta pública ni llamarlas sin haber autorizado admin server-side.
 *
 * Privacidad (ver docs/SECURITY_AND_PRIVACY.md) — métricas AGREGADAS y NO clínicas:
 *   - Lee SOLO tres tablas y SOLO columnas técnicas/identidad profesional:
 *       · doctors                  → id, name, email, license_number, created_at
 *       · consultations            → columnas técnicas/estado/timing (lista abajo)
 *       · consultation_usage_events→ doctor_id, event_type, created_at
 *   - Columnas permitidas de consultations: doctor_id, status, input_mode,
 *     recording_duration_seconds, created_at, last_activity_at, ai_feedback_rating
 *     (solo el rating; ai_feedback_comment está PROHIBIDO — puede contener texto clínico).
 *   - NUNCA lee `clinical_summary`, `original/corrected_transcript`,
 *     `structured_data`, `ai_output`, `doctor_validated_output`, `validation_notes`,
 *     `follow_up_notes`, `interconsultation_notes`/`_specialty`, `ai_feedback_comment`.
 *   - NUNCA lee tablas de pacientes ni PII de paciente (DNI/teléfono/dirección/…).
 *   - NUNCA loguea filas, metadata ni PII: solo códigos de error.
 *   - La metadata de los eventos NO se lee (solo se cuentan por `event_type`).
 */

/** Filtros de fecha (ISO). `from` inclusive; `to` exclusivo. Ambos opcionales. */
export interface AdminUsageFilters {
  from?: string
  to?: string
}

/** Resumen global agregado (todas las cuentas, no clínico). */
export interface AdminUsageOverview {
  totalDoctors: number
  activeDoctors: number
  totalConsultations: number
  validatedConsultations: number
  totalRecordingDurationSeconds: number
  totalRecordingHours: number
  pdfDownloads: number
  lastActivityAt: string | null
}

/** Fila de uso por profesional (identidad profesional + agregados técnicos). */
export interface AdminDoctorUsageRow {
  doctorId: string
  doctorName: string
  doctorEmail: string
  licenseNumber: string
  doctorCreatedAt: string

  totalConsultations: number
  summarizedConsultations: number
  aiGeneratedConsultations: number
  validatedConsultations: number

  totalRecordingDurationSeconds: number
  totalRecordingHours: number
  averageRecordingDurationSeconds: number

  audioInputConsultations: number
  manualInputConsultations: number
  mixedInputConsultations: number
  unknownInputConsultations: number

  pdfDownloads: number
  followupUpdates: number
  aiFeedbackUseful: number
  aiFeedbackNotUseful: number

  lastActivityAt: string | null
  validationRate: number
}

// ── Filas crudas (solo columnas permitidas) ──────────────────────────────
interface DoctorRaw {
  id: string
  name: string
  email: string
  license_number: string
  created_at: string
}

interface ConsultationRaw {
  doctor_id: string
  status: string
  input_mode: string | null
  recording_duration_seconds: number | null
  created_at: string
  last_activity_at: string | null
  ai_feedback_rating: string | null
}

interface UsageEventRaw {
  doctor_id: string
  event_type: string
  created_at: string
}

/** Acumulador mutable por médico antes de derivar la fila final. */
interface DoctorAccumulator {
  totalConsultations: number
  summarizedConsultations: number
  aiGeneratedConsultations: number
  validatedConsultations: number
  totalRecordingDurationSeconds: number
  recordingCount: number
  audioInputConsultations: number
  manualInputConsultations: number
  mixedInputConsultations: number
  unknownInputConsultations: number
  pdfDownloads: number
  followupUpdates: number
  aiFeedbackUseful: number
  aiFeedbackNotUseful: number
  lastActivityAt: string | null
}

function emptyAccumulator(): DoctorAccumulator {
  return {
    totalConsultations: 0,
    summarizedConsultations: 0,
    aiGeneratedConsultations: 0,
    validatedConsultations: 0,
    totalRecordingDurationSeconds: 0,
    recordingCount: 0,
    audioInputConsultations: 0,
    manualInputConsultations: 0,
    mixedInputConsultations: 0,
    unknownInputConsultations: 0,
    pdfDownloads: 0,
    followupUpdates: 0,
    aiFeedbackUseful: 0,
    aiFeedbackNotUseful: 0,
    lastActivityAt: null,
  }
}

function maxIso(a: string | null, b: string | null): string | null {
  if (!a) return b
  if (!b) return a
  return a > b ? a : b
}

function toHours(seconds: number): number {
  return Math.round((seconds / 3600) * 100) / 100
}

/**
 * Devuelve una fila de uso por cada médico (incluye médicos sin actividad, con
 * todo en 0). Ordena por última actividad desc y, como desempate, por alta desc.
 *
 * SOLO usar detrás de requireAdmin(): bypasea RLS.
 */
export async function getAdminDoctorUsageRows(
  options: AdminUsageFilters = {},
): Promise<AdminDoctorUsageRow[]> {
  const supabase = createAdminClient()

  // doctors: identidad profesional (sin PII de paciente; el email/matrícula del
  // profesional sí es identidad de la cuenta, no dato clínico).
  const { data: doctorsData, error: doctorsError } = await supabase
    .from("doctors")
    .select("id, name, email, license_number, created_at")

  if (doctorsError) {
    console.error("[admin/usage-analytics] doctors fetch failed", { code: doctorsError.code })
    return []
  }
  const doctors = (doctorsData ?? []) as DoctorRaw[]

  // consultations: solo columnas técnicas/estado/timing permitidas. Filtro por
  // created_at según el rango.
  let consultationsQuery = supabase
    .from("consultations")
    .select("doctor_id, status, input_mode, recording_duration_seconds, created_at, last_activity_at, ai_feedback_rating")
  if (options.from) consultationsQuery = consultationsQuery.gte("created_at", options.from)
  if (options.to) consultationsQuery = consultationsQuery.lt("created_at", options.to)
  const { data: consultationsData, error: consultationsError } = await consultationsQuery
  if (consultationsError) {
    console.error("[admin/usage-analytics] consultations fetch failed", { code: consultationsError.code })
  }
  const consultations = (consultationsData ?? []) as ConsultationRaw[]

  // usage_events: solo doctor_id, tipo y fecha (la metadata NO se lee). Filtro por
  // created_at del evento según el rango.
  let eventsQuery = supabase
    .from("consultation_usage_events")
    .select("doctor_id, event_type, created_at")
  if (options.from) eventsQuery = eventsQuery.gte("created_at", options.from)
  if (options.to) eventsQuery = eventsQuery.lt("created_at", options.to)
  const { data: eventsData, error: eventsError } = await eventsQuery
  if (eventsError) {
    console.error("[admin/usage-analytics] usage events fetch failed", { code: eventsError.code })
  }
  const events = (eventsData ?? []) as UsageEventRaw[]

  const acc = new Map<string, DoctorAccumulator>()
  for (const doc of doctors) {
    acc.set(doc.id, emptyAccumulator())
  }

  for (const row of consultations) {
    const a = acc.get(row.doctor_id)
    if (!a) continue // consulta de un médico inexistente: se ignora

    a.totalConsultations += 1

    // Flujo lineal: un estado avanzado implica los previos (conteo acumulado).
    if (row.status === "summarized" || row.status === "ai_generated" || row.status === "validated") {
      a.summarizedConsultations += 1
    }
    if (row.status === "ai_generated" || row.status === "validated") {
      a.aiGeneratedConsultations += 1
    }
    if (row.status === "validated") {
      a.validatedConsultations += 1
    }

    const duration = typeof row.recording_duration_seconds === "number" ? row.recording_duration_seconds : 0
    if (duration > 0) {
      a.totalRecordingDurationSeconds += duration
      a.recordingCount += 1
    }

    // Modalidad: cada consulta cae en EXACTAMENTE un bucket (a diferencia del
    // resumen del médico, acá audio/manual/mixed/unknown son disjuntos).
    switch (row.input_mode) {
      case "audio":
        a.audioInputConsultations += 1
        break
      case "manual":
        a.manualInputConsultations += 1
        break
      case "mixed":
        a.mixedInputConsultations += 1
        break
      default:
        a.unknownInputConsultations += 1
    }

    // Feedback IA (Sesión 18): SOLO el rating; el comentario nunca se lee acá.
    if (row.ai_feedback_rating === "useful") a.aiFeedbackUseful += 1
    else if (row.ai_feedback_rating === "not_useful") a.aiFeedbackNotUseful += 1

    a.lastActivityAt = maxIso(a.lastActivityAt, row.last_activity_at)
  }

  for (const ev of events) {
    const a = acc.get(ev.doctor_id)
    if (!a) continue

    if (ev.event_type === "final_report_downloaded") {
      a.pdfDownloads += 1
    } else if (ev.event_type === "followup_updated") {
      a.followupUpdates += 1
    }

    a.lastActivityAt = maxIso(a.lastActivityAt, ev.created_at)
  }

  const rows: AdminDoctorUsageRow[] = doctors.map((doc) => {
    const a = acc.get(doc.id) ?? emptyAccumulator()
    return {
      doctorId: doc.id,
      doctorName: doc.name,
      doctorEmail: doc.email,
      licenseNumber: doc.license_number,
      doctorCreatedAt: doc.created_at,

      totalConsultations: a.totalConsultations,
      summarizedConsultations: a.summarizedConsultations,
      aiGeneratedConsultations: a.aiGeneratedConsultations,
      validatedConsultations: a.validatedConsultations,

      totalRecordingDurationSeconds: a.totalRecordingDurationSeconds,
      totalRecordingHours: toHours(a.totalRecordingDurationSeconds),
      averageRecordingDurationSeconds:
        a.recordingCount > 0 ? Math.round(a.totalRecordingDurationSeconds / a.recordingCount) : 0,

      audioInputConsultations: a.audioInputConsultations,
      manualInputConsultations: a.manualInputConsultations,
      mixedInputConsultations: a.mixedInputConsultations,
      unknownInputConsultations: a.unknownInputConsultations,

      pdfDownloads: a.pdfDownloads,
      followupUpdates: a.followupUpdates,
      aiFeedbackUseful: a.aiFeedbackUseful,
      aiFeedbackNotUseful: a.aiFeedbackNotUseful,

      lastActivityAt: a.lastActivityAt,
      validationRate:
        a.totalConsultations > 0
          ? Math.round((a.validatedConsultations / a.totalConsultations) * 100) / 100
          : 0,
    }
  })

  rows.sort((x, y) => {
    // Última actividad desc (los sin actividad al final), luego alta desc.
    if (x.lastActivityAt !== y.lastActivityAt) {
      if (!x.lastActivityAt) return 1
      if (!y.lastActivityAt) return -1
      return x.lastActivityAt > y.lastActivityAt ? -1 : 1
    }
    return x.doctorCreatedAt > y.doctorCreatedAt ? -1 : 1
  })

  return rows
}

/** Deriva el resumen global a partir de las filas por médico (función pura). */
export function summarizeUsageOverview(rows: AdminDoctorUsageRow[]): AdminUsageOverview {
  const overview: AdminUsageOverview = {
    totalDoctors: rows.length,
    activeDoctors: 0,
    totalConsultations: 0,
    validatedConsultations: 0,
    totalRecordingDurationSeconds: 0,
    totalRecordingHours: 0,
    pdfDownloads: 0,
    lastActivityAt: null,
  }

  for (const row of rows) {
    // "Activo" = tuvo al menos una consulta en el rango.
    if (row.totalConsultations > 0) overview.activeDoctors += 1
    overview.totalConsultations += row.totalConsultations
    overview.validatedConsultations += row.validatedConsultations
    overview.totalRecordingDurationSeconds += row.totalRecordingDurationSeconds
    overview.pdfDownloads += row.pdfDownloads
    overview.lastActivityAt = maxIso(overview.lastActivityAt, row.lastActivityAt)
  }

  overview.totalRecordingHours = toHours(overview.totalRecordingDurationSeconds)
  return overview
}

/**
 * Resumen global agregado. SOLO usar detrás de requireAdmin(): bypasea RLS.
 * Conveniencia: si ya tenés las filas, usá summarizeUsageOverview(rows) y evitás
 * una segunda lectura.
 */
export async function getAdminUsageOverview(
  options: AdminUsageFilters = {},
): Promise<AdminUsageOverview> {
  const rows = await getAdminDoctorUsageRows(options)
  return summarizeUsageOverview(rows)
}
