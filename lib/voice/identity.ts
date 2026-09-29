import { z } from "zod"
import { documentSchema, normalizeDocument, registrationBase } from "@/lib/patients/registration"
import { isValidBirthDate } from "@/lib/consultations/patient"
export const quickIdentitySchema = z
  .object({
    firstName: z.string().trim().min(1).max(150),
    lastName: z.string().trim().max(150),
    noLastName: z.boolean(),
    dni: z.string().max(50),
    documentType: z.enum(["dni", "passport", "other"]),
    documentCountry: z.string().max(2),
    birthDate: z.string().max(10),
    gender: registrationBase.shape.gender,
  })
  .strict()
  .superRefine((v, ctx) => {
    if ((!v.lastName && !v.noLastName) || (v.lastName && v.noLastName))
      ctx.addIssue({ code: "custom", message: "Completá apellido o elegí Sin apellido" })
    if (v.dni) {
      const result = documentSchema.safeParse({ ...v, documentUnknown: false })
      if (!result.success) result.error.issues.forEach((i) => ctx.addIssue(i))
    }
    if (v.birthDate && !isValidBirthDate(v.birthDate))
      ctx.addIssue({ code: "custom", message: "Fecha de nacimiento inválida" })
    if (!v.dni && !v.birthDate)
      ctx.addIssue({
        code: "custom",
        message:
          "Ingresá documento o fecha de nacimiento",
      })
  })
export type QuickIdentity = z.infer<typeof quickIdentitySchema>

export const quickStartSchema = z
  .object({
    operationId: z.string().uuid(),
    identity: quickIdentitySchema,
    confirmedMatches: z.array(z.string().uuid()).max(100),
  })
  .strict()
export function quickPatient(v: z.infer<typeof quickIdentitySchema>) {
  return {
    first_name: v.firstName,
    last_name: v.lastName || null,
    full_name: [v.firstName, v.lastName].filter(Boolean).join(" "),
    no_last_name: v.noLastName,
    dni: normalizeDocument(v.dni) || null,
    document_type: v.documentType,
    document_country: v.dni ? v.documentCountry : null,
    birth_date: v.birthDate || null,
    gender: v.gender,
  }
}
