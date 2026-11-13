import { z } from "zod"
import { createTranslator } from "use-intl/core"
import { careDateTime } from "./datetime"
import type { AppLocale } from "@/lib/i18n/config"
import type { Translator } from "@/lib/i18n/types"
import esSummaries from "@/messages/es-AR/careSummaries.json"
export const newsCategorySchema = z.enum([
  "symptom",
  "behavior",
  "difficulty",
  "positive",
  "question",
  "general",
])
export type NewsCategory = z.infer<typeof newsCategorySchema>
// Rótulo de la categoría en el idioma de quien mira (ADR-042): la categoría se guarda como código.
export const newsCategoryLabel = (t: Translator<"careSummaries">, category: NewsCategory) =>
  t(`news.categories.${category}`)
const id = z.string().uuid()
export const careDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
export const newsContentSchema = z
  .object({
    category: newsCategorySchema,
    text: z.string().min(1).max(4000),
    precision: z.enum(["instant", "day", "unknown"]),
    date: careDay.nullable(),
    at: z.string().datetime({ offset: true }).nullable(),
    zone: z.string().min(1).max(100).nullable(),
    questionState: z.enum(["pending", "resolved"]).nullable(),
    instructionId: id.nullable(),
    sourceVersion: z.number().int().positive().nullable(),
    scheduleId: id.nullable(),
    key: z.string().min(1).max(100).nullable(),
    occasionDate: careDay.nullable(),
  })
  .strict()
export type NewsContent = z.infer<typeof newsContentSchema>
export const newsCommandSchema = z
  .object({
    operationId: id,
    newsId: id,
    expectedVersion: z.number().int().min(0).max(2147483646),
    action: z.enum(["create", "correct", "withdraw"]),
    content: newsContentSchema.nullable(),
    reason: z.string().min(1).max(1000).nullable(),
  })
  .strict()
export type NewsCommand = z.infer<typeof newsCommandSchema>
export const careAuthorSchema = z
  .object({ id, name: z.string(), at: z.string() })
  .strict()
export const newsRevisionSchema = z
  .object({
    version: z.number().int().positive(),
    content: newsContentSchema,
    withdrawn: z.boolean(),
    reason: z.string().nullable(),
    author: careAuthorSchema,
  })
  .strict()
export const newsSchema = z
  .object({
    id,
    circleId: id,
    creator: careAuthorSchema,
    current: newsRevisionSchema,
  })
  .strict()
export const newsDetailSchema = newsSchema
  .extend({ history: z.array(newsRevisionSchema) })
  .strict()
export type CareNews = z.infer<typeof newsSchema>
export type NewsDetail = z.infer<typeof newsDetailSchema>
export const newsListSchema = z
  .object({ items: z.array(newsSchema), next: id.nullable() })
  .strict()
export function emptyNews(): NewsContent {
  return {
    category: "general",
    text: "",
    precision: "unknown",
    date: null,
    at: null,
    zone: null,
    questionState: null,
    instructionId: null,
    sourceVersion: null,
    scheduleId: null,
    key: null,
    occasionDate: null,
  }
}
export function newsWhenText(c: NewsContent, t: Translator<"careSummaries">, locale: AppLocale) {
  return c.precision === "unknown"
    ? t("news.when.unknown")
    : c.precision === "day"
      ? c.zone
        ? t("news.when.dayZone", { date: String(c.date), zone: c.zone })
        : t("news.when.day", { date: String(c.date) })
      : `${careDateTime(c.at, c.zone ?? undefined, locale)} · ${c.zone}`
}
// Transición (ADR-042): otros tramos todavía llaman a newsCategories/newsWhen sin traductor
// (lib/care/assistance-presentation.ts). Dan el texto en español desde messages/es-AR, sin copiarlo;
// al integrar se pasan a newsCategoryLabel/newsWhenText con el idioma del pedido y se borran.
const spanish = createTranslator({
  locale: "es-AR",
  messages: { careSummaries: esSummaries },
  namespace: "careSummaries",
}) as unknown as Translator<"careSummaries">
/** @deprecated Usar newsCategoryLabel(t, category). Solo español, para tramos sin migrar. */
export const newsCategories: Record<NewsCategory, string> = esSummaries.news.categories
/** @deprecated Usar newsWhenText(c, t, locale). Solo español, para tramos sin migrar. */
export const newsWhen = (c: NewsContent) => newsWhenText(c, spanish, "es-AR")
