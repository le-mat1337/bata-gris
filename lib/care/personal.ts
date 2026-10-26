import { z } from "zod"
import type { CarePatientSummary, CarePerson } from "./contracts"

// CU-11 (feedback de la CEO, 26/10/2026): «agregar a una nueva persona si me toca cuidarla». La cuenta de
// cuidado la carga sin pasar por un hospital y queda como cuidador/a; los integrantes activos corrigen sus datos.
const uuid = z.string().uuid()
const hoy = () => new Date().toLocaleDateString("en-CA")
const nacimiento = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((d) => !Number.isNaN(Date.parse(d + "T12:00:00Z")) && d >= "1900-01-01" && d <= hoy(), "Fecha de nacimiento no válida")
const diagnosticos = z
  .array(z.string().trim().min(1).max(60))
  .max(20)
  .refine((l) => new Set(l.map((x) => x.toLowerCase())).size === l.length, "Diagnóstico repetido")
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

export const personalMessages: Record<string, string> = {
  unavailable: "Acceso no disponible",
  invalid: "Revisá los datos.",
  operation_conflict: "Ese pedido ya se usó con otros datos. Volvé a revisar antes de seguir.",
  personal_limit: "Ya cargaste 10 personas. Para sumar otra, escribinos.",
  no_email: "Tu cuenta no tiene un correo válido para quedar como cuidador/a. Escribinos.",
  version_conflict: "Otra persona del círculo cambió estos datos. Volvé a abrirlos para ver lo último.",
  hospital_circle: "Los datos de la ficha del hospital los corrige el hospital. Acá podés cambiar cómo la llamás.",
  personal_circle: "El resumen para el médico del hospital no está disponible para personas cargadas por la familia.",
}

export const esPersonal = (p: Pick<CarePatientSummary, "kind">) => p.kind === "personal"
/** Dónde está la persona: el hospital, o que la cargó la familia. */
export const lugarDe = (p: Pick<CarePatientSummary, "hospitalName" | "kind">) => p.hospitalName ?? "Cargada por la familia"
/** Diagnósticos para leer; «Enfermedad rara» y «otro» suman lo escrito. */
export function diagnosticosTexto(person: CarePerson | null) {
  if (!person) return ""
  const otro = person.conditionOther?.trim() ?? ""
  const lista = person.conditions.map((d) => (d === "Enfermedad rara" && otro ? `${d} (${otro})` : d))
  if (otro && !person.conditions.includes("Enfermedad rara")) lista.push(otro)
  return lista.join(", ")
}
