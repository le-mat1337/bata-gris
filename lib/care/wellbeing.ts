import { z } from "zod"
import { validDate } from "./instructions"
import { careLocaleSchema, type CareLocale } from "./assistance"
import type { SummarySection } from "./summary-presentation"
import type { Translator } from "@/lib/i18n/types"
import type { AppLocale } from "@/lib/i18n/config"
import { GUSTOS, textoCatalogo } from "./catalogos"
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
/** Clave del problema (relativa a «careWellbeing») o null. El servidor la lanza como CareError y la pantalla la traduce. */
export function wellbeingProblem(c: WellbeingCommand): "errors.activityNeedsOwnTime" | "errors.checkDate" | "errors.zoneInvalid" | null {
  if ("content" in c && c.content.ownTime !== "yes" && c.content.activity !== null) return "errors.activityNeedsOwnTime"
  if ("day" in c && !validDate(c.day) || "referenceDay" in c && !validDate(c.referenceDay)) return "errors.checkDate"
  if (c.action === "zone") {
    try { new Intl.DateTimeFormat("es", { timeZone: c.zone }).format() } catch { return "errors.zoneInvalid" }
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
// Preguntas del check-in diario: solo códigos; los textos están en messages/*/careWellbeing.json (ADR-042).
export const checkinQuestions = [
  { key: "sleep", options: ["very_bad", "bad", "fair", "good"] },
  { key: "feeling", options: ["exhausted", "sad", "good", "very_good"] },
  { key: "ownTime", options: ["yes", "no"] },
  { key: "overwhelmed", options: ["much", "little", "no"] },
] as const
export type CheckinKey = (typeof checkinQuestions)[number]["key"]
type OptionKey = { [Q in (typeof checkinQuestions)[number] as Q["key"]]: `checkin.questions.${Q["key"]}.options.${Q["options"][number]}` }[CheckinKey]
type T = Translator<"careWellbeing">
/** Rótulo de una respuesta guardada; vacío si el valor no es de la pregunta. */
export function checkinOption(t: T, key: CheckinKey, value: string | null | undefined) {
  const question = checkinQuestions.find(q => q.key === key)
  return question && (question.options as readonly string[]).includes(value ?? "") ? t(`checkin.questions.${key}.options.${value}` as OptionKey) : ""
}
// Variante del español de las preguntas personales según el idioma de la asistencia por voz: voseo en es-AR y tú
// en es-MX y es-ES. Solo la usa messages/es-AR con {variant, select, vos {…} other {…}}; el inglés no la tiene.
export type PersonalVariant = "vos" | "tu"
export const personalVariant = (locale: CareLocale | string): PersonalVariant => (locale === "es-AR" ? "vos" : "tu")
export function personalQuestion(t: T, key: CheckinKey, locale: CareLocale | string) {
  return t(`checkin.questions.${key}.title`, { variant: personalVariant(locale) })
}
// Gustos e hobbies se guardan en español (con su emoji) y se muestran con el catálogo de gustos de
// lib/care/catalogos.ts. Dos hobbies de «Tu salud también importa» no están en ese catálogo y usan `hobbies.*`.
// Lo que no está en ninguna lista es texto libre y se muestra tal cual.
const sinEmoji = (value: string) => value.replace(/^[^\p{L}]+/u, "")
const HOBBIES = { plantas: "plants", ninguno: "none" } as const
/** «📚 leer» → «📚 reading» y «leer» → «reading» (la actividad del check-in guarda la palabra sin emoji). */
export function likeLabel(t: T, locale: AppLocale, value: string) {
  if (GUSTOS.includes(value)) return textoCatalogo(locale, "gustos", value)
  const prefix = value.match(/^[^\p{L}]*/u)?.[0] ?? ""
  const word = value.slice(prefix.length)
  const gusto = GUSTOS.find(g => sinEmoji(g) === word)
  if (gusto) return prefix + sinEmoji(textoCatalogo(locale, "gustos", gusto))
  return Object.hasOwn(HOBBIES, word) ? prefix + t(`hobbies.${HOBBIES[word as keyof typeof HOBBIES]}`) : value
}
export function checkinLines(t: T, locale: AppLocale, c: Checkin): string[] {
  // El registro guardado se lee siempre con la forma de la pantalla (voseo en español).
  return [
    ...checkinQuestions.map(q => `${t(`checkin.questions.${q.key}.title`, { variant: "vos" })} ${checkinOption(t, q.key, c[q.key])}.`),
    t("checkin.activityLine", { activity: c.activity ? likeLabel(t, locale, c.activity) : t("checkin.activityNone") }),
  ]
}
export function wellbeingSections(t: T, locale: AppLocale, e: WellbeingEntry): SummarySection[] {
  const meta = t("sections.meta", { day: e.day, zone: e.zone, version: e.version })
  if ("text" in e.content) return [
    { title: t("detail.noteTitle"), lines: [meta] },
    ...e.content.text.split(/\n\s*\n/).map((paragraph, i) => ({ title: t("sections.notePart", { n: i + 1 }), lines: [paragraph] })),
  ]
  return [{ title: t("sections.checkinTitle"), lines: [meta, ...checkinLines(t, locale, e.content)] }]
}
