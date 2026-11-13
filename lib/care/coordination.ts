import { z } from "zod"
import type { AppLocale } from "@/lib/i18n/config"
import type { Translator } from "@/lib/i18n/types"
import { closureReason } from "./follow-up"
import type { InstructionsT } from "./instructions"
const id = z.string().uuid()
export const coordinationCommandSchema = z.object({
  operationId: id, scheduleId: id, instructionId: id, sourceVersion: z.number().int().positive(),
  expectedVersion: z.number().int().nonnegative(), reviewed: z.literal(true),
  action: z.enum(["assume", "propose", "accept", "reject", "cancel", "handover", "resign"]),
  target: id.nullable(), through: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
}).strict()
export type CoordinationCommand = z.infer<typeof coordinationCommandSchema>
const member = z.object({ id, name: z.string(), role: z.enum(["patient", "caregiver"]), enabled: z.boolean(), self: z.boolean() }).strict()
const holder = z.object({ member: id, name: z.string(), acceptedAt: z.string(), since: z.string(), until: z.string() }).strict()
const proposal = z.object({ id, target: id, name: z.string(), proposer: id, proposedAt: z.string(), expires: z.string(), until: z.string(), handover: z.boolean() }).strict()
const state = z.object({ version: z.number().int(), holder: holder.nullable(), proposal: proposal.nullable(), reason: z.string().nullable(), available: z.boolean() }).strict()
export const coordinationReadSchema = z.object({
  now: z.string(), members: z.array(member),
  schedules: z.array(z.object({ scheduleId: id, instructionId: id, sourceVersion: z.number().int(), state }).strict()),
  history: z.array(z.object({ version: z.number().int(), action: z.string(), actor: id, name: z.string(), at: z.string(), effectiveUntil: z.string().nullable(), holder: holder.nullable(), proposal: proposal.nullable() }).strict()),
  next: z.number().int().nullable(),
}).strict()
export type CoordinationRead = z.infer<typeof coordinationReadSchema>
export type CoordinationState = z.infer<typeof state>
// ADR-042: las etiquetas de cada acción están en careNetwork.coordination.events (historia) y .actions (botón o
// título); la historia trae `action` como texto libre, así que solo se traduce un código conocido.
export const coordinationActions = coordinationCommandSchema.shape.action.options
export const isCoordinationAction = (a: string): a is CoordinationCommand["action"] => (coordinationActions as readonly string[]).includes(a)
// `ti` traduce el motivo de cierre que guarda el SQL, igual que el seguimiento (closureReason).
export type CoordinationI18n = { t: Translator<"careNetwork">; ti: InstructionsT; locale: AppLocale }
export function coordinationText({ t, ti, locale }: CoordinationI18n, s: CoordinationState, zone?: string) {
  const time = (value: string) => new Date(value).toLocaleString(locale, { timeZone: zone, dateStyle: "short", timeStyle: "short" })
  return [
    s.holder ? t("coordination.text.holder", { name: s.holder.name, since: time(s.holder.since), until: time(s.holder.until) }) : t("coordination.text.noHolder"),
    s.proposal ? t("coordination.text.proposal", { handover: s.proposal.handover ? "yes" : "no", name: s.proposal.name, until: time(s.proposal.until), expires: time(s.proposal.expires) }) : "",
    // El motivo de cierre llega como rótulo de SQL: closureReason muestra su par del idioma; uno desconocido, tal cual.
    closureReason(s.reason, ti),
  ].filter(Boolean).join(" ")
}
