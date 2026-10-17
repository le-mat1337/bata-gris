import { z } from "zod"
import { careAuthorSchema, careDay, newsSchema } from "./news"
import { instructionRevisionSchema } from "./instructions"
import { deliveryStateSchema } from "./deliveries"
import {
  occasionSchema,
  scheduleConfigSchema,
  shiftDay,
  dayInZone,
} from "./follow-up"
const id = z.string().uuid()
export const periodSchema = z
  .object({
    preset: z.enum(["seven", "thirty", "previous_month", "custom"]),
    from: careDay.nullable(),
    to: careDay.nullable(),
    zone: z.string().min(1).max(100),
    olderQuestions: z.boolean(),
  })
  .strict()
export type SummaryPeriod = z.infer<typeof periodSchema>
export const summaryCommandSchema = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("preview"),
      operationId: id,
      id,
      period: periodSchema,
    })
    .strict(),
  z
    .object({
      action: z.literal("save"),
      operationId: id,
      id,
      previewId: id,
      selected: z.array(id).max(500),
      previousId: id.nullable(),
      reviewed: z.literal(true),
    })
    .strict(),
  z
    .object({
      action: z.literal("publish"),
      operationId: id,
      id,
      summaryId: id,
      authorizationId: id,
      replacesId: id.nullable(),
      reviewed: z.literal(true),
    })
    .strict(),
  z
    .object({
      action: z.literal("withdraw"),
      operationId: id,
      id,
      expectedVersion: z.literal(1),
      reason: z.string().min(1).max(1000),
    })
    .strict(),
])
export type SummaryCommand = z.infer<typeof summaryCommandSchema>
export const recipientCommandSchema = z
  .object({
    operationId: id,
    id,
    doctorId: id,
    action: z.enum(["authorize", "revoke"]),
    expectedVersion: z.number().int().min(0).max(1),
  })
  .strict()
export type RecipientCommand = z.infer<typeof recipientCommandSchema>
const includedNews = newsSchema
  .extend({ section: z.enum(["period", "unknown", "older_question"]) })
  .strict()
const summaryDocumentBaseSchema = z
  .object({
    contract: z.literal("care-summary.v1"),
    patient: z
      .object({
        id,
        name: z.string(),
        hospitalId: id,
        hospitalName: z.string(),
      })
      .strict(),
    period: z
      .object({
        from: careDay,
        to: careDay,
        zone: z.string(),
        olderQuestions: z.boolean(),
      })
      .strict(),
    cutoff: z.string(),
    generatedAt: z.string(),
    preparedBy: careAuthorSchema,
    fingerprint: z.string(),
    instructions: z.array(
      z
        .object({
          id,
          creator: careAuthorSchema,
          current: instructionRevisionSchema,
          revisions: z.array(instructionRevisionSchema),
          neverOrganized: z.boolean(),
          retrospective: z.boolean(),
        })
        .strict(),
    ),
    schedules: z.array(
      z
        .object({
          id,
          instructionId: id,
          sourceVersion: z.number().int(),
          config: scheduleConfigSchema,
          source: instructionRevisionSchema,
          createdAt: z.string(),
          name: z.string(),
          closedAt: z.string().nullable(),
          reason: z.string().nullable(),
          occasions: z.array(occasionSchema),
        })
        .strict(),
    ),
    news: z.array(includedNews),
    counts: z
      .object({
        applicable: z.number().int(),
        done: z.number().int(),
        notDone: z.number().int(),
        missing: z.number().int(),
        pending: z.number().int(),
        cancelled: z.number().int(),
        cancelledWithResult: z.number().int(),
      })
      .strict(),
    selection: z
      .object({
        eligible: z.number().int(),
        included: z.number().int(),
        excluded: z.number().int(),
      })
      .strict(),
  })
  .strict()
export const summaryDocumentSchema = z.union([
  summaryDocumentBaseSchema,
  summaryDocumentBaseSchema.extend({ contract: z.literal("care-summary.v2"), deliveries: z.array(z.object({
    instructionId: id, publicationId: id, itemId: id, status: deliveryStateSchema,
  }).strict()) }).strict(),
])
export type SummaryDocument = z.infer<typeof summaryDocumentSchema>
export const summaryRecordSchema = z
  .object({
    id,
    version: z.number().int(),
    previousId: id.nullable(),
    document: summaryDocumentSchema,
    hasChanges: z.boolean(),
    savedAt: z.string().nullable(),
  })
  .strict()
export type SummaryRecord = z.infer<typeof summaryRecordSchema>
export const summaryListSchema = z
  .object({
    summaries: z.array(
      z
        .object({
          id,
          version: z.number().int(),
          from: careDay,
          to: careDay,
          name: z.string(),
          at: z.string(),
          previousId: id.nullable(),
        })
        .strict(),
    ),
    publications: z.array(
      z
        .object({
          id,
          summaryId: id,
          version: z.number().int(),
          from: careDay,
          to: careDay,
          name: z.string(),
          at: z.string(),
          recipient: z.string(),
          authorizationId: id,
          state: z.enum(["active", "withdrawn", "replaced"]),
          replacesId: id.nullable(),
          affected: z.boolean(),
        })
        .strict(),
    ),
    recipients: z.array(z.object({ id, name: z.string() }).strict()),
    next: id.nullable(),
  })
  .strict()
export type SummaryList = z.infer<typeof summaryListSchema>
// Calendar display helper; DB independently resolves presets using its own clock.
export function periodDates(
  preset: SummaryPeriod["preset"],
  zone: string,
  now = new Date(),
) {
  const today = dayInZone(zone, now)
  if (preset === "previous_month") {
    const end = shiftDay(today.slice(0, 7) + "-01", -1)
    return { from: end.slice(0, 7) + "-01", to: end }
  }
  return { from: shiftDay(today, preset === "seven" ? -6 : -29), to: today }
}
