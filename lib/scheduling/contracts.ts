import { z } from "zod"
import { isCalendarDay } from "@/lib/home/dates"
import type { MessageKey } from "@/lib/i18n/server"
// Los mensajes de validación son claves de messages/* (ADR-042): la ruta los traduce con el idioma del pedido y
// la pantalla de horarios, con el de la pantalla.
const id = z.string().uuid()
const day = z.string().refine(isCalendarDay, "schedule.validation.invalidDate")
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)
const version = z.number().int().nonnegative()
const minutes = z.number().int().min(5).max(480)
const reason = z.string().trim().max(300).default("")
const base = { id, version }
export const weeklyHoursDataSchema = z.object({
  id,
  doctorId: id,
  mode: z.enum(["unrestricted", "weekly"]),
  expectedRules: z.array(z.object({ id, version }).strict()),
  intervals: z.array(z.object({ weekday: z.number().int().min(0).max(6), from: time, until: time }).strict()).max(56),
}).strict().superRefine((data, ctx) => {
  if (data.mode === "weekly" && !data.intervals.length)
    ctx.addIssue({ code: "custom", message: "schedule.validation.weeklyNeedsDay" })
  if (data.mode === "unrestricted" && data.intervals.length)
    ctx.addIssue({ code: "custom", message: "schedule.validation.unrestrictedNoHours" })
  data.intervals.forEach((a, i) => {
    if (a.from >= a.until) ctx.addIssue({ code: "custom", message: "schedule.validation.endAfterStart", path: ["intervals", i] })
    if (data.intervals.some((b, j) => j < i && a.weekday === b.weekday && a.from < b.until && a.until > b.from))
      ctx.addIssue({ code: "custom", message: "schedule.validation.overlap", path: ["intervals", i] })
  })
})
export const scheduleCommandSchema = z
  .object({
    operationId: id,
    kind: z.enum([
      "appointment",
      "walk_in",
      "status",
      "rule",
      "exception",
      "remove_rule",
      "remove_exception",
      "duration",
      "weekly_hours",
      "request",
      "request_status",
    ]),
    data: z.record(z.unknown()),
  })
  .strict()
  .superRefine((value, ctx) => {
    const booking = z
      .object({
        ...base,
        doctorId: id,
        patientId: id,
        start: z.string().datetime({ offset: true }).optional(),
        localStart: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)
          .optional(),
        minutes,
        room: z.string().max(120).default(""),
        overbook: z.boolean().default(false),
        reason,
        sourceConsultationId: id.optional(),
        requestId: id.optional(),
        requestVersion: version.optional(),
      })
      .strict()
      .refine((v) => !!v.start !== !!v.localStart, "schedule.validation.chooseTime")
      .refine((v) => !v.requestId || v.requestVersion !== undefined, "schedule.validation.incompleteRequest")
    const rules: Record<string, z.ZodTypeAny> = {
      weekly_hours: weeklyHoursDataSchema,
      appointment: booking,
      walk_in: z.object({ ...base, doctorId: id, patientId: id }).strict(),
      status: z
        .object({
          ...base,
          state: z.enum(["waiting", "in_progress", "attended", "absent", "left", "cancelled"]),
          reason,
          consultationId: id.optional(),
        })
        .strict(),
      rule: z
        .object({
          ...base,
          doctorId: id,
          weekday: z.number().int().min(0).max(6),
          from: time,
          until: time,
          validFrom: day,
          validUntil: day.optional(),
        })
        .strict()
        .refine(
          (v) => v.from < v.until && (!v.validUntil || v.validUntil >= v.validFrom),
          "schedule.validation.checkRangeValidity",
        ),
      exception: z
        .object({
          ...base,
          doctorId: id,
          day,
          from: time,
          until: time,
          type: z.enum(["open", "blocked"]),
          reason: z.string().trim().min(1).max(300),
        })
        .strict()
        .refine((v) => v.from < v.until, "schedule.validation.checkRange"),
      remove_rule: z.object({ ...base, doctorId: id }).strict(),
      remove_exception: z.object({ ...base, doctorId: id }).strict(),
      duration: z.object({ id, doctorId: id, minutes }).strict(),
      request: z.object({ id, consultationId: id, dueDate: day }).strict(),
      request_status: z
        .object({
          ...base,
          state: z.enum(["pending", "in_progress", "cancelled"]),
          contact: reason,
        })
        .strict(),
    }
    const parsed = rules[value.kind].safeParse(value.data)
    if (!parsed.success)
      parsed.error.issues.forEach((i) => ctx.addIssue({ ...i, path: ["data", ...i.path] }))
  })
export const scheduleQuerySchema = z
  .object({ day, days: z.coerce.number().int().min(1).max(42).default(1), doctor: id.optional() })
  .strict()
export const slotQuerySchema = z
  .object({
    exclude: id.optional(),
    day,
    doctor: id,
    minutes: z.coerce.number().int().min(5).max(480),
  })
  .strict()
// Estados del turno: códigos que guarda la base. La etiqueta sale de schedule.appointmentState al mostrar.
export const APPOINTMENT_STATES = ["scheduled", "waiting", "in_progress", "attended", "absent", "left", "cancelled"] as const
export type AppointmentState = (typeof APPOINTMENT_STATES)[number]
// Código de schedule_command/schedule_impact → clave del mensaje que la ruta traduce con el idioma del pedido.
export const ERRORS: Record<string, MessageKey> = {
  overlapping_hours: "schedule.errors.overlappingHours",
  followup_exists: "schedule.errors.followupExists",
  slot_taken: "schedule.errors.slotTaken",
  patient_overlap: "schedule.errors.patientOverlap",
  outside_hours: "schedule.errors.outsideHours",
  blocked: "schedule.errors.blocked",
  version_conflict: "schedule.errors.versionConflict",
  state_conflict: "schedule.errors.stateConflict",
  attention_active: "schedule.errors.attentionActive",
  existing_booking: "schedule.errors.existingBooking",
  already_waiting: "schedule.errors.alreadyWaiting",
  reason_required: "schedule.errors.reasonRequired",
  request_exists: "schedule.errors.requestExists",
  invalid_time: "schedule.errors.invalidTime",
  operation_mismatch: "schedule.errors.operationMismatch",
}
export type ScheduleData = {
  role: "doctor" | "secretary"
  userId: string
  hospital: { id: string; name: string; zone: string }
  doctors: { id: string; name: string; active: boolean; minutes: number }[]
  appointments: Appointment[]
  requests: FollowupRequest[]
  rules: {
    id: string
    doctor_id: string
    weekday: number
    start_time: string
    end_time: string
    valid_from: string
    valid_until: string | null
    version: number
  }[]
  exceptions: {
    id: string
    doctor_id: string
    day: string
    start_time: string
    end_time: string
    kind: string
    reason: string
    version: number
  }[]
}
export type Appointment = {
  id: string
  doctor_id: string
  patient_id: string
  patient_name: string
  patient_document: string | null
  doctor_name: string
  service_day: string
  starts_at: string | null
  ends_at: string | null
  state: string
  kind: string
  version: number
  overbook: boolean
  needs_rescheduling: boolean
  consultation_id: string | null
  room: string
  reason: string
  arrived_at: string | null
}
export type FollowupRequest = {
  id: string
  patient_id: string
  patient_name: string
  requester_id: string
  requester_name: string
  source_consultation_id: string
  due_date: string
  version: number
  state: string
  contact: string
  legacy_id: string | null
  legacy_schedule: { date: string; time: string | null } | null
}
