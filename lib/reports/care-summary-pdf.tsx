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
Font.register({
  family: "CareSummary",
  src: path.join(process.cwd(), "public/care/fonts/dm-sans-400.ttf"),
})
const styles = StyleSheet.create({
  page: {
    padding: 36,
    paddingBottom: 52,
    fontSize: 10,
    fontFamily: "CareSummary",
    lineHeight: 1.45,
  },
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
export function careSummaryPdf(record: SummaryRecord) {
  return renderToBuffer(
    <Document
      title="Resumen del cuidado · aportes del círculo"
      author="BataGris"
    >
      <Page size="A4" style={styles.page}>
        {summarySections(record).map((s) => (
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
        <Text
          fixed
          style={styles.footer}
          render={({ pageNumber, totalPages }) =>
            `Información aportada por pacientes/cuidadores · ${pageNumber} / ${totalPages}`
          }
        />
      </Page>
    </Document>,
  )
}
