import { useLocale, useTranslations } from "next-intl"
import {
  frequencyLabel,
  missingInformation,
  momentText,
  regimen,
  type InstructionContent,
  type InstructionRevision,
  type InstructionsT,
} from "@/lib/care/instructions"
import { instructionSpeech } from "@/lib/care/assistance-presentation"
import { deliveryLabel } from "@/lib/care/deliveries"
import { careDateTime } from "@/lib/care/datetime"
import type { AppLocale } from "@/lib/i18n/config"
import type { Translator } from "@/lib/i18n/types"
import { formatDay } from "@/lib/i18n/format"
import { ProfessionalSource } from "./professional-source"
import { CareReader } from "./care-reader"
import { useCareLocale } from "./assistance-provider"

// Fecha y hora de una revisión, en el idioma de la pantalla.
export const timestamp = (v: string, locale: AppLocale) => careDateTime(v, undefined, locale)
export const instructionTitle = (c: InstructionContent, t: InstructionsT) => c.medication?.name ?? t("generalTitle")
// For selectors: several general indications must be told apart by their received text (HAL-C07).
// Una entrega profesional se nombra por su campo (careDeliveries), igual que en Indicaciones y Hábitos.
export function instructionLabel(
  c: InstructionContent,
  professional: InstructionRevision["professionalSource"] | undefined,
  t: InstructionsT,
  td: Translator<"careDeliveries">,
) {
  const text = c.receivedText?.trim().replace(/\s+/g, " ")
  const short = text ? (text.length > 40 ? `${text.slice(0, 40)}…` : text) : null
  if (professional) return short ? `${deliveryLabel(td, professional.field)}: ${short}` : deliveryLabel(td, professional.field)
  return c.medication?.name ?? short ?? t("generalTitle")
}
export function InstructionSummary({
  content,
  revision,
}: {
  content: InstructionContent
  revision?: InstructionRevision
}) {
  const t = useTranslations("careInstructions")
  const ta = useTranslations("careAssist")
  const locale = useLocale(), voice = useCareLocale()
  const m = content.medication,
    missing = missingInformation(content, t)
  const day = (v: string | null) => formatDay(locale, v) || t("summary.notInformedF")
  return (
    <div className="care-instruction-summary">
      <h4>{instructionTitle(content, t)}</h4>
      {revision?.professionalSource && <ProfessionalSource revision={revision}/>}
      <CareReader label={t("summary.listen")} sections={instructionSpeech(content, { assist: ta, instructions: t }, voice)} />
      {m && <p className="care-regimen">{regimen(content, t)}</p>}
      <dl>
        <div>
          <dt>{t("summary.receivedText")}</dt>
          <dd className="care-literal">{content.receivedText || t("summary.notInformedM")}</dd>
        </div>
        {m && (
          <>
            <div>
              <dt>{t("summary.doseUnit")}</dt>
              <dd>
                {m.dose || t("summary.notInformedF")} · {m.unit || t("summary.notInformedF")}
              </dd>
            </div>
            <div>
              <dt>{t("summary.frequency")}</dt>
              <dd>
                {m.frequency === "custom"
                  ? m.customFrequency
                  : m.frequency
                    ? frequencyLabel(m.frequency, t)
                    : t("summary.notInformedF")}
              </dd>
            </div>
            <div>
              <dt>{t("summary.moment")}</dt>
              <dd>{momentText(m.moment, t) || t("summary.notInformedM")}</dd>
            </div>
            <div>
              <dt>{t("summary.startEnd")}</dt>
              <dd>
                {day(m.startDate)} · {day(m.endDate)}
              </dd>
            </div>
            <div>
              <dt>{t("summary.duration")}</dt>
              <dd>
                {m.durationDays
                  ? t("summary.durationDays", {
                      count: m.durationDays,
                      days: String(m.durationDays),
                      calculated: m.durationBasis === "end" && m.startDate ? "yes" : "no",
                    })
                  : t("summary.notInformedF")}
                {m.durationBasis === "days" && m.startDate && ` · ${t("summary.endCalculated")}`}
              </dd>
            </div>
          </>
        )}
        <div>
          <dt>{revision?.professionalSource ? t("summary.sourcePublished") : t("summary.sourceDeclared")}</dt>
          <dd className="care-literal">{content.source || t("summary.notInformedF")}</dd>
        </div>
        <div>
          <dt>{t("summary.indicationDate")}</dt>
          <dd>{day(content.indicationDate)}</dd>
        </div>
        <div>
          <dt>{revision?.professionalSource ? t("summary.professionalPublisher") : t("summary.professionalDeclared")}</dt>
          <dd>{content.professional || t("summary.notInformedM")}</dd>
        </div>
      </dl>
      {content.note && (
        <div className="care-med-note">
          <strong>{t("summary.sharedNote")}</strong>
          <p className="care-literal">{content.note}</p>
          {revision?.noteAuthor && (
            <small>{t("summary.noteBy", { name: revision.noteAuthor.name, at: timestamp(revision.noteAuthor.at, locale) })}</small>
          )}
        </div>
      )}
      {missing.length > 0 && <p className="care-note">{t("summary.missing", { fields: missing.join(", ") })}</p>}
    </div>
  )
}
