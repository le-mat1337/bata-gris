import { z } from "zod"
import { instructionRevisionSchema, validDate } from "./instructions"
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const instant = z.string().datetime({ offset: true })
export const scheduleConfigSchema = z
  .object({
    zone: z.string().min(1).max(100),
    start: date,
    end: date.nullable(),
    mode: z.enum(["once", "daily", "weekly", "interval", "conditional"]),
    slots: z
      .array(
        z
          .object({
            label: z.string().min(1).max(80),
            time: z
              .string()
              .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
              .nullable(),
          })
          .strict(),
      )
      .max(3),
    weekdays: z.array(z.number().int().min(1).max(7)).max(7),
    hours: z.number().int().min(1).max(168).nullable(),
    anchor: instant.nullable(),
  })
  .strict()
export type ScheduleConfig = z.infer<typeof scheduleConfigSchema>
export const followCommandSchema = z
  .object({
    action: z.enum(["preview", "activate", "record", "condition"]),
    operationId: z.string().uuid(),
    scheduleId: z.string().uuid(),
    instructionId: z.string().uuid(),
    sourceVersion: z.number().int().min(1),
    expectedVersion: z.number().int().min(0),
    reviewed: z.literal(true),
    config: scheduleConfigSchema.nullable(),
    key: z.string().min(1).max(100).nullable(),
    outcome: z.enum(["done", "not_done"]).nullable(),
    precision: z.enum(["day", "instant"]).nullable(),
    date: date.nullable(),
    at: instant.nullable(),
    note: z.string().max(1000).nullable(),
  })
  .strict()
export type FollowCommand = z.infer<typeof followCommandSchema>
export const declarationSchema = z
  .object({
    version: z.number().int(),
    outcome: z.enum(["done", "not_done"]).nullable(),
    precision: z.enum(["day", "instant"]).nullable(),
    date: z.string().nullable(),
    at: z.string().nullable(),
    note: z.string().nullable(),
    actor: z.string().uuid(),
    name: z.string(),
    recordedAt: z.string(),
  })
  .strict()
export const occasionSchema = z
  .object({
    key: z.string(),
    date: z.string(),
    label: z.string(),
    at: z.string().nullable(),
    coordination: z.array(z.object({ member: z.string().uuid(), name: z.string(), acceptedAt: z.string(), since: z.string(), until: z.string() }).strict()).optional(),
    anomaly: z.boolean(),
    cancelled: z.boolean(),
    version: z.number().int(),
    history: z.array(declarationSchema),
  })
  .strict()
export type Occasion = z.infer<typeof occasionSchema>
export const scheduleSchema = z
  .object({
    id: z.string().uuid(),
    instructionId: z.string().uuid(),
    sourceVersion: z.number().int(),
    config: scheduleConfigSchema,
    source: instructionRevisionSchema,
    createdAt: z.string(),
    name: z.string(),
    closedAt: z.string().nullable(),
    reason: z.string().nullable(),
  })
  .strict()
export type Schedule = z.infer<typeof scheduleSchema>
export const followListSchema = z
  .object({
    schedules: z.array(scheduleSchema),
    next: z.string().uuid().nullable(),
  })
  .strict()
export const followReadSchema = z
  .object({ occasions: z.array(occasionSchema), now: z.string() })
  .strict()
export const followReceiptSchema = z
  .object({
    status: z.literal(200),
    scheduleId: z.string().uuid(),
    key: z.string().nullable(),
    version: z.number().int(),
    replayed: z.boolean(),
  })
  .strict()
// Closure reasons are stored by SQL as «Indicación <state>» with the English state (HAL-08).
const CLOSED_STATES: Record<string, string> = { suspended: "suspendida", archived: "archivada", active: "vigente" }
export function closureReason(reason: string | null | undefined) {
  if (!reason) return ""
  const m = /^Indicación (\w+)$/.exec(reason)
  return m && CLOSED_STATES[m[1]] ? `Indicación ${CLOSED_STATES[m[1]]}` : reason
}
export function dayInZone(zone: string, now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now)
}
export function shiftDay(day: string, n: number) {
  return new Date(Date.parse(day + "T12:00:00Z") + n * 86400000).toISOString().slice(0, 10)
}
export function configProblem(c: ScheduleConfig): string | null {
  try {
    dayInZone(c.zone)
  } catch {
    return "Elegí una zona horaria IANA válida."
  }
  if (!validDate(c.start) || (c.end && (!validDate(c.end) || c.end < c.start)))
    return "Revisá inicio y fin inclusivo."
  if (c.mode === "interval")
    return !c.hours || !c.anchor || c.slots.length || c.weekdays.length
      ? "El intervalo requiere horas y un inicio con zona/offset explícito."
      : null
  if (c.hours || c.anchor) return "Revisá la modalidad."
  if (c.mode === "conditional")
    return c.slots.length || c.weekdays.length
      ? "La condición no genera ocasiones periódicas."
      : null
  if (!c.slots.length || (c.mode === "once" && c.slots.length !== 1))
    return "Definí las ocasiones diferenciadas."
  if (new Set(c.slots.map((s) => s.time || s.label.trim().toLowerCase())).size !== c.slots.length)
    return "Diferenciá cada ocasión."
  if ((c.mode === "weekly") !== c.weekdays.length > 0) return "Elegí los días de la semana."
  return null
}
export function occasionState(o: Occasion, zone: string, now: Date) {
  if (o.cancelled) return "Cancelada"
  const result = o.history[0]?.outcome
  if (result === "done") return "Realizada declarada"
  if (result === "not_done") return "No realizada declarada"
  return (o.at ? Date.parse(o.at) <= +now : o.date < dayInZone(zone, now))
    ? "Sin registro"
    : "Pendiente"
}
export function occasionCounts(items: Occasion[]) {
  const applicable = items.filter((o) => !o.cancelled)
  const done = applicable.filter((o) => o.history[0]?.outcome === "done").length
  const notDone = applicable.filter((o) => o.history[0]?.outcome === "not_done").length
  return {
    applicable: applicable.length,
    done,
    notDone,
    missing: applicable.length - done - notDone,
    cancelled: items.length - applicable.length,
    coverage: applicable.length ? Math.round((100 * (done + notDone)) / applicable.length) : null,
  }
}
