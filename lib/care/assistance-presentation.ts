import { frequencies, missingInformation, type InstructionContent } from "./instructions"
import { newsCategories, newsWhen, type NewsContent } from "./news"
import type { SummarySection } from "./summary-presentation"
import { assistSpanish, spokenDay, type AssistT, type CareLocale } from "./assistance"
// Lectura de una indicación y de una novedad (ADR-042): los rótulos salen de careAssist.speech con el traductor de quien
// escucha. `t` es opcional solo mientras instruction-summary, provenance y summaries-panel no lo pasen.
// Al integrar: la frecuencia y los faltantes pasan a frequencyLabel/missingInformation con el traductor de
// careInstructions, y la categoría y el momento de la novedad a newsCategoryLabel/newsWhenText de careSummaries.
export function instructionSpeech(c: InstructionContent, t: AssistT = assistSpanish, locale: CareLocale = "es-AR"): SummarySection[] {
  const m = c.medication
  const f = t("speech.notInformedF"), mm = t("speech.notInformedM")
  return [
    { title: t("speech.instruction.received"), lines: [c.receivedText || t("speech.instruction.receivedMissing")] },
    ...(m ? [
      { title: t("speech.instruction.medication"), lines: [t("speech.instruction.name", { name: m.name }), t("speech.instruction.dose", { dose: m.dose || f }), t("speech.instruction.unit", { unit: m.unit || f })] },
      { title: t("speech.instruction.plan"), lines: [
        t("speech.instruction.frequency", { frequency: String(m.frequency === "custom" ? m.customFrequency : m.frequency ? frequencies[m.frequency] : f) }),
        t("speech.instruction.moment", { moment: m.moment || mm }),
        t("speech.instruction.period", { start: m.startDate ? spokenDay(m.startDate, locale) : mm, end: m.endDate ? spokenDay(m.endDate, locale) : mm, days: m.durationDays === null || m.durationDays === undefined ? t("speech.notInformedPl") : String(m.durationDays) }),
      ] },
    ] : []),
    { title: t("speech.instruction.source"), lines: [t("speech.instruction.sourceLine", { source: c.source || f }), t("speech.instruction.professional", { professional: c.professional || mm }), t("speech.instruction.indicationDate", { date: c.indicationDate ? spokenDay(c.indicationDate, locale) : f })] },
    ...(c.note ? [{ title: t("speech.instruction.note"), lines: [c.note] }] : []),
    { title: t("speech.instruction.missingTitle"), lines: [t("speech.instruction.missing", { fields: missingInformation(c).join(", ") || t("speech.instruction.missingNone") }), t("speech.instruction.reviewed")] },
  ]
}
export function newsSpeech(c: NewsContent, t: AssistT = assistSpanish): SummarySection[] {
  return [{ title: newsCategories[c.category], lines: [c.text, newsWhen(c), ...(c.questionState ? [c.questionState === "pending" ? t("speech.news.questionPending") : t("speech.news.questionResolved")] : []), c.instructionId ? t("speech.news.linked", { version: String(c.sourceVersion) }) : t("speech.news.unlinked"), t("speech.news.noNotify")] }]
}
