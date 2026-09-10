import { z } from "zod"
import { isValidBirthDate } from "@/lib/consultations/patient"

export const consultationPayloadSchema = z
  .object({
    patient: z
      .object({
        firstName: z.string().trim().max(150).optional(),
        lastName: z.string().trim().max(150).optional(),
        fullName: z.string().trim().max(300).optional(),
        dni: z.string().trim().max(50).optional(),
        birthDate: z
          .string()
          .trim()
          .refine((value) => isValidBirthDate(value), { message: "Fecha de nacimiento inválida" })
          .optional(),
        gender: z.enum(["female", "male", "non_binary", "other", "unknown"]).optional(),
        nationality: z.string().trim().max(100).optional(),
        address: z.string().trim().max(300).optional(),
        locality: z.string().trim().max(150).optional(),
        country: z.string().trim().max(100).optional(),
        postalCode: z.string().trim().max(20).optional(),
        phone: z.string().trim().max(50).optional(),
        email: z.string().trim().max(200).email().optional(),
        coverage: z.string().trim().max(300).optional(),
        coverageStatus: z.enum(["with_coverage", "without_coverage", "unknown"]).optional(),
        complementaryStudies: z.string().trim().max(5000).optional(),
      })
      .strict()
      .optional(),
  })
  .strict()


export const draftPatientPayloadSchema = consultationPayloadSchema.required()
