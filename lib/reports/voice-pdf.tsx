import { Document, Page, Text, View, StyleSheet, renderToBuffer } from "@react-pdf/renderer"
import type { Snapshot } from "@/lib/voice/contracts"
import { documentSectionTexts } from "@/lib/voice/sections"
import { localeOfLanguage, type AppLocale } from "@/lib/i18n/config"
import { formatDateTime } from "@/lib/i18n/format"
import { translator } from "@/lib/i18n/translator"
import { HOSPITAL_ZONE } from "@/lib/consultations/format"
const styles = StyleSheet.create({ page: { padding: 40, fontSize: 10, fontFamily: "Helvetica" }, content: { lineHeight: 1.5 }, title: { fontSize: 18, marginBottom: 12, color: "#3730a3" }, section: { marginTop: 12 }, heading: { fontSize: 11, fontFamily: "Helvetica-Bold", marginBottom: 4, color: "#3730a3" }, footer: { position: "absolute", bottom: 18, left: 40, right: 40, fontSize: 8, color: "#666" } })

// En es-AR, fecha corta como hasta ahora; en en-US, estilo medio («Nov 13, 2026») para evitar el 03/04 ambiguo.
const confirmedAt = (locale: AppLocale, value: string) =>
  formatDateTime(locale, value, { dateStyle: locale === "es-AR" ? "short" : "medium", timeStyle: "short", timeZone: HOSPITAL_ZONE })
// Mismo formato que toLocaleDateString(), sin zona: no cambia respecto del PDF anterior.
const sourceDay = (locale: AppLocale, value: string) =>
  formatDateTime(locale, value, locale === "es-AR" ? { year: "numeric", month: "numeric", day: "numeric" } : { dateStyle: "medium" })

/** Textos del PDF de la consulta. Los rótulos siguen el idioma guardado en la consulta (voice_sessions.language),
 *  no el de quien descarga, para que coincidan con el contenido, que no se retraduce (ADR-042). */
export function voicePdfContent(snapshot: Snapshot, language?: string | null) {
  const locale = localeOfLanguage(language)
  const t = translator(locale, "pdf")
  const { patient, doctor } = snapshot
  return {
    documentTitle: t("documentTitle"),
    title: t("title"),
    header: [
      patient.full_name,
      patient.dni ? t("document", { number: patient.dni }) : t("documentMissing"),
      `${doctor.name} · ${t("license", { number: doctor.license_number || t("licenseMissing") })}`,
      t("version", { revision: snapshot.revision, date: confirmedAt(locale, snapshot.confirmedAt) }),
    ],
    aiIncomplete: snapshot.aiState !== "completed" ? t("aiIncomplete") : null,
    sections: documentSectionTexts(snapshot.document, translator(locale, "voice")).filter(({ text }) => text.trim()),
    sourcesTitle: t("sourcesTitle"),
    sources: snapshot.sources.map((s) => ({
      id: s.id,
      text: t("source", {
        date: sourceDay(locale, s.date),
        reason: s.document.reason || t("previousConsultation"),
        revision: s.revision,
        id: s.id,
      }),
    })),
    disclaimer: t("disclaimer"),
    footer: (page: number, total: number) => t("footer", { page, total }),
  }
}

export function renderVoicePdf(snapshot: Snapshot, language?: string | null) {
  const c = voicePdfContent(snapshot, language)
  return renderToBuffer(
    <Document title={c.documentTitle} author={snapshot.doctor.name}>
      <Page size="A4" style={styles.page}>
        <View style={styles.content}>
          <Text style={styles.title}>{c.title}</Text>
          <View>
            {c.header.map((line, i) => (
              <Text key={i}>{line}</Text>
            ))}
          </View>
          {c.aiIncomplete && <Text>{c.aiIncomplete}</Text>}
          {c.sections.map(({ id, label, text }) => (
            <View key={id} style={styles.section}>
              <Text style={styles.heading}>{label}</Text>
              <Text>{text}</Text>
            </View>
          ))}
          {!!c.sources.length && (
            <View style={styles.section}>
              <Text style={styles.heading}>{c.sourcesTitle}</Text>
              {c.sources.map((s) => (
                <Text key={s.id}>{s.text}</Text>
              ))}
            </View>
          )}
          <Text style={styles.section}>{c.disclaimer}</Text>
        </View>
        <Text fixed style={styles.footer} render={({ pageNumber, totalPages }) => c.footer(pageNumber, totalPages)} />
      </Page>
    </Document>,
  )
}
