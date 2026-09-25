import { z } from "zod"
import { parsePhoneNumberFromString } from "libphonenumber-js"
import {
  initialRegistration,
  registrationSchema,
  registrationRow,
  registrationPayload,
  STEP_FIELDS,
  type Registration,
} from "./registration"
import { isCountry } from "./countries"
import type { ConsultationPatient } from "@/lib/consultations/types"

export type PatientDetails = ConsultationPatient & { admin_version: number }
export const DETAIL_TABS = ["Identificación", "Contacto y domicilio", "Cobertura"]
export const registrationColumns: Record<keyof Registration, string> = {
  firstName: "first_name",
  lastName: "last_name",
  noLastName: "no_last_name",
  documentType: "document_type",
  documentCountry: "document_country",
  dni: "dni",
  documentUnknown: "document_unknown",
  birthDate: "birth_date",
  birthDateUnknown: "birth_date_unknown",
  gender: "gender",
  nationalities: "nationalities",
  phoneCountry: "phone_country",
  phone: "phone",
  email: "email",
  noContact: "no_contact",
  contactOwner: "contact_owner",
  responsibleName: "responsible_name",
  responsibleRelationship: "responsible_relationship",
  country: "country",
  locality: "locality",
  address: "address",
  apartment: "apartment",
  postalCode: "postal_code",
  coverageStatus: "coverage_status",
  coverage: "coverage",
  coverageNameUnknown: "coverage_name_unknown",
}
export function detailsInput(p: PatientDetails): Registration {
  const record = p as unknown as Record<string, unknown>
  const v = Object.fromEntries(
    Object.entries(registrationColumns).map(([key, col]) => [
      key,
      record[col] ?? initialRegistration[key as keyof Registration],
    ]),
  ) as Registration
  v.documentUnknown = !p.dni
  v.birthDateUnknown = !p.birth_date
  v.noContact = !p.phone && !p.email
  v.phoneCountry ||= p.phone ? parsePhoneNumberFromString(p.phone)?.country || "" : ""
  v.coverageStatus ||= p.coverage ? "with_coverage" : "unknown"
  v.coverageNameUnknown = v.coverageStatus === "with_coverage" && !p.coverage
  // Historical free text is shown separately; never invent a country code or split a name.
  if (!isCountry(v.country)) v.country = ""
  return registrationPayload(v)
}
export const detailsRequestSchema = z
  .object({
    registration: z.record(z.unknown()),
    version: z.number().int().positive(),
    complementaryStudies: z.string().max(5000),
    confirmDocumentMatch: z.boolean().default(false),
  })
  .strict()
/** Apply the registration rules to modified groups; incomplete historical groups can remain untouched. */
export function validateDetails(value: Registration, original: Registration) {
  const parsed = registrationSchema.safeParse(value)
  if (parsed.success) return {}
  const changed = STEP_FIELDS.filter((group) =>
    group.some((k) => JSON.stringify(value[k]) !== JSON.stringify(original[k])),
  )
  return Object.fromEntries(
    parsed.error.issues
      .filter((i) => changed.some((group) => group.includes(i.path[0] as keyof Registration)))
      .map((i) => [i.path[0], i.message]),
  )
}
export function detailsUpdate(value: Registration, original: Registration) {
  // Preserve every untouched value, including historical free-text nationalities and addresses.
  const changed = (Object.keys(registrationColumns) as (keyof Registration)[]).filter(
    (key) => JSON.stringify(value[key]) !== JSON.stringify(original[key]),
  )
  // An unchanged historical telephone must not be reparsed as part of another edit.
  const mapped = registrationRow({
    ...value,
    phone: changed.includes("phone") ? value.phone : "",
  }) as Record<string, unknown>
  const update: Record<string, unknown> = {}
  for (const key of changed) update[registrationColumns[key]] = mapped[registrationColumns[key]]
  if (changed.includes("firstName") || changed.includes("lastName"))
    update.full_name = mapped.full_name
  if (changed.includes("nationalities")) update.nationality = mapped.nationality
  return update
}
