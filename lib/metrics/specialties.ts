// i18n-ignore-file: especialidades de derivación que se guardan en español (ADR-042); se muestran con specialtyText.
// Catálogo `referral_specialties` (supabase/migrations/202609250001_metrics.sql): el nombre se guarda tal cual en
// consultations.interconsultation_specialty y metrics_cohort lo devuelve con la forma del catálogo. Cada idioma lo
// muestra con su mapa, indexado por el nombre guardado exacto. Nunca se traduce al escribir ni se pasa por t() (un
// nombre puede tener puntos). «OTRA» la resuelve storedLabel (metrics.labels.otherSpecialty). Lo que no está acá
// (texto histórico o una especialidad nueva sin par) se muestra como se guardó.
import type { AppLocale } from "@/lib/i18n/config"

/** Nombres de EE. UU. (en-US) de las especialidades del catálogo; un valor nuevo en la tabla suma su par acá. */
export const SPECIALTIES_EN: Record<string, string> = {
  "Alergia e Inmunología": "Allergy and immunology",
  "Anatomía Patológica": "Pathology",
  "Anestesiología": "Anesthesiology",
  "Angiología General y Hemodinamia": "Vascular medicine and interventional cardiology",
  "Cardiología": "Cardiology",
  "Cardiología Infantil": "Pediatric cardiology",
  "Cirugía General": "General surgery",
  "Cirugía Cardiovascular": "Cardiovascular surgery",
  "Cirugía de Cabeza y Cuello": "Head and neck surgery",
  "Cirugía de Tórax (Cirugía Torácica)": "Thoracic surgery",
  "Cirugía Infantil (Cirugía Pediátrica)": "Pediatric surgery",
  "Cirugía Plástica y Reparadora": "Plastic and reconstructive surgery",
  "Cirugía Vascular Periférica": "Vascular surgery",
  "Clínica Médica": "Internal medicine",
  "Coloproctología": "Colorectal surgery",
  "Dermatología": "Dermatology",
  "Diagnóstico por Imágenes": "Diagnostic radiology",
  "Endocrinología": "Endocrinology",
  "Endocrinología Infantil": "Pediatric endocrinology",
  "Farmacología Clínica": "Clinical pharmacology",
  "Fisiatría (Medicina Física y Rehabilitación)": "Physical medicine and rehabilitation",
  "Gastroenterología": "Gastroenterology",
  "Gastroenterología Infantil": "Pediatric gastroenterology",
  "Genética Médica": "Medical genetics",
  "Geriatría": "Geriatric medicine",
  "Ginecología": "Gynecology",
  "Hematología": "Hematology",
  "Hematología Infantil": "Pediatric hematology",
  "Hemoterapia e Inmunohematología": "Transfusion medicine",
  "Infectología": "Infectious diseases",
  "Infectología Infantil": "Pediatric infectious diseases",
  "Medicina del Deporte": "Sports medicine",
  "Medicina General y/o Medicina de Familia": "General and family medicine",
  "Medicina Legal": "Forensic medicine",
  "Medicina Nuclear": "Nuclear medicine",
  "Medicina del Trabajo": "Occupational medicine",
  "Nefrología": "Nephrology",
  "Nefrología Infantil": "Pediatric nephrology",
  "Neonatología": "Neonatology",
  "Neumonología": "Pulmonology",
  "Neumonología Infantil": "Pediatric pulmonology",
  "Neurocirugía": "Neurosurgery",
  "Neurología": "Neurology",
  "Neurología Infantil": "Pediatric neurology",
  "Nutrición": "Nutrition",
  "Obstetricia": "Obstetrics",
  "Oftalmología": "Ophthalmology",
  "Oncología": "Oncology",
  "Oncología Infantil": "Pediatric oncology",
  "Ortopedia y Traumatología": "Orthopedics",
  "Otorrinolaringología": "Otolaryngology (ENT)",
  "Pediatría": "Pediatrics",
  "Psiquiatría": "Psychiatry",
  "Psiquiatría Infanto Juvenil": "Child and adolescent psychiatry",
  "Radioterapia o Terapia Radiante": "Radiation oncology",
  "Reumatología": "Rheumatology",
  "Reumatología Infantil": "Pediatric rheumatology",
  "Terapia Intensiva": "Critical care medicine",
  "Terapia Intensiva Infantil": "Pediatric critical care medicine",
  "Tocoginecología": "Obstetrics and gynecology",
  "Toxicología": "Medical toxicology",
  "Urología": "Urology",
}

// El español es el idioma de lo guardado: su mapa está vacío y cada nombre se muestra tal cual.
const TEXTS: Record<AppLocale, Record<string, string>> = { "es-AR": {}, "en-US": SPECIALTIES_EN }

/** Nombre para mostrar de una especialidad guardada; lo que no está en el catálogo se muestra tal cual. */
export function specialtyText(name: string, locale: AppLocale) {
  return Object.hasOwn(TEXTS[locale], name) ? TEXTS[locale][name] : name
}
