import { countryName } from "./countries"
import { spanishText, type PatientsT, type PatientText } from "./text"
export type ExtendedPatient = {
  document_type?: string | null
  document_country?: string | null
  document_unknown?: boolean
  nationalities?: string[]
  apartment?: string | null
  no_last_name?: boolean
  birth_date_unknown?: boolean
  no_contact?: boolean
  contact_owner?: string | null
  responsible_name?: string | null
  responsible_relationship?: string | null
  phone_country?: string | null
  coverage_name_unknown?: boolean
}
export const EXTENDED_PATIENT_COLUMNS =
  "document_type,document_country,document_unknown,nationalities,apartment,no_last_name,birth_date_unknown,no_contact,contact_owner,responsible_name,responsible_relationship,phone_country,coverage_name_unknown"

/** Rótulo del tipo de documento guardado («DNI», «Pasaporte», …); sin tipo conocido, «Documento». */
export function documentTypeLabel(type: string | null | undefined, t: PatientsT) {
  return type === "passport" || type === "other" || type === "dni" ? t(`document.types.${type}`) : t("document.types.generic")
}
export function documentLabel(
  p: Pick<ExtendedPatient, "document_type" | "document_country"> & { dni?: string | null },
  { t, locale }: PatientText = spanishText(),
) {
  const label = documentTypeLabel(p.document_type, t)
  return p.dni
    ? `${label} ${p.dni}${p.document_country ? ` · ${countryName(p.document_country, locale)}` : ""}`
    : t("document.notRecorded")
}
/** «Paciente» o «Responsable: nombre (vínculo)»; sin contacto, «Sin contacto disponible». */
export function contactOwnerLabel(p: ExtendedPatient, t: PatientsT = spanishText().t) {
  return p.no_contact
    ? t("contact.none")
    : p.contact_owner === "responsible"
      ? t("contact.responsible", {
          name: p.responsible_name || t("shared.notRecorded"),
          relationship: p.responsible_relationship || t("contact.relationshipNotRecorded"),
        })
      : t("contact.patient")
}
