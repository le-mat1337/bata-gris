import { frequencyLabel, missingInformation, momentText, type InstructionContent, type InstructionsT } from "./instructions"
import { newsCategoryLabel, newsWhenText, type NewsContent } from "./news"
import type { SummarySection, SummaryTranslator } from "./summary-presentation"
import { spokenDay, type AssistT, type CareLocale } from "./assistance"
import type { AppLocale } from "@/lib/i18n/config"
// Lectura de una indicación y de una novedad (ADR-042): los rótulos salen de careAssist.speech con el traductor de quien
// escucha; la frecuencia y los faltantes, de careInstructions (frequencyLabel, missingInformation), y la categoría y el
// momento de la novedad, de careSummaries (newsCategoryLabel, newsWhenText): los mismos textos que la pantalla.
export type InstructionSpeechT = { assist: AssistT; instructions: InstructionsT }
export type NewsSpeechT = { assist: AssistT; summaries: SummaryTranslator }
// `locale` es el idioma efectivo de la voz (useCareLocale): solo decide cómo se leen las fechas.
export function instructionSpeech(c: InstructionContent, { assist: t, instructions }: InstructionSpeechT, locale: CareLocale): SummarySection[] {
  const m = c.medication
  const f = t("speech.notInformedF"), mm = t("speech.notInformedM")
  return [
    { title: t("speech.instruction.received"), lines: [c.receivedText || t("speech.instruction.receivedMissing")] },
    ...(m ? [
      { title: t("speech.instruction.medication"), lines: [t("speech.instruction.name", { name: m.name }), t("speech.instruction.dose", { dose: m.dose || f }), t("speech.instruction.unit", { unit: m.unit || f })] },
      { title: t("speech.instruction.plan"), lines: [
        t("speech.instruction.frequency", { frequency: String(m.frequency === "custom" ? m.customFrequency : m.frequency ? frequencyLabel(m.frequency, instructions) : f) }),
        t("speech.instruction.moment", { moment: momentText(m.moment, instructions) || mm }),
        t("speech.instruction.period", { start: m.startDate ? spokenDay(m.startDate, locale) : mm, end: m.endDate ? spokenDay(m.endDate, locale) : mm, days: m.durationDays === null || m.durationDays === undefined ? t("speech.notInformedPl") : String(m.durationDays) }),
      ] },
    ] : []),
    { title: t("speech.instruction.source"), lines: [t("speech.instruction.sourceLine", { source: c.source || f }), t("speech.instruction.professional", { professional: c.professional || mm }), t("speech.instruction.indicationDate", { date: c.indicationDate ? spokenDay(c.indicationDate, locale) : f })] },
    ...(c.note ? [{ title: t("speech.instruction.note"), lines: [c.note] }] : []),
    { title: t("speech.instruction.missingTitle"), lines: [t("speech.instruction.missing", { fields: missingInformation(c, instructions).join(", ") || t("speech.instruction.missingNone") }), t("speech.instruction.reviewed")] },
  ]
}
// `locale` es el de la interfaz, como newsWhenText en la pantalla y el resumen.
export function newsSpeech(c: NewsContent, { assist: t, summaries }: NewsSpeechT, locale: AppLocale): SummarySection[] {
  return [{ title: newsCategoryLabel(summaries, c.category), lines: [c.text, newsWhenText(c, summaries, locale), ...(c.questionState ? [c.questionState === "pending" ? t("speech.news.questionPending") : t("speech.news.questionResolved")] : []), c.instructionId ? t("speech.news.linked", { version: String(c.sourceVersion) }) : t("speech.news.unlinked"), t("speech.news.noNotify")] }]
}
