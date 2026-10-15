import { frequencies, missingInformation, type InstructionContent } from "./instructions"
import { newsCategories, newsWhen, type NewsContent } from "./news"
import type { SummarySection } from "./summary-presentation"
import type { CareLocale } from "./assistance"
import { spokenDay } from "./assistance"
export function instructionSpeech(c: InstructionContent, locale: CareLocale = "es-AR"): SummarySection[] {
  const m = c.medication
  return [
    { title: "Información recibida", lines: [c.receivedText || "Texto recibido no informado"] },
    ...(m ? [
      { title: "Medicamento y cantidad", lines: [`Nombre: ${m.name}`, `Dosis o cantidad: ${m.dose || "No informada"}`, `Unidad: ${m.unit || "No informada"}`] },
      { title: "Pauta recibida", lines: [`Frecuencia: ${m.frequency === "custom" ? m.customFrequency : m.frequency ? frequencies[m.frequency] : "No informada"}`, `Momento o condiciones: ${m.moment || "No informado"}`, `Inicio: ${m.startDate ? spokenDay(m.startDate,locale) : "No informado"}. Fin: ${m.endDate ? spokenDay(m.endDate,locale) : "No informado"}. Días: ${m.durationDays ?? "No informados"}.`] },
    ] : []),
    { title: "Fuente declarada", lines: [`Fuente: ${c.source || "No informada"}`, `Profesional declarado: ${c.professional || "No informado"}`, `Fecha de indicación: ${c.indicationDate ? spokenDay(c.indicationDate,locale) : "No informada"}`] },
    ...(c.note ? [{ title: "Nota compartida", lines: [c.note] }] : []),
    { title: "Datos faltantes y revisión", lines: [`Sin informar: ${missingInformation(c).join(", ") || "Ninguno de los campos previstos"}.`, "Carga familiar revisada. No es una validación médica dentro de BataGris. No se organiza seguimiento automáticamente."] },
  ]
}
export function newsSpeech(c: NewsContent): SummarySection[] {
  return [{ title: newsCategories[c.category], lines: [c.text, newsWhen(c), ...(c.questionState ? [c.questionState === "pending" ? "Pregunta pendiente" : "Resuelta según declaración"] : []), c.instructionId ? `Vinculada a una indicación, versión ${c.sourceVersion}. El vínculo no cambia su resultado.` : "Sin vínculo a una indicación.", "Registrar no notifica al médico."] }]
}
