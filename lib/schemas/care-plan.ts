import { z } from "zod"
import { parseIsoDate } from "@/lib/consultations/follow-up"
import { SPECIALTIES } from "@/lib/consultations/specialties"

// Optional extension on v2; historical results retain their original shape.
// The note for follow-up is medicalResult.seguimiento (one source of truth).
export const carePlanSchema = z
  .object({
    followUpRequired: z.boolean().nullable(),
    followUpDate: z.string().max(10).nullable(),
    referralDecision: z.enum(["pending", "accepted", "dismissed", "not_applicable"]),
    referralSpecialty: z.string().max(200),
    referralNote: z.string().max(2000),
  })
  .strict()
export type CarePlan = z.infer<typeof carePlanSchema>
export const emptyCarePlan = (): CarePlan => ({
  followUpRequired: null,
  followUpDate: null,
  referralDecision: "pending",
  referralSpecialty: "",
  referralNote: "",
})
export function carePlanComplete(plan: CarePlan) {
  return (
    plan.followUpRequired !== null &&
    (!plan.followUpRequired || !!(plan.followUpDate && parseIsoDate(plan.followUpDate))) &&
    plan.referralDecision !== "pending" &&
    (plan.referralDecision !== "accepted" ||
      (SPECIALTIES.some((s) => s === plan.referralSpecialty) && !!plan.referralNote.trim()))
  )
}
export function carePlanText(plan: CarePlan) {
  return `Seguimiento previsto: ${plan.followUpRequired === null ? "Pendiente" : plan.followUpRequired ? plan.followUpDate || "Fecha pendiente" : "No requiere"}. La fecha no reserva un turno.\nDerivación: ${plan.referralDecision === "accepted" ? `${plan.referralSpecialty} · ${plan.referralNote}` : plan.referralDecision === "dismissed" ? "Sugerencia descartada por el médico" : plan.referralDecision === "not_applicable" ? "No indicada por el médico" : "Pendiente"}`
}
