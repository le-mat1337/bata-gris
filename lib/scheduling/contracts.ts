import { z } from "zod"
import { isCalendarDay } from "@/lib/home/dates"
const id = z.string().uuid()
const day = z.string().refine(isCalendarDay, "Fecha inválida")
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
    ctx.addIssue({ code: "custom", message: "Activá al menos un día y completá su horario." })
  if (data.mode === "unrestricted" && data.intervals.length)
    ctx.addIssue({ code: "custom", message: "La disponibilidad libre no lleva horarios semanales." })
  data.intervals.forEach((a, i) => {
    if (a.from >= a.until) ctx.addIssue({ code: "custom", message: "La hora de fin debe ser posterior a la de inicio.", path: ["intervals", i] })
    if (data.intervals.some((b, j) => j < i && a.weekday === b.weekday && a.from < b.until && a.until > b.from))
      ctx.addIssue({ code: "custom", message: "Los horarios de un mismo día no pueden superponerse.", path: ["intervals", i] })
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
      .refine((v) => !!v.start !== !!v.localStart, "Elegí un horario")
      .refine((v) => !v.requestId || v.requestVersion !== undefined, "Solicitud incompleta")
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
          "Revisá la franja y su vigencia",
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
        .refine((v) => v.from < v.until, "Revisá la franja"),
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
export const STATES: Record<string, string> = {
  scheduled: "Programado",
  waiting: "En espera",
  in_progress: "En atención",
  attended: "Atendido",
  absent: "Ausente",
  left: "Se retiró sin atención",
  cancelled: "Cancelado",
}
export const ERRORS: Record<string, string> = {
  overlapping_hours: "Los horarios de un mismo día no pueden superponerse.",
  followup_exists: "Ya hay un turno pendiente para este control. Revisalo en la agenda.",
  slot_taken: "El horario acaba de ocuparse. Elegí otro.",
  patient_overlap: "El paciente tiene otro turno o ingreso incompatible.",
  outside_hours: "El horario está fuera de la disponibilidad.",
  blocked: "La franja está bloqueada. Modificá el bloqueo antes de reservar.",
  version_conflict: "El registro cambió. Revisá la versión actualizada.",
  state_conflict: "La acción no corresponde al estado o día de la atención.",
  attention_active: "El médico o el paciente ya están en atención.",
  existing_booking: "El paciente tiene un turno para hoy. Registrá su llegada.",
  already_waiting: "El paciente ya está en espera o en atención.",
  reason_required: "Ingresá el motivo del cambio.",
  request_exists: "Esta consulta ya tiene una solicitud pendiente.",
  invalid_time: "Elegí una fecha futura y una duración válida.",
  operation_mismatch: "La operación ya se utilizó con otros datos.",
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
