import { z } from "zod"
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
export const coordinationLabels: Record<string,string> = { assume:"Responsabilidad asumida", propose:"Responsabilidad propuesta", accept:"Propuesta aceptada", reject:"Propuesta rechazada", cancel:"Propuesta cancelada", handover:"Relevo propuesto", resign:"Renuncia sin reemplazo" }
export const coordinationActionLabels: Record<CoordinationCommand["action"],string> = { assume:"Asumir responsabilidad", propose:"Proponer responsabilidad", accept:"Aceptar propuesta", reject:"Rechazar propuesta", cancel:"Cancelar propuesta", handover:"Pedir relevo", resign:"Renunciar sin reemplazo" }
export function coordinationText(s: CoordinationState, zone?: string) {
  const time = (value: string) => new Date(value).toLocaleString("es-AR", { timeZone: zone, dateStyle: "short", timeStyle: "short" })
  return [s.holder ? `Se ocupa ${s.holder.name} desde ${time(s.holder.since)} hasta ${time(s.holder.until)} (fin exclusivo).` : "Sin responsable.",
    s.proposal ? `${s.proposal.handover ? "Relevo pendiente" : "Propuesto"} a ${s.proposal.name}. Todavía no aceptó. El compromiso propuesto termina ${time(s.proposal.until)} (fin exclusivo). La propuesta vence ${time(s.proposal.expires)}.` : "", s.reason || ""].filter(Boolean).join(" ")
}
