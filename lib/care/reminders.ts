import { z } from "zod"
import type { CareLocale } from "./assistance"
export const REMINDER_CONTRACT = "care-reminder.v1"
const id = z.string().uuid(), version = z.number().int().min(0).max(2147483646)
export const reminderTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)
export const reminderSelectionSchema = z.object({
  scheduleId: id, enabled: z.boolean(), times: z.array(reminderTime.nullable()).max(3), devices: z.array(id).max(5),
}).strict()
export const reminderCommandSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("account"), operationId: id, expectedVersion: version, enabled: z.boolean() }).strict(),
  z.object({ action: z.literal("patient"), operationId: id, expectedVersion: version, enabled: z.boolean() }).strict(),
  z.object({ action: z.literal("selection"), operationId: id, expectedVersion: version, reviewed: z.literal(true), selection: reminderSelectionSchema }).strict(),
  z.object({ action: z.literal("remove_device"), operationId: id, expectedVersion: version, deviceId: id }).strict(),
])
export type ReminderCommand = z.infer<typeof reminderCommandSchema>
export type ReminderSelection = z.infer<typeof reminderSelectionSchema>
// These are capability URLs. Neither validation errors nor logs may echo them.
export function allowedPushEndpoint(value: string): boolean {
  try {
    const u = new URL(value)
    if (u.protocol !== "https:" || u.port || u.username || u.password || u.hash || value.length > 2048) return false
    // Windows Push Notification Services (Microsoft Edge) keeps its capability in ?token=.
    if (/^[a-z0-9-]+\.notify\.windows\.com$/.test(u.hostname))
      return u.pathname === "/w/" && /^\?token=[A-Za-z0-9%_.=+/-]+$/.test(u.search)
    if (u.search) return false
    if (u.hostname === "fcm.googleapis.com") return /^\/(fcm\/send|wp)\/[A-Za-z0-9_:\-]+$/.test(u.pathname)
    // Chromium builds without Google API keys subscribe through the legacy GCM host.
    if (u.hostname === "jmt17.google.com") return /^\/fcm\/send\/[A-Za-z0-9_:\-]+$/.test(u.pathname)
    if (u.hostname === "updates.push.services.mozilla.com") return /^\/wpush\/v[12]\/[A-Za-z0-9_\-=]+$/.test(u.pathname)
    if (/^(?:[a-z0-9-]+\.)*push\.apple\.com$/.test(u.hostname)) return /^\/[A-Za-z0-9_\-/]+$/.test(u.pathname)
    return false
  } catch { return false }
}
export const pushSubscriptionSchema = z.object({
  endpoint: z.string().min(1).max(2048),
  expirationTime: z.number().nonnegative().nullable(),
  keys: z.object({ p256dh: z.string().regex(/^B[A-Za-z0-9_-]{86}$/), auth: z.string().regex(/^[A-Za-z0-9_-]{22}$/) }).strict(),
}).strict()
export const reminderRegisterSchema = z.object({
  operationId: id, consent: z.literal(true), name: z.string().trim().min(1).max(60), subscription: pushSubscriptionSchema,
}).strict()
export type ReminderRegister = z.infer<typeof reminderRegisterSchema>
export const reminderStates = {
  scheduled: "Programado", processing: "En procesamiento", accepted: "Aceptado por el servicio",
  temporary_failure: "Fallo temporal", permanent_failure: "Fallo definitivo", uncertain: "Resultado incierto",
  cancelled: "Cancelado", expired: "Vencido",
} as const
export const reminderReasons: Record<string, string> = {
  preference_changed: "Cambió tu preferencia", account_paused: "Avisos personales en pausa", patient_paused: "Avisos de este paciente en pausa",
  selection_disabled: "Organización desactivada", device_removed: "Dispositivo desvinculado", subscription_expired: "Suscripción vencida: volver a vincular",
  source_invalidated: "Fuente profesional retirada o reemplazada. Avisos detenidos; revisá la organización. No indica suspender el tratamiento.",
  access_revoked: "Acceso no disponible", instruction_closed: "La indicación o su organización cambiaron", occasion_cancelled: "Ocasión cancelada",
  result_recorded: "La ocasión tiene un resultado declarado", expired: "Pasó la ventana de quince minutos", quota: "Límite diario de avisos alcanzado",
  lease_lost: "El proceso se interrumpió; no se puede comprobar el envío", network_unknown: "No se pudo comprobar la respuesta del servicio",
  provider_temporary: "El servicio rechazó temporalmente el envío", provider_rejected: "El servicio rechazó el envío",
  invalid_response: "Respuesta del servicio no reconocida", calendar_anomaly: "Hora de aviso ambigua o inexistente por cambio de hora",
  before_activation: "El horario pasó antes de activar o reanudar", dispatch_disabled: "El despacho está deshabilitado",
}
export function reminderCopy(key: "guide" | "review" | "unavailable" | "saved" | "uncertain" | "denied", locale: CareLocale) {
  const vos = locale === "es-AR"
  const copy = {
    guide: vos ? "Elegí en qué dispositivos y para qué organizaciones querés recibir avisos. Revisá los horarios antes de confirmar." : "Elige en qué dispositivos y para qué organizaciones quieres recibir avisos. Revisa los horarios antes de confirmar.",
    review: vos ? "Revisá estos avisos personales. No cambian la pauta recibida ni registran cumplimiento." : "Revisa estos avisos personales. No cambian la pauta recibida ni registran cumplimiento.",
    unavailable: vos ? "Los avisos no están disponibles en este entorno. Podés seguir registrando el cuidado manualmente." : "Los avisos no están disponibles en este entorno. Puedes seguir registrando el cuidado manualmente.",
    saved: "Preferencia guardada. Los próximos avisos dependen de la vigencia de la ocasión, el dispositivo y el servicio.",
    uncertain: vos ? "No pudimos comprobar el resultado. Comprobá o reintentá el mismo pedido antes de cambiarlo." : "No pudimos comprobar el resultado. Comprueba o reintenta el mismo pedido antes de cambiarlo.",
    denied: vos ? "El navegador bloqueó las notificaciones. Revisá el permiso en sus ajustes; no volveremos a solicitarlo automáticamente." : "El navegador bloqueó las notificaciones. Revisa el permiso en sus ajustes; no volveremos a solicitarlo automáticamente.",
  }
  return copy[key]
}
export type ReminderDevice = { id: string; name: string; enabled: boolean; version: number; publicKey: string; updatedAt: string }
export type ReminderPreference = ReminderSelection & { id: string; version: number }
export type ReminderJob = { id: string; scheduleId: string; key: string; date: string; at: string; expiresAt: string; deviceId: string; state: keyof typeof reminderStates; reason: string | null; attempts: number; authorizedAt: string | null; acceptedAt: string | null; openedAt: string | null }
export type ReminderOverview = { now: string; ready: boolean; account: { enabled: boolean; version: number }; patient: { enabled: boolean; version: number }; devices: ReminderDevice[]; preferences: ReminderPreference[]; jobs: ReminderJob[]; next: string | null; currentDevice: string | null; publicKey: string | null; simulation: boolean }
export type ReminderPreview = { date: string; key: string; label: string; at: string | null; reason: string | null }[]
