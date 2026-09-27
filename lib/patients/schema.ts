import { z } from "zod"
import { isValidBirthDate } from "@/lib/consultations/patient"

export const patientInputSchema = z
  .object({
    firstName: z.string().trim().max(150).optional(),
    lastName: z.string().trim().max(150).optional(),
    fullName: z.string().trim().max(300).optional(),
    dni: z.string().trim().max(50).optional(),
    birthDate: z
      .string()
      .trim()
      .refine((value) => value === "" || isValidBirthDate(value), { message: "Fecha de nacimiento inválida" })
      .optional(),
    gender: z.enum(["female", "male", "non_binary", "other", "unknown"]).optional(),
    nationality: z.string().trim().max(100).optional(),
    address: z.string().trim().max(300).optional(),
    locality: z.string().trim().max(150).optional(),
    country: z.string().trim().max(100).optional(),
    postalCode: z.string().trim().max(20).optional(),
    phone: z.string().trim().max(50).optional(),
    email: z.union([z.literal(""), z.string().trim().max(200).email()]).optional(),
    coverage: z.string().trim().max(300).optional(),
    coverageStatus: z.enum(["with_coverage", "without_coverage", "unknown"]).optional(),
    complementaryStudies: z.string().trim().max(5000).optional(),
  })
  .strict()

export const patientChoiceSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("anonymous") }).strict(),
  z.object({ kind: z.literal("existing"), patientId: z.string().uuid() }).strict(),
  z
    .object({
      kind: z.literal("new"),
      data: patientInputSchema,
      confirmDocumentMatch: z.boolean().optional(),
    })
    .strict(),
])
export const consultationPayloadSchema = z
  .object({ patient: patientChoiceSchema, operationId: z.string().uuid().optional() })
  .strict()
export type PatientChoice = z.infer<typeof patientChoiceSchema>
export const patientCreateSchema = z
  .object({ data: patientInputSchema, confirmDocumentMatch: z.boolean().optional() })
  .strict()
export const patientEditSchema = z
  .object({
    data: patientInputSchema,
    version: z.number().int().positive(),
    confirmDocumentMatch: z.boolean().optional(),
  })
  .strict()
