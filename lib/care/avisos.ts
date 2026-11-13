// C2b (minuta UX del 29/10, ADR-041): avisos de la cuenta, sobre el canal de CU-06. «Tenés N cosas para hoy» a la hora
// elegida y el recordatorio del check-in semanal. Son de la cuidadora, no de una persona cuidada: una preferencia por
// cuenta, con los dispositivos de CU-06.
import { z } from "zod"
import { REMINDER_REASONS, type ReminderState } from "./reminders"

export const HORA_RE = /^([01]\d|2[0-3]):[0-5]\d$/
export const AVISO_DEFECTO = { diaHora: "08:00", semanaDia: 0, semanaHora: "20:00" }
const id = z.string().uuid(), version = z.number().int().min(0).max(2147483646), hora = z.string().regex(HORA_RE)

export const noticePreferencesSchema = z.object({
  dia: z.boolean(),
  diaHora: hora,
  semana: z.boolean(),
  semanaDia: z.number().int().min(0).max(6),
  semanaHora: hora,
  zona: z.string().min(1).max(64),
  devices: z.array(id).max(5).refine((xs) => new Set(xs).size === xs.length),
}).strict()
export const noticeCommandSchema = z.discriminatedUnion("action", [
  noticePreferencesSchema.extend({ action: z.literal("preferences"), operationId: id, expectedVersion: version }).strict(),
  z.object({ action: z.literal("account"), operationId: id, expectedVersion: version, enabled: z.boolean() }).strict(),
  z.object({ action: z.literal("remove_device"), operationId: id, expectedVersion: version, deviceId: id }).strict(),
])
export type NoticePreferences = z.infer<typeof noticePreferencesSchema>
export type NoticeCommand = z.infer<typeof noticeCommandSchema>
export type NoticeKind = "dia" | "semana"
export type NoticeJob = { id: string; kind: NoticeKind; day: string; at: string; deviceId: string; state: ReminderState; reason: string | null }
export type NoticeOverview = {
  ready: boolean
  publicKey: string | null
  simulation: boolean
  currentDevice: string | null
  account: { enabled: boolean; version: number }
  preferences: (NoticePreferences & { version: number }) | null
  devices: { id: string; name: string; enabled: boolean; version: number }[]
  jobs: NoticeJob[]
}
// Motivos de un aviso de la cuenta: los de CU-06 y tres propios. Se muestran con careReminders.reasons.
export const NOTICE_REASONS = [...REMINDER_REASONS, "nothing_today", "already_done", "account_unavailable"] as const
export type NoticeReason = (typeof NOTICE_REASONS)[number]
export const isNoticeReason = (value: unknown): value is NoticeReason => (NOTICE_REASONS as readonly unknown[]).includes(value)
