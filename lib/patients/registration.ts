import { z } from "zod"
import { parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js/max"
import { isCountry, countryName } from "./countries"
import { isValidBirthDate } from "@/lib/consultations/patient"

const text = (max: number) => z.string().trim().max(max, `Usá hasta ${max} caracteres`).default("")
const country = z
  .string()
  .refine((v) => !v || isCountry(v), "Seleccioná un país del catálogo")
  .default("")
export const documentSchema = z
  .object({
    documentType: z.enum(["dni", "passport", "other"]),
    documentCountry: country,
    dni: text(50),
    documentUnknown: z.boolean().default(false),
  })
  .superRefine((v, ctx) => {
    if (v.documentUnknown) {
      if (v.dni || v.documentCountry)
        ctx.addIssue({
          code: "custom",
          path: ["dni"],
          message: "El documento no informado debe quedar vacío",
        })
      return
    }
    if (!v.documentCountry)
      ctx.addIssue({
        code: "custom",
        path: ["documentCountry"],
        message: "Seleccioná el país emisor",
      })
    const number = normalizeDocument(v.dni)
    const valid =
      v.documentType === "dni" && v.documentCountry === "AR"
        ? /^\d{7,8}$/.test(number)
        : /^[\p{L}\p{N}]{3,30}$/u.test(number)
    if (!valid)
      ctx.addIssue({
        code: "custom",
        path: ["dni"],
        message:
          v.documentType === "dni" && v.documentCountry === "AR"
            ? "Ingresá un DNI de 7 u 8 dígitos"
            : "Ingresá entre 3 y 30 letras o números",
      })
  })
export function normalizeDocument(value: string) {
  return value.replace(/[.\s-]/g, "").toUpperCase()
}
export const registrationBase = z
  .object({
    firstName: text(150).transform((v) => v.replace(/\s+/g, " ")),
    lastName: text(150).transform((v) => v.replace(/\s+/g, " ")),
    noLastName: z.boolean().default(false),
    documentType: z.enum(["dni", "passport", "other"]).default("dni"),
    documentCountry: country,
    dni: text(50),
    documentUnknown: z.boolean().default(false),
    birthDate: text(10),
    birthDateUnknown: z.boolean().default(false),
    gender: z.enum(["female", "male", "non_binary", "other", "unknown"]).default("unknown"),
    nationalities: z.array(z.string().refine(isCountry, "País inválido")).max(20).default([]),
    phoneCountry: country,
    phone: text(50),
    email: text(200),
    noContact: z.boolean().default(false),
    contactOwner: z.enum(["patient", "responsible"]).default("patient"),
    responsibleName: text(300),
    responsibleRelationship: text(100),
    country,
    locality: text(150),
    address: text(300),
    apartment: text(100),
    postalCode: text(20),
    coverageStatus: z.enum(["with_coverage", "without_coverage", "unknown", ""]).default(""),
    coverage: text(300),
    coverageNameUnknown: z.boolean().default(false),
  })
  .strict()
export type Registration = z.infer<typeof registrationBase>
export const initialRegistration: Registration = registrationBase.parse({})
export const registrationSchema = registrationBase.superRefine((v, ctx) => {
  const issue = (key: keyof Registration, message: string) =>
    ctx.addIssue({ code: "custom", path: [key], message })
  if (!v.firstName) issue("firstName", "Ingresá el nombre")
  if (!v.lastName && !v.noLastName) issue("lastName", "Ingresá el apellido o indicá Sin apellido")
  if (v.noLastName && v.lastName) issue("lastName", "Sin apellido requiere apellido vacío")
  const doc = documentSchema.safeParse(v)
  if (!doc.success) doc.error.issues.forEach((i) => ctx.addIssue(i))
  if (!v.birthDateUnknown && !isValidBirthDate(v.birthDate))
    issue(
      "birthDate",
      "Ingresá una fecha real, no futura (día/mes/año), o indicá Fecha no informada",
    )
  if (v.birthDateUnknown && v.birthDate)
    issue("birthDate", "La fecha no informada debe quedar vacía")
  if (v.noContact) {
    if (
      v.phone ||
      v.email ||
      v.contactOwner !== "patient" ||
      v.responsibleName ||
      v.responsibleRelationship
    )
      issue("phone", "Sin contacto requiere datos de contacto vacíos")
  } else {
    if (!v.phone && !v.email)
      issue("phone", "Ingresá un teléfono o email, o indicá Sin contacto disponible")
    if (v.phone) {
      const phone = parsePhoneNumberFromString(v.phone, {
        defaultCountry: v.phoneCountry as CountryCode,
        extract: false,
      })
      if (!v.phoneCountry) issue("phoneCountry", "Seleccioná el país del teléfono")
      if (!phone?.isValid() || (phone.country && phone.country !== v.phoneCountry))
        issue("phone", "Revisá el número y el país del teléfono")
    }
    if (v.email && !z.string().email().safeParse(v.email).success)
      issue("email", "Ingresá un email válido")
    if (v.contactOwner === "responsible") {
      if (!v.responsibleName) issue("responsibleName", "Ingresá el nombre del responsable")
      if (!v.responsibleRelationship)
        issue("responsibleRelationship", "Indicá el vínculo con el paciente")
    } else if (v.responsibleName || v.responsibleRelationship)
      issue("responsibleName", "El contacto del paciente no debe tener responsable")
  }
  if ((v.address || v.locality || v.apartment || v.postalCode) && !v.country)
    issue("country", "Seleccioná el país del domicilio")
  const postalRules: Record<string, RegExp> = {
    AR: /^(\d{4}|[A-Z]\d{4}[A-Z]{3})$/i,
    US: /^\d{5}(-\d{4})?$/,
    BR: /^\d{5}-?\d{3}$/,
    ES: /^\d{5}$/,
    CA: /^[A-Z]\d[A-Z] ?\d[A-Z]\d$/i,
  }
  if (
    v.postalCode &&
    !(postalRules[v.country] || /^[\p{L}\p{N}][\p{L}\p{N}\s-]{0,19}$/u).test(v.postalCode)
  )
    issue("postalCode", "Revisá el código postal para el país seleccionado")
  if (!v.coverageStatus) issue("coverageStatus", "Elegí una situación de cobertura")
  if (v.coverageStatus === "with_coverage" && !v.coverage && !v.coverageNameUnknown)
    issue("coverage", "Ingresá la cobertura o indicá Nombre no informado")
  if ((v.coverageStatus !== "with_coverage" || v.coverageNameUnknown) && v.coverage)
    issue("coverage", "El nombre de cobertura debe quedar vacío")
})
/** El borrador conserva lo escrito; el payload excluye los valores desactivados. */
export function registrationPayload(v: Registration): Registration {
  return {
    ...v,
    lastName: v.noLastName ? "" : v.lastName,
    dni: v.documentUnknown ? "" : v.dni,
    documentCountry: v.documentUnknown ? "" : v.documentCountry,
    birthDate: v.birthDateUnknown ? "" : v.birthDate,
    phone: v.noContact ? "" : v.phone,
    email: v.noContact ? "" : v.email,
    phoneCountry: v.noContact ? "" : v.phoneCountry,
    contactOwner: v.noContact ? "patient" : v.contactOwner,
    responsibleName: v.noContact || v.contactOwner === "patient" ? "" : v.responsibleName,
    responsibleRelationship:
      v.noContact || v.contactOwner === "patient" ? "" : v.responsibleRelationship,
    coverage: v.coverageStatus !== "with_coverage" || v.coverageNameUnknown ? "" : v.coverage,
    coverageNameUnknown: v.coverageStatus === "with_coverage" && v.coverageNameUnknown,
  }
}
export const registrationRequestSchema = z
  .object({
    data: registrationSchema,
    attemptId: z.string().uuid(),
    confirmedMatchIds: z.array(z.string().uuid()).max(100).default([]),
  })
  .strict()
export const STEP_FIELDS: (keyof Registration)[][] = [
  [
    "firstName",
    "lastName",
    "noLastName",
    "documentType",
    "documentCountry",
    "dni",
    "documentUnknown",
    "birthDate",
    "birthDateUnknown",
    "gender",
    "nationalities",
  ],
  [
    "phoneCountry",
    "phone",
    "email",
    "noContact",
    "contactOwner",
    "responsibleName",
    "responsibleRelationship",
    "country",
    "locality",
    "address",
    "apartment",
    "postalCode",
  ],
  ["coverageStatus", "coverage", "coverageNameUnknown"],
]
export function registrationRow(v: Registration) {
  const nullable = (s: string) => s.trim() || null
  return {
    first_name: v.firstName,
    last_name: nullable(v.lastName),
    full_name: [v.firstName, v.lastName].filter(Boolean).join(" "),
    dni: nullable(normalizeDocument(v.dni)),
    document_type: v.documentType,
    document_country: nullable(v.documentCountry),
    document_unknown: v.documentUnknown,
    no_last_name: v.noLastName,
    birth_date: nullable(v.birthDate),
    birth_date_unknown: v.birthDateUnknown,
    gender: v.gender,
    nationalities: [...new Set(v.nationalities)],
    nationality: v.nationalities.map(countryName).join(", ") || null,
    phone: v.phone
      ? parsePhoneNumberFromString(v.phone, {
          defaultCountry: v.phoneCountry as CountryCode,
          extract: false,
        })!.number
      : null,
    phone_country: nullable(v.phoneCountry),
    email: nullable(v.email),
    no_contact: v.noContact,
    contact_owner: v.contactOwner,
    responsible_name: nullable(v.responsibleName),
    responsible_relationship: nullable(v.responsibleRelationship),
    country: nullable(v.country),
    locality: nullable(v.locality),
    address: nullable(v.address),
    apartment: nullable(v.apartment),
    postal_code: nullable(v.postalCode.toUpperCase()),
    coverage_status: v.coverageStatus,
    coverage: nullable(v.coverage),
    coverage_name_unknown: v.coverageNameUnknown,
  }
}
