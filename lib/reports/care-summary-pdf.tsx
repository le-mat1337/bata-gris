import "server-only"
import {
  Document,
  Page,
  Text,
  View,
  StyleSheet,
  renderToBuffer,
  Font,
} from "@react-pdf/renderer"
import path from "node:path"
import type { SummaryRecord } from "@/lib/care/summaries"
import { summarySections } from "@/lib/care/summary-presentation"
import { emojiAsset, pdfSafeText } from "@/lib/reports/pdf-text"
import type { AppLocale } from "@/lib/i18n/config"
import { translator } from "@/lib/i18n/translator"
Font.register({
  family: "CareSummary",
  src: path.join(process.cwd(), "public/care/fonts/dm-sans-400.ttf"),
})
// Emojis render from vendored Twemoji PNGs; the builder receives code points with U+FE0F.
Font.registerEmojiSource({
  builder: (code) => emojiAsset(code) ?? emojiAsset("2753")!,
  withVariationSelectors: true,
})
const styles = StyleSheet.create({
  page: {
    padding: 36,
    paddingBottom: 52,
    fontSize: 10,
    fontFamily: "CareSummary",
  },
  // react-pdf 4.5 breaks long documents ("unsupported number") when lineHeight sits on Page
  // together with a fixed footer; on a wrapping View the text inherits it and pages fine.
  content: { lineHeight: 1.45 },
  section: { marginBottom: 12 },
  title: { fontSize: 13, marginBottom: 5, color: "#44345c" },
  line: { marginBottom: 4 },
  footer: {
    position: "absolute",
    bottom: 20,
    left: 36,
    right: 36,
    fontSize: 8,
    color: "#555555",
  },
})
// Se arma al pedirlo, con el idioma del pedido (ADR-042): mismos rótulos que la pantalla y la copia de texto.
export function careSummaryPdf(record: SummaryRecord, locale: AppLocale) {
  const t = translator(locale, "careSummaries")
  let replaced = false
  const sections = summarySections(record, { summaries: t, instructions: translator(locale, "careInstructions") }, locale).map((s) => ({
    title: s.title,
    lines: s.lines.map((line) => {
      const safe = pdfSafeText(line)
      replaced ||= safe.replaced
      return safe.text
    }),
  }))
  if (replaced)
    sections.push({
      title: t("pdf.unrepresentableTitle"),
      lines: [t("pdf.unrepresentableBody")],
    })
  return renderToBuffer(
    <Document title={t("pdf.title")} author="BataGris">
      <Page size="A4" style={styles.page}>
        <View style={styles.content}>
        {sections.map((s) => (
          <View key={s.title} style={styles.section}>
            <Text style={styles.title} minPresenceAhead={25}>
              {s.title}
            </Text>
            {s.lines.map((line, i) => (
              <Text key={i} style={styles.line}>
                {line}
              </Text>
            ))}
          </View>
        ))}
        </View>
        <Text
          fixed
          style={styles.footer}
          render={({ pageNumber, totalPages }) =>
            t("pdf.footer", { page: pageNumber, total: totalPages })
          }
        />
      </Page>
    </Document>,
  )
}
