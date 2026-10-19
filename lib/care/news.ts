import { z } from "zod"
import { careDateTime } from "./datetime"
export const newsCategories = {
  symptom: "Síntoma o cambio",
  behavior: "Conducta",
  difficulty: "Dificultad del cuidado",
  positive: "Cambio positivo",
  question: "Pregunta",
  general: "Nota general",
} as const
export const newsCategorySchema = z.enum([
  "symptom",
  "behavior",
  "difficulty",
  "positive",
  "question",
  "general",
])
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
export function newsWhen(c: NewsContent) {
  return c.precision === "unknown"
    ? "Fecha del hecho desconocida"
    : c.precision === "day"
      ? `${c.date} · solo día${c.zone ? ` · ${c.zone}` : ""}`
      : `${careDateTime(c.at, c.zone ?? undefined)} · ${c.zone}`
}
