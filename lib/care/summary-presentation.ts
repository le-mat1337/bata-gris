import type { SummaryRecord } from "./summaries"
import { newsCategoryLabel, newsWhenText } from "./news"
import {
  missingInformation,
  regimen,
  type InstructionRevision,
  type InstructionsT,
} from "./instructions"
import { closureReason, occasionLabel, occasionState } from "./follow-up"
import type { ProfessionalSource } from "./deliveries"
import { careDateTime } from "./datetime"
import { formatDay } from "@/lib/i18n/format"
import type { AppLocale } from "@/lib/i18n/config"
import type { Translator } from "@/lib/i18n/types"
// Rótulos en el idioma de quien mira (ADR-042): la pantalla pasa useTranslations("careSummaries") y
// useTranslations("careInstructions"), y la copia y el PDF, translator() de los dos espacios con el idioma del pedido.
// Pantalla, copia y PDF salen de la misma proyección. Lo escrito por personas y los datos guardados quedan tal cual.
export type SummaryTranslator = Translator<"careSummaries">
/** Traductores del resumen: careSummaries para sus rótulos; careInstructions para pauta, faltantes, cierres y
 *  estados de ocasión, que se ven igual en las pantallas de indicaciones y seguimiento. */
export type SummaryTranslators = { summaries: SummaryTranslator; instructions: InstructionsT }
export type SummarySection = { title: string; lines: string[] }
// Rótulos que escribe el SQL y quedan guardados en español (ADR-042): se guardan igual y se muestran con su par
// del idioma de quien mira. Se buscan por el valor exacto, nunca pasándolo por t() (tiene puntos).
const STORED_LABELS: Record<string, `document.stored.${"professionalDelivery" | "replacedExplicitly" | "sourceWithdrawn" | "sourceReplaced" | "reportedCondition"}`> = {
  "Entrega profesional en BataGris": "document.stored.professionalDelivery", // i18n-ignore: valor guardado por el SQL, se usa como clave de búsqueda
  "Fuente reemplazada explícitamente por una nueva entrega. Revisar organización; no es una orden de suspensión.": "document.stored.replacedExplicitly", // i18n-ignore: valor guardado por el SQL, se usa como clave de búsqueda
  "Fuente profesional retirada: revisar organización. No indica suspender el tratamiento.": "document.stored.sourceWithdrawn", // i18n-ignore: valor guardado por el SQL, se usa como clave de búsqueda
  "Fuente profesional reemplazada: revisar organización. No indica suspender el tratamiento.": "document.stored.sourceReplaced", // i18n-ignore: valor guardado por el SQL, se usa como clave de búsqueda
  "Condición informada": "document.stored.reportedCondition", // i18n-ignore: valor guardado por el SQL, se usa como clave de búsqueda
}
const stored = (t: SummaryTranslator, value: string) => {
  const key = Object.hasOwn(STORED_LABELS, value) ? STORED_LABELS[value] : undefined
  return key ? t(key) : value
}
export function professionalSourceLines(
  p: ProfessionalSource,
  t: SummaryTranslator,
  locale: AppLocale,
  zone?: string,
): string[] {
  const at = (v: string | null) => careDateTime(v, zone, locale) || t("document.notRecorded.feminine")
  return [
    t("document.professional.verified", {
      name: p.professional.name,
      field: t(`document.deliveryFields.${p.field}`),
    }),
    t("document.professional.consultation", {
      consultation: p.consultationId,
      revision: p.revision,
      encounter: at(p.encounterAt),
      confirmed: at(p.confirmedAt),
    }),
    t("document.professional.publication", {
      publication: p.publicationId,
      item: p.itemId,
      published: at(p.publishedAt),
    }),
    t("document.professional.incorporated", {
      name: p.incorporatedBy.name,
      at: at(p.incorporatedBy.at),
    }),
  ]
}
function revision(
  r: InstructionRevision,
  { summaries: t, instructions: ti }: SummaryTranslators,
  locale: AppLocale,
  zone: string,
): string[] {
  const c = r.content,
    m = c.medication,
    day = (v: string | null | undefined) => formatDay(locale, v),
    missing = t("document.notRecorded.masculine")
  return [
    ...(r.professionalSource
      ? professionalSourceLines(r.professionalSource, t, locale, zone)
      : [t("document.instruction.familyEntry")]),
    t("document.instruction.version", {
      version: r.version,
      state: t(`document.instructionStates.${r.state}`),
      reviewer: r.reviewer.name,
      at: careDateTime(r.reviewer.at, zone, locale),
    }),
    m ? `${m.name} · ${regimen(c, ti)}` : c.receivedText || t("document.instruction.textNotRecorded"),
    ...(m
      ? [
          t("document.instruction.received", { text: c.receivedText ?? missing }),
          t("document.instruction.dates", {
            start: day(m.startDate) || missing,
            end: day(m.endDate) || missing,
            days: m.durationDays ?? t("document.notRecorded.plural"),
          }),
        ]
      : []),
    t("document.instruction.source", {
      published: r.professionalSource ? "yes" : "no",
      source: c.source ? stored(t, c.source) : t("document.notRecorded.feminine"),
      professional: c.professional ?? missing,
      date: day(c.indicationDate) || t("document.notRecorded.feminine"),
    }),
    ...(r.familyNote
      ? [
          t("document.instruction.familyNote", {
            name: r.familyNote.author.name,
            at: careDateTime(r.familyNote.author.at, zone, locale),
            text: r.familyNote.text,
          }),
        ]
      : []),
    ...(c.note ? [t("document.instruction.sharedNote", { note: c.note })] : []),
    ...(r.reason ? [t("document.instruction.reason", { reason: r.reason })] : []),
    t("document.instruction.missing", {
      fields: missingInformation(c, ti).join(", ") || t("document.instruction.noneMissing"),
    }),
  ]
}
// This is the only content projection for screen, clipboard and PDF. No recalculation at export time.
export function summarySections(
  r: SummaryRecord,
  tr: SummaryTranslators,
  locale: AppLocale,
): SummarySection[] {
  const t = tr.summaries,
    ti = tr.instructions,
    d = r.document,
    c = d.counts,
    zone = d.period.zone,
    at = (v: string | null | undefined) => careDateTime(v, zone, locale),
    day = (v: string | null | undefined) => formatDay(locale, v),
    // Rótulo de la ocasión como en el seguimiento: los guardados por el SQL, con su par; «Ocasión N» y «Diaria»,
    // con occasionLabel; lo escrito por una persona, tal cual.
    occasionText = (label: string) => {
      const shown = stored(t, label)
      return shown !== label ? shown : occasionLabel(label, ti)
    }
  // Qué texto lleva una sección vacía: se decide por el tipo de sección, nunca por el título traducido.
  type Draft = SummarySection & { empty: "news" | "records" }
  const sections: Draft[] = [
    {
      title: t("document.overview.title"),
      empty: "records",
      lines: [
        d.contract === "care-summary.v2" ? t("document.noticeV2") : t("document.noticeV1"),
        `${d.patient.name} · ${d.patient.hospitalName}`,
        t("document.overview.period", {
          from: day(d.period.from),
          to: day(d.period.to),
          zone: d.period.zone,
        }),
        t("document.overview.version", {
          preview: r.version ? "no" : "yes",
          version: r.version,
          cutoff: at(d.cutoff),
        }),
        t("document.overview.preparedBy", { name: d.preparedBy.name, at: at(d.preparedBy.at) }),
        r.previousId
          ? t("document.overview.identifierWithPrevious", { id: r.id, previous: r.previousId })
          : t("document.overview.identifier", { id: r.id }),
        t("document.overview.localDates"),
        t("document.overview.selection", {
          included: d.selection.included,
          eligible: d.selection.eligible,
          excluded: d.selection.excluded,
        }),
      ],
    },
    {
      title: t("document.followUp.title"),
      empty: "records",
      lines: [
        c.applicable
          ? t("document.followUp.applicable", {
              applicable: c.applicable,
              withResult: c.done + c.notDone,
              percent: Math.round((100 * (c.done + c.notDone)) / c.applicable),
            })
          : t("document.followUp.none"),
        t("document.followUp.reported", { done: c.done, notDone: c.notDone }),
        t("document.followUp.other", {
          missing: c.missing,
          pending: c.pending,
          cancelled: c.cancelled,
        }),
        t("document.followUp.cancelledWithResult", { count: c.cancelledWithResult }),
        t("document.followUp.rules"),
      ],
    },
    {
      title: t("document.medication.title"),
      empty: "records",
      lines: d.instructions
        .filter(
          (i) =>
            i.current.content.kind === "medication" &&
            i.current.state === "active",
        )
        .flatMap((i) => [
          t(i.retrospective ? "document.medication.instructionLate" : "document.medication.instruction", {
            id: i.id,
          }),
          ...revision(i.current, tr, locale, zone),
        ]),
    },
    {
      title: t("document.instructions.title"),
      empty: "records",
      lines: d.instructions.flatMap((i) => [
        t(i.retrospective ? "document.instructions.headerRetrospective" : "document.instructions.header", {
          id: i.id,
          author: i.creator.name,
          at: at(i.creator.at),
        }),
        ...(i.neverOrganized ? [t("document.instructions.neverOrganized")] : []),
        ...i.revisions.flatMap((v) => revision(v, tr, locale, zone)),
        ...(!i.revisions.length ? [t("document.instructions.noVersion")] : []),
      ]),
    },
  ]
  if (d.contract === "care-summary.v2")
    sections.push({
      title: t("document.sources.title"),
      empty: "records",
      lines: d.deliveries.map((x) =>
        t("document.sources.line", {
          instruction: x.instructionId,
          publication: x.publicationId,
          item: x.itemId,
          state: x.status.state,
          hasAt: x.status.at ? "yes" : "no",
          at: at(x.status.at),
          hasReason: x.status.reason ? "yes" : "no",
          reason: x.status.reason ? stored(t, x.status.reason) : "",
        }),
      ),
    })
  const groups = [
    ["period", "document.news.period", "news"],
    ["unknown", "document.news.unknown", "news"],
    ["older_question", "document.news.olderQuestion", "records"],
  ] as const
  for (const [key, title, empty] of groups)
    sections.push({
      title: t(title),
      empty,
      lines: d.news
        .filter((n) => n.section === key)
        .flatMap((n) => {
          const content = n.current.content
          return [
            t("document.news.head", {
              category: newsCategoryLabel(t, content.category),
              question: content.questionState ?? "none",
              when: newsWhenText(content, t, locale),
            }),
            content.text,
            t("document.news.authorship", {
              creator: n.creator.name,
              written: at(n.creator.at),
              version: n.current.version,
              author: n.current.author.name,
              at: at(n.current.author.at),
              id: n.id,
            }),
            ...(content.instructionId
              ? [
                  content.scheduleId
                    ? t("document.news.linkSchedule", {
                        instruction: content.instructionId,
                        version: String(content.sourceVersion),
                        schedule: content.scheduleId,
                        key: String(content.key),
                      })
                    : t("document.news.link", {
                        instruction: content.instructionId,
                        version: String(content.sourceVersion),
                      }),
                ]
              : []),
            ...(content.questionState === "resolved" ? [t("document.news.resolvedByCircle")] : []),
          ]
        }),
    })
  sections.push({
    title: t("document.schedules.title"),
    empty: "records",
    lines: d.schedules.flatMap((s) => [
      t("document.schedules.header", {
        id: s.id,
        instruction: s.instructionId,
        version: s.sourceVersion,
        zone: s.config.zone,
      }),
      t("document.schedules.range", {
        start: s.config.start,
        end: s.config.end ?? t("document.schedules.noEnd"),
        name: s.name,
        at: at(s.createdAt),
      }),
      ...(s.closedAt
        ? [t("document.schedules.closed", { at: at(s.closedAt), reason: stored(t, closureReason(s.reason, ti)) })]
        : []),
      ...revision(s.source, tr, locale, s.config.zone),
      ...s.occasions.flatMap((o) => [
        t("document.schedules.occasion", {
          date: day(o.date),
          label: occasionText(o.label),
          zone: s.config.zone,
          time: o.at ? careDateTime(o.at, s.config.zone, locale) : t("document.schedules.noTime"),
          state: occasionState(o, s.config.zone, new Date(d.cutoff), ti),
          anomaly: o.anomaly ? "yes" : "no",
          key: o.key,
        }),
        ...o.history.map((h, j) =>
          t("document.schedules.history", {
            current: j === 0 ? "yes" : "no",
            version: h.version,
            outcome: h.outcome ?? "withdrawn",
            fact:
              h.precision === "instant"
                ? careDateTime(h.at, s.config.zone, locale)
                : day(h.date) || t("document.notRecorded.masculine"),
            name: h.name,
            recorded: careDateTime(h.recordedAt, s.config.zone, locale),
            hasNote: h.note ? "yes" : "no",
            note: h.note ?? "",
          }),
        ),
      ]),
      ...(!s.occasions.length ? [t("document.schedules.noOccasions")] : []),
    ]),
  })
  sections.push({
    title: t("document.scope.title"),
    empty: "records",
    lines: [
      t("document.scope.noNewsNoSymptoms"),
      t("document.scope.dates"),
      t("document.scope.sources"),
      t("document.scope.sharing"),
    ],
  })
  return sections.map(({ title, lines, empty }) => ({
    title,
    lines: lines.length
      ? lines
      : [t(empty === "news" ? "document.emptyNews" : "document.emptyRecords")],
  }))
}
export function summaryText(r: SummaryRecord, tr: SummaryTranslators, locale: AppLocale) {
  return summarySections(r, tr, locale)
    .map((s) => s.title + "\n" + s.lines.join("\n"))
    .join("\n\n")
}
