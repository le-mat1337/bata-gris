import type { createClient } from "@/lib/supabase/server"
import type { DoctorUsageDailyPoint, DoctorUsageSummary } from "@/lib/metrics/types"

/**
 * Queries agregadas de uso (Sesión 14) — SERVER-SIDE, reutilizables.
 *
 * Diseño:
 * - Operan con el cliente de SESIÓN del médico (anon key + RLS). La RLS de
 *   `consultations` y `consultation_usage_events` ya acota los resultados al
 *   médico autenticado: por eso estos helpers NO reciben `doctorId` y NO usan
 *   service role. Una consulta ajena jamás entra en el agregado.
 * - Solo leen columnas técnicas/estado: nunca `clinical_summary`, `ai_output`
 *   ni `doctor_validated_output`. Los agregados se calculan sin abrir historias.
 * - Pensados para que el futuro panel admin reaproveche la MISMA forma de
 *   agregado (por `doctor_id`) detrás de `requireAdmin()`, sin leer contenido
 *   clínico. Esa apertura admin es de otra sesión; acá no se implementa.
 */

/** Cliente Supabase de sesión (server-side, ligado a RLS). */
type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>

const EMPTY_SUMMARY: DoctorUsageSummary = {
  totalConsultations: 0,
  summarizedConsultations: 0,
  aiGeneratedConsultations: 0,
  validatedConsultations: 0,
  totalRecordingDurationSeconds: 0,
  totalRecordingHours: 0,
  averageRecordingDurationSeconds: 0,
  lastActivityAt: null,
  pdfDownloads: 0,
  manualInputConsultations: 0,
  audioInputConsultations: 0,
}

interface ConsultationMetricsRow {
  status: string
  input_mode: string | null
  recording_duration_seconds: number | null
  last_activity_at: string | null
}

/**
 * Resumen agregado de uso del médico (RLS-bound). Solo metadata técnica/estados;
 * sin contenido clínico. Si algo falla, loguea el código y devuelve el resumen
 * vacío (no rompe el caller).
 */
export async function getDoctorUsageSummary(
  supabase: SupabaseServerClient,
  options: { throwOnError?: boolean } = {},
): Promise<DoctorUsageSummary> {
  const { data, error } = await supabase
    .from("consultations")
    .select("status, input_mode, recording_duration_seconds, last_activity_at")
  if (error) {
    console.error("[metrics/queries] consultations summary failed", { code: error.code })
    if (options.throwOnError) throw new Error("No se pudieron cargar las métricas")
    return { ...EMPTY_SUMMARY }
  }

  const rows = (data ?? []) as ConsultationMetricsRow[]

  const summary: DoctorUsageSummary = { ...EMPTY_SUMMARY }
  let recordingCount = 0
  for (const row of rows) {
    summary.totalConsultations += 1

    // El flujo es lineal (draft → summarized → ai_generated → validated): un
    // estado "más avanzado" implica haber pasado por los previos. Se cuentan de
    // forma acumulada para "consultas que alcanzaron al menos este estado".
    if (row.status === "summarized" || row.status === "ai_generated" || row.status === "validated") {
      summary.summarizedConsultations += 1
    }
    if (row.status === "ai_generated" || row.status === "validated") {
      summary.aiGeneratedConsultations += 1
    }
    if (row.status === "validated") {
      summary.validatedConsultations += 1
    }

    const duration = typeof row.recording_duration_seconds === "number" ? row.recording_duration_seconds : 0
    if (duration > 0) {
      summary.totalRecordingDurationSeconds += duration
      recordingCount += 1
    }

    // "mixed" cuenta como uso de audio y de manual a la vez (combinó ambas).
    if (row.input_mode === "audio" || row.input_mode === "mixed") {
      summary.audioInputConsultations += 1
    }
    if (row.input_mode === "manual" || row.input_mode === "mixed") {
      summary.manualInputConsultations += 1
    }

    if (
      row.last_activity_at &&
      (summary.lastActivityAt === null || row.last_activity_at > summary.lastActivityAt)
    ) {
      summary.lastActivityAt = row.last_activity_at
    }
  }

  summary.totalRecordingHours = Math.round((summary.totalRecordingDurationSeconds / 3600) * 100) / 100
  summary.averageRecordingDurationSeconds =
    recordingCount > 0 ? Math.round(summary.totalRecordingDurationSeconds / recordingCount) : 0

  // Descargas de PDF: conteo de eventos (RLS-bound), sin traer filas.
  const { count, error: eventsError } = await supabase
    .from("consultation_usage_events")
    .select("id", { count: "exact", head: true })
    .eq("event_type", "final_report_downloaded")
  if (eventsError) {
    console.error("[metrics/queries] pdf downloads count failed", { code: eventsError.code })
    if (options.throwOnError) throw new Error("No se pudieron cargar las métricas")
  } else {
    summary.pdfDownloads = count ?? 0
  }

  return summary
}

/** Alias semántico: agregados del médico AUTENTICADO (la RLS ya lo acota). */
export async function getCurrentDoctorUsageSummary(
  supabase: SupabaseServerClient,
): Promise<DoctorUsageSummary> {
  return getDoctorUsageSummary(supabase)
}

/**
 * Serie diaria de consultas creadas en los últimos `days` días (UTC), RLS-bound.
 * Devuelve un punto por día con actividad (no rellena días vacíos). Solo cuenta;
 * sin contenido clínico. Base para gráficos de tendencia futuros.
 */
export async function getDoctorUsageDailySeries(
  supabase: SupabaseServerClient,
  options: { days?: number; throwOnError?: boolean } = {},
): Promise<DoctorUsageDailyPoint[]> {
  const days = options.days && options.days > 0 ? Math.min(options.days, 365) : 30
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString()

  const { data, error } = await supabase
    .from("consultations")
    .select("created_at")
    .gte("created_at", since)
    .order("created_at", { ascending: true })
  if (error) {
    console.error("[metrics/queries] daily series failed", { code: error.code })
    if (options.throwOnError) throw new Error("No se pudieron cargar las métricas")
    return []
  }

  const counts = new Map<string, number>()
  for (const row of (data ?? []) as { created_at: string }[]) {
    const day = row.created_at.slice(0, 10) // YYYY-MM-DD (UTC)
    counts.set(day, (counts.get(day) ?? 0) + 1)
  }

  return [...counts.entries()].map(([date, consultationsCreated]) => ({ date, consultationsCreated }))
}
