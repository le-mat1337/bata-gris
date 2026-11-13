// i18n-ignore-file: valores de catálogo que se guardan en español (ADR-042); se muestran con textoCatalogo.
// Listas para elegir en vez de escribir (CU-11, feedback de la CEO del 26/10). Los valores se guardan tal cual:
// no renombrar uno existente sin migrar lo guardado en perfiles e ítems del círculo.
// ADR-042: lo guardado queda en español; cada idioma lo muestra con su mapa (catalogos.en.ts), indexado por el valor
// guardado. Nunca se traduce al escribir ni se pasa por t() (hay valores con puntos). El texto libre se ve tal cual.
import type { AppLocale } from "@/lib/i18n/config"
import { collator } from "@/lib/i18n/format"
import { CATALOGOS_EN } from "./catalogos.en"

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

/** Género del perfil personal (registro y Bienestar). */
export const GENEROS = ["Femenino", "Masculino", "No binario", "Prefiero no decir"]

/** Gustos del perfil personal (registro): el emoji es parte del valor guardado. */
export const GUSTOS = ["📚 leer", "🌿 naturaleza", "🎶 música", "🍳 cocinar", "🧵 tejer", "🚶 caminar", "🎨 manualidades", "🧘 meditación", "📺 series", "🌸 jardín", "✍️ escribir", "🐕 mascotas"]

/** Marca o desmarca una enfermedad: «ninguna» excluye al resto y cualquier otra quita «ninguna». */
export function elegirEnfermedad(actual: string[] | undefined, valor: string): string[] {
  const lista = actual ?? []
  if (lista.includes(valor)) return lista.filter((x) => x !== valor)
  if (valor === "ninguna") return ["ninguna"]
  return [...lista.filter((x) => x !== "ninguna"), valor]
}

export type Catalogo = keyof typeof CATALOGOS_EN
// El español es el idioma de lo guardado: su mapa está vacío y cada valor se muestra tal cual.
const TEXTOS: Record<AppLocale, Record<Catalogo, Record<string, string>>> = {
  "es-AR": { especialidades: {}, enfermedades: {}, diagnosticos: {}, generos: {}, gustos: {} },
  "en-US": CATALOGOS_EN,
}

/** Texto para mostrar de un valor guardado; lo que no está en el catálogo (texto libre) se muestra tal cual. */
export function textoCatalogo(locale: AppLocale, catalogo: Catalogo, valor: string): string {
  return Object.hasOwn(TEXTOS[locale][catalogo], valor) ? TEXTOS[locale][catalogo][valor] : valor
}

/** Opciones para elegir: el valor que se guarda y su texto. Con `alfabetico`, fuera del español se reordenan por el
 *  texto del idioma, dejando primero las `fijas` (en español la lista ya viene ordenada). */
export function opcionesCatalogo(locale: AppLocale, catalogo: Catalogo, lista: readonly string[], { alfabetico = false, fijas = 0 } = {}) {
  const opciones = lista.map((valor) => ({ valor, texto: textoCatalogo(locale, catalogo, valor) }))
  if (!alfabetico || !Object.keys(TEXTOS[locale][catalogo]).length) return opciones
  const orden = collator(locale)
  return [...opciones.slice(0, fijas), ...opciones.slice(fijas).sort((a, b) => orden.compare(a.texto, b.texto))]
}

/** Lista para leer: «otra» se reemplaza por lo escrito, si hay algo escrito. Con `locale`, cada valor en ese idioma. */
export function textoEnfermedades(lista: string[] | undefined, otra: string | undefined, locale?: AppLocale): string {
  const escrita = (otra ?? "").trim()
  return (lista ?? []).map((x) => (x === "otra" && escrita ? escrita : locale ? textoCatalogo(locale, "enfermedades", x) : x)).join(", ")
}

/** Diagnósticos de la persona para leer, en el idioma pedido; «Enfermedad rara» y «otro» suman lo escrito (misma regla
 *  que diagnosticosTexto de lib/care/personal.ts, que sigue en español). */
export function textoDiagnosticos(locale: AppLocale, person: { conditions: string[]; conditionOther: string | null } | null) {
  if (!person) return ""
  const otro = person.conditionOther?.trim() ?? ""
  const lista = person.conditions.map((d) => {
    const texto = textoCatalogo(locale, "diagnosticos", d)
    return d === "Enfermedad rara" && otro ? `${texto} (${otro})` : texto
  })
  if (otro && !person.conditions.includes("Enfermedad rara")) lista.push(otro)
  return lista.join(", ")
}
