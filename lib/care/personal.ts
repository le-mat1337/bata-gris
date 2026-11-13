import { z } from "zod"
import type { CarePatientSummary, CarePerson } from "./contracts"
import type { MessageKey } from "@/lib/i18n/server"
import type { Translator } from "@/lib/i18n/types"
import es from "@/messages/es-AR/careWellbeing.json"

// CU-11 (feedback de la CEO, 26/10/2026): «agregar a una nueva persona si me toca cuidarla». La cuenta de
// cuidado la carga sin pasar por un hospital y queda como cuidador/a; los integrantes activos corrigen sus datos.
const uuid = z.string().uuid()
const hoy = () => new Date().toLocaleDateString("en-CA")
const nacimiento = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((d) => !Number.isNaN(Date.parse(d + "T12:00:00Z")) && d >= "1900-01-01" && d <= hoy(), "careWellbeing.validation.birthDateInvalid")
const diagnosticos = z
  .array(z.string().trim().min(1).max(60))
  .max(20)
  .refine((l) => new Set(l.map((x) => x.toLowerCase())).size === l.length, "careWellbeing.validation.conditionRepeated")
const datos = {
  name: z.string().trim().min(2).max(120),
  birthDate: nacimiento.nullable().optional(),
  conditions: diagnosticos,
  conditionOther: z.string().trim().max(200).nullable().optional(),
}
export const personalCreateSchema = z
  .object({ kind: z.literal("personal_create"), operationId: uuid, relationship: z.string().trim().min(2).max(120), ...datos })
  .strict()
export const personalUpdateSchema = z
  .object({ kind: z.literal("personal_update"), operationId: uuid, expectedVersion: z.number().int().min(1), ...datos })
  .strict()
export type PersonalCreate = z.infer<typeof personalCreateSchema>
export type PersonalUpdate = z.infer<typeof personalUpdateSchema>

// Código de la RPC → clave del mensaje; se traduce en careFailure con el idioma del pedido (ADR-042).
export const personalMessages: Record<string, MessageKey> = {
  unavailable: "common.errors.accessUnavailable",
  invalid: "careWellbeing.errors.checkData",
  operation_conflict: "careWellbeing.personal.errors.operationConflict",
  personal_limit: "careWellbeing.personal.errors.personalLimit",
  no_email: "careWellbeing.personal.errors.noEmail",
  version_conflict: "careWellbeing.personal.errors.versionConflict",
  hospital_circle: "careWellbeing.personal.errors.hospitalCircle",
  personal_circle: "careWellbeing.personal.errors.personalCircle",
}

export const esPersonal = (p: Pick<CarePatientSummary, "kind">) => p.kind === "personal"
/** Dónde está la persona: el hospital, o que la cargó la familia. Con `t` sale en el idioma de la pantalla; sin `t`
 *  queda en español, para las pantallas de otros tramos que todavía no lo pasan (ADR-042). */
export const lugarDe = (p: Pick<CarePatientSummary, "hospitalName" | "kind">, t?: Translator<"careWellbeing">) =>
  p.hospitalName ?? (t ? t("personal.addedByFamily") : es.personal.addedByFamily)
/** Diagnósticos para leer; «Enfermedad rara» y «otro» suman lo escrito. */
export function diagnosticosTexto(person: CarePerson | null) {
  if (!person) return ""
  const otro = person.conditionOther?.trim() ?? ""
  const lista = person.conditions.map((d) => (d === "Enfermedad rara" && otro ? `${d} (${otro})` : d))
  if (otro && !person.conditions.includes("Enfermedad rara")) lista.push(otro)
  return lista.join(", ")
}
