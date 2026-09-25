/** Fuente única del catálogo. La migración se genera desde esta lista. */
export const SPECIALTIES = [
  "Alergia e Inmunología",
  "Anatomía Patológica",
  "Anestesiología",
  "Angiología General y Hemodinamia",
  "Cardiología",
  "Cardiología Infantil",
  "Cirugía General",
  "Cirugía Cardiovascular",
  "Cirugía de Cabeza y Cuello",
  "Cirugía de Tórax (Cirugía Torácica)",
  "Cirugía Infantil (Cirugía Pediátrica)",
  "Cirugía Plástica y Reparadora",
  "Cirugía Vascular Periférica",
  "Clínica Médica",
  "Coloproctología",
  "Dermatología",
  "Diagnóstico por Imágenes",
  "Endocrinología",
  "Endocrinología Infantil",
  "Farmacología Clínica",
  "Fisiatría (Medicina Física y Rehabilitación)",
  "Gastroenterología",
  "Gastroenterología Infantil",
  "Genética Médica",
  "Geriatría",
  "Ginecología",
  "Hematología",
  "Hematología Infantil",
  "Hemoterapia e Inmunohematología",
  "Infectología",
  "Infectología Infantil",
  "Medicina del Deporte",
  "Medicina General y/o Medicina de Familia",
  "Medicina Legal",
  "Medicina Nuclear",
  "Medicina del Trabajo",
  "Nefrología",
  "Nefrología Infantil",
  "Neonatología",
  "Neumonología",
  "Neumonología Infantil",
  "Neurocirugía",
  "Neurología",
  "Neurología Infantil",
  "Nutrición",
  "Obstetricia",
  "Oftalmología",
  "Oncología",
  "Oncología Infantil",
  "Ortopedia y Traumatología",
  "Otorrinolaringología",
  "Pediatría",
  "Psiquiatría",
  "Psiquiatría Infanto Juvenil",
  "Radioterapia o Terapia Radiante",
  "Reumatología",
  "Reumatología Infantil",
  "Terapia Intensiva",
  "Terapia Intensiva Infantil",
  "Tocoginecología",
  "Toxicología",
  "Urología",
  "OTRA",
] as const
export function normalizeSpecialty(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase()
}
export function canonicalSpecialty(value: string | null | undefined): string | null {
  if (!value) return null
  return SPECIALTIES.find((s) => normalizeSpecialty(s) === normalizeSpecialty(value)) ?? null
}
export function specialtyLabel(value: string | null | undefined) {
  return (
    canonicalSpecialty(value) ??
    (value?.trim() ? `${value} (histórica, pendiente de normalización)` : "Sin especificar")
  )
}
