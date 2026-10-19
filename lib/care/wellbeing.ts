import { z } from "zod"
import { validDate } from "./instructions"
import { careLocaleSchema, type CareLocale } from "./assistance"
import type { SummarySection } from "./summary-presentation"
export const WELLBEING_CONTRACT = "care-wellbeing.v1"
const id = z.string().uuid(), version = z.number().int().min(0).max(2147483646)
export const wellbeingDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const text = (max: number) => z.string().min(1).max(max).regex(/\S/).regex(/^[^\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]*$/)
export const checkinSchema = z.object({
  sleep: z.enum(["very_bad", "bad", "fair", "good"]),
  feeling: z.enum(["exhausted", "sad", "good", "very_good"]),
  ownTime: z.enum(["yes", "no"]), overwhelmed: z.enum(["much", "little", "no"]),
  activity: text(300).nullable(),
}).strict()
export type Checkin = z.infer<typeof checkinSchema>
const base = { operationId: id, reviewed: z.literal(true) }
const creation = { id, expectedVersion: z.literal(0), zoneVersion: version, referenceDay: wellbeingDay }
export const wellbeingCommandSchema = z.discriminatedUnion("action", [
  z.object({ ...base, action: z.literal("zone"), expectedVersion: version, zone: z.string().min(1).max(100) }).strict(),
  z.object({ ...base, ...creation, action: z.literal("checkin_create"), day: wellbeingDay, content: checkinSchema }).strict(),
  z.object({ ...base, action: z.literal("checkin_correct"), id, expectedVersion: version, content: checkinSchema }).strict(),
  z.object({ ...base, ...creation, action: z.literal("note_create"), text: text(4000) }).strict(),
  z.object({ ...base, action: z.literal("note_correct"), id, expectedVersion: version, text: text(4000) }).strict(),
  z.object({ ...base, action: z.literal("delete"), id, expectedVersion: version }).strict(),
])
export type WellbeingCommand = z.infer<typeof wellbeingCommandSchema>
export function wellbeingProblem(c: WellbeingCommand): string | null {
  if ("content" in c && c.content.ownTime !== "yes" && c.content.activity !== null) return "La actividad requiere haber elegido un momento propio."
  if ("day" in c && !validDate(c.day) || "referenceDay" in c && !validDate(c.referenceDay)) return "Revisá la fecha."
  if (c.action === "zone") {
    try { new Intl.DateTimeFormat("es", { timeZone: c.zone }).format() } catch { return "Elegí una zona horaria válida." }
  }
  return null
}
export const wellbeingContextSchema = z.object({
  status: z.literal(200), contract: z.literal(WELLBEING_CONTRACT),
  profile: z.object({ userId: id, name: z.string() }).strict(),
  locale: careLocaleSchema, zone: z.string().nullable(), zoneVersion: version,
  now: z.string(), today: wellbeingDay.nullable(), earliestDay: wellbeingDay.nullable(),
}).strict()
export type WellbeingContext = z.infer<typeof wellbeingContextSchema>
export const wellbeingEntrySchema = z.object({
  id, kind: z.enum(["checkin", "note"]), version,
  day: wellbeingDay, zone: z.string(), createdAt: z.string(), updatedAt: z.string(),
  content: z.union([checkinSchema, z.object({ text: text(4000) }).strict()]),
}).strict()
export type WellbeingEntry = z.infer<typeof wellbeingEntrySchema>
export const wellbeingListSchema = z.object({
  status: z.literal(200), from: wellbeingDay.nullable(), to: wellbeingDay.nullable(),
  items: z.array(wellbeingEntrySchema), next: id.nullable(),
}).strict()
export type WellbeingList = z.infer<typeof wellbeingListSchema>
export const wellbeingDetailSchema = z.object({
  status: z.literal(200), entry: wellbeingEntrySchema,
  history: z.array(z.object({ version, action: z.string(), at: z.string() }).strict()),
  next: version.nullable(),
}).strict()
export type WellbeingDetail = z.infer<typeof wellbeingDetailSchema>
export const wellbeingReceiptSchema = z.object({
  status: z.literal(200), state: z.enum(["confirmed", "pending"]),
  receipt: z.object({ operationId: id, id: id.nullable(), action: z.string(), version, at: z.string() }).strict().nullable(),
  current: z.object({ version, deleted: z.boolean() }).strict().nullable(),
}).strict()
export type WellbeingReceipt = z.infer<typeof wellbeingReceiptSchema>
export const checkinQuestions = [
  { key: "sleep", title: "¿Cómo dormiste la noche anterior?", options: { very_bad: "Muy mal", bad: "Mal", fair: "Regular", good: "Bien" } },
  { key: "feeling", title: "¿Cómo te sentís emocionalmente?", options: { exhausted: "Agotada/o", sad: "Triste", good: "Bien", very_good: "Muy bien" } },
  { key: "ownTime", title: "¿Tuviste un momento para vos?", options: { yes: "Sí", no: "No" } },
  { key: "overwhelmed", title: "¿Sentiste que no dabas más?", options: { much: "Sí, bastante", little: "Un poco", no: "No" } },
] as const
export function checkinLines(c: Checkin): string[] {
  return [...checkinQuestions.map(q => `${q.title} ${(q.options as Record<string, string>)[c[q.key]]}.`), `Actividad personal: ${c.activity ?? "No informada"}.`]
}
export function wellbeingSections(e: WellbeingEntry): SummarySection[] {
  if ("text" in e.content) return [
    { title: "Nota privada", lines: [`Día ${e.day}. Zona ${e.zone}. Versión ${e.version}.`] },
    ...e.content.text.split(/\n\s*\n/).map((paragraph, i) => ({ title: `Parte ${i + 1} de la nota`, lines: [paragraph] })),
  ]
  return [{ title: "Check-in personal", lines: [
    `Día ${e.day}. Zona ${e.zone}. Versión ${e.version}.`,
    ...checkinLines(e.content),
  ] }]
}
export function personalQuestion(title: string, locale: CareLocale) {
  return locale === "es-AR" ? title : title.replace("te sentís", "te sientes").replace("para vos", "para ti")
}
