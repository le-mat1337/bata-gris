// Listas para elegir en vez de escribir (CU-11, feedback de la CEO del 26/10). Los valores se guardan tal cual:
// no renombrar uno existente sin migrar lo guardado en perfiles e ítems del círculo.

/** Especialidades del médico/a: la más común primero, después en orden alfabético. */
export const ESPECIALIDADES = [
  "Clínico/a general", "Médico/a de familia", "Cardiólogo/a", "Cirujano/a", "Cirujano/a de trasplante", "Coordinador/a de trasplante",
  "Cuidados paliativos", "Dermatólogo/a", "Endocrinólogo/a", "Enfermería", "Fonoaudiología", "Gastroenterólogo/a", "Geriatra",
  "Ginecólogo/a", "Hematólogo/a", "Hepatólogo/a", "Infectólogo/a", "Kinesiología", "Nefrólogo/a", "Neumólogo/a", "Neurólogo/a",
  "Nutrición", "Odontólogo/a", "Oftalmólogo/a", "Oncólogo/a", "Otorrinolaringólogo/a", "Pediatra", "Psicólogo/a", "Psiquiatra",
  "Reumatólogo/a", "Terapia ocupacional", "Trabajador/a social", "Traumatólogo/a", "Urólogo/a",
]

/** Enfermedades propias de quien cuida (prototipo de la CEO). «ninguna» se ofrece aparte; «otra» abre un texto. */
export const ENFERMEDADES_PROPIAS = [
  "presión alta", "diabetes", "colesterol", "hipotiroidismo", "ansiedad / depresión", "migraña", "asma", "problemas cardíacos",
  "artritis / artrosis", "esclerosis múltiple", "epoc / problemas respiratorios", "otra",
]

/** Diagnósticos de la persona cuidada (prototipo, paso «tu familiar»). «Otro» se escribe aparte. */
export const DIAGNOSTICOS = [
  "Alzheimer", "Parkinson", "Demencia", "Diabetes", "Hipertensión", "ACV / secuelas", "Cáncer", "Insuficiencia cardíaca",
  "Insuficiencia renal", "EPOC / enf. respiratoria", "Artritis / artrosis", "Osteoporosis", "Pérdida de audición", "Pérdida de visión",
  "Movilidad reducida", "Enfermedad rara",
]

/** Marca o desmarca una enfermedad: «ninguna» excluye al resto y cualquier otra quita «ninguna». */
export function elegirEnfermedad(actual: string[] | undefined, valor: string): string[] {
  const lista = actual ?? []
  if (lista.includes(valor)) return lista.filter((x) => x !== valor)
  if (valor === "ninguna") return ["ninguna"]
  return [...lista.filter((x) => x !== "ninguna"), valor]
}

/** Lista para leer: «otra» se reemplaza por lo escrito, si hay algo escrito. */
export function textoEnfermedades(lista: string[] | undefined, otra: string | undefined): string {
  const escrita = (otra ?? "").trim()
  return (lista ?? []).map((x) => (x === "otra" && escrita ? escrita : x)).join(", ")
}
