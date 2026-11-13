import { z } from "zod"
import { instructionRevisionSchema, legacySpanish, validDate, type InstructionsT } from "./instructions"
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
// Textos que escribe SQL en español y se guardan así (HAL-08): se muestran con un mapa por idioma indexado por el
// valor guardado. Un texto desconocido se muestra tal cual. Los motivos de coordinación (CU-05) pasan por acá
// desde coordination-panel.
const CLOSURE_KEYS = {
  "Pauta corregida: revisar seguimiento": "regimenCorrected",
  "Organización reemplazada": "planReplaced",
  "Fuente profesional retirada: revisar organización. No indica suspender el tratamiento.": "sourceWithdrawn",
  "Fuente profesional reemplazada: revisar organización. No indica suspender el tratamiento.": "sourceReplaced",
  "No disponible por cierre o cambio de fuente.": "coordinationClosed",
  "Propuesta vencida o no disponible por cambio de acceso.": "coordinationProposalExpired",
  "Sin responsable: terminó la vigencia o cambió el acceso.": "coordinationNoHolder",
} as const
// «Indicación <estado>» lleva el estado en inglés (suspended, archived, active).
const CLOSED_STATES = { suspended: "instructionSuspended", archived: "instructionArchived", active: "instructionActive" } as const
export function closureReason(reason: string | null | undefined, t: InstructionsT = legacySpanish) {
  if (!reason) return ""
  if (Object.hasOwn(CLOSURE_KEYS, reason)) return t(`closures.${CLOSURE_KEYS[reason as keyof typeof CLOSURE_KEYS]}`)
  const state = /^Indicación (\w+)$/.exec(reason)?.[1]
  return state && Object.hasOwn(CLOSED_STATES, state) ? t(`closures.${CLOSED_STATES[state as keyof typeof CLOSED_STATES]}`) : reason
}
// Rótulos de ocasión generados (no escritos por una persona): «Condición informada» (SQL), «Diaria» (checklist
// diario) y «Ocasión N» (valor inicial del formulario). Lo que escribió una persona se muestra tal cual.
const OCCASION_KEYS = { "Condición informada": "condition", Diaria: "daily" } as const
// Valor inicial guardado de cada momento del formulario completo (CU-03); se muestra con occasionLabel().
export const slotLabel = (n: number) => `Ocasión ${n}` // i18n-ignore: valor guardado, no texto de pantalla
export function occasionLabel(label: string, t: InstructionsT = legacySpanish) {
  if (Object.hasOwn(OCCASION_KEYS, label)) return t(`occasionLabels.${OCCASION_KEYS[label as keyof typeof OCCASION_KEYS]}`)
  const n = /^Ocasión (\d+)$/.exec(label)?.[1]
  return n ? t("occasionLabels.numbered", { n: Number(n) }) : label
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
// Problemas como códigos: la pantalla traduce `careFollowUp.configProblems.<código>` y elige el campo a enfocar.
export type ConfigProblem =
  | "zone"
  | "range"
  | "interval"
  | "mode"
  | "conditional"
  | "slots"
  | "distinctSlots"
  | "weekdays"
export function configProblem(c: ScheduleConfig): ConfigProblem | null {
  try {
    dayInZone(c.zone)
  } catch {
    return "zone"
  }
  if (!validDate(c.start) || (c.end && (!validDate(c.end) || c.end < c.start))) return "range"
  if (c.mode === "interval")
    return !c.hours || !c.anchor || c.slots.length || c.weekdays.length ? "interval" : null
  if (c.hours || c.anchor) return "mode"
  if (c.mode === "conditional") return c.slots.length || c.weekdays.length ? "conditional" : null
  if (!c.slots.length || (c.mode === "once" && c.slots.length !== 1)) return "slots"
  if (new Set(c.slots.map((s) => s.time || s.label.trim().toLowerCase())).size !== c.slots.length)
    return "distinctSlots"
  if ((c.mode === "weekly") !== c.weekdays.length > 0) return "weekdays"
  return null
}
// «Sin registro» no es «No realizada» (C-09): solo una declaración cambia el resultado.
export type OccasionStatus = "cancelled" | "done" | "notDone" | "notLogged" | "pending"
export function occasionStatus(o: Occasion, zone: string, now: Date): OccasionStatus {
  if (o.cancelled) return "cancelled"
  const result = o.history[0]?.outcome
  if (result === "done") return "done"
  if (result === "not_done") return "notDone"
  return (o.at ? Date.parse(o.at) <= +now : o.date < dayInZone(zone, now)) ? "notLogged" : "pending"
}
export function occasionState(o: Occasion, zone: string, now: Date, t: InstructionsT = legacySpanish) {
  return t(`occasionStates.${occasionStatus(o, zone, now)}`)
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
