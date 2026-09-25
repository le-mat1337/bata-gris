import { countryName } from "./countries"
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
export function documentLabel(
  p: Pick<ExtendedPatient, "document_type" | "document_country"> & { dni?: string | null },
) {
  const label =
    p.document_type === "passport"
      ? "Pasaporte"
      : p.document_type === "other"
        ? "Otro documento"
        : p.document_type === "dni"
          ? "DNI"
          : "Documento"
  return p.dni
    ? `${label} ${p.dni}${p.document_country ? ` · ${countryName(p.document_country)}` : ""}`
    : "Documento no informado"
}
export function contactOwnerLabel(p: ExtendedPatient) {
  return p.no_contact
    ? "Sin contacto disponible"
    : p.contact_owner === "responsible"
      ? `Responsable: ${p.responsible_name || "No informado"} (${p.responsible_relationship || "Vínculo no informado"})`
      : "Paciente"
}
