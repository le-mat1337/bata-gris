import { z } from "zod"
import { careVariant, type CareLocale } from "./assistance"
import type { Translator } from "@/lib/i18n/types"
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
// Estados y motivos son códigos de la base (ADR-042): se muestran con careReminders.states/reasons en el idioma de quien
// mira. Ningún estado dice «entregado», «leído» ni «mostrado».
export const REMINDER_STATES = ["scheduled", "processing", "accepted", "temporary_failure", "permanent_failure", "uncertain", "cancelled", "expired"] as const
export type ReminderState = (typeof REMINDER_STATES)[number]
export const isReminderState = (value: unknown): value is ReminderState => (REMINDER_STATES as readonly unknown[]).includes(value)
export const REMINDER_REASONS = [
  "preference_changed", "account_paused", "patient_paused", "selection_disabled", "device_removed", "subscription_expired",
  "source_invalidated", "access_revoked", "instruction_closed", "occasion_cancelled", "result_recorded", "expired", "quota",
  "lease_lost", "network_unknown", "provider_temporary", "provider_rejected", "invalid_response", "calendar_anomaly",
  "before_activation", "dispatch_disabled",
] as const
export type ReminderReason = (typeof REMINDER_REASONS)[number]
export const isReminderReason = (value: unknown): value is ReminderReason => (REMINDER_REASONS as readonly unknown[]).includes(value)
export type RemindersT = Translator<"careReminders">
export type ReminderCopyKey = "guide" | "review" | "unavailable" | "saved" | "uncertain" | "denied"
// Con variante vos/tú en español (solo es-AR la usa); en inglés el mismo texto para todos.
export function reminderCopy(key: ReminderCopyKey, locale: CareLocale, t: RemindersT) {
  return t(`copy.${key}`, { variant: careVariant(locale) })
}
export type ReminderDevice = { id: string; name: string; enabled: boolean; version: number; publicKey: string; updatedAt: string }
export type ReminderPreference = ReminderSelection & { id: string; version: number }
export type ReminderJob = { id: string; scheduleId: string; key: string; date: string; at: string; expiresAt: string; deviceId: string; state: ReminderState; reason: string | null; attempts: number; authorizedAt: string | null; acceptedAt: string | null; openedAt: string | null }
export type ReminderOverview = { now: string; ready: boolean; account: { enabled: boolean; version: number }; patient: { enabled: boolean; version: number }; devices: ReminderDevice[]; preferences: ReminderPreference[]; jobs: ReminderJob[]; next: string | null; currentDevice: string | null; publicKey: string | null; simulation: boolean }
export type ReminderPreview = { date: string; key: string; label: string; at: string | null; reason: string | null }[]
