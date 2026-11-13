import type { AppLocale } from "@/lib/i18n/config"
import type { Translator } from "@/lib/i18n/types"

// Texto del espacio «patients» (ADR-042): las funciones de presentación reciben el traductor y su idioma.
// Cliente: usePatientText() (components/patients/use-patient-text.ts). Servidor: getTranslations("patients") y
// getLocale(). Sin pedido: translator(locale, "patients").
export type PatientsT = Translator<"patients">
export type PatientText = { t: PatientsT; locale: AppLocale }
