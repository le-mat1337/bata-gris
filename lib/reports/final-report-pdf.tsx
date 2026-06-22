import { Document, Page, StyleSheet, Text, View } from "@react-pdf/renderer"
import type { PatientGender } from "@/lib/consultations/types"
import type { ValidationAction } from "@/lib/schemas/clinical-validation"
import type { FinalReportData } from "@/lib/reports/final-report-data"

/**
 * Plantilla del informe clínico validado en PDF (Sesión 10). Usa únicamente las
 * fuentes Helvetica integradas en @react-pdf/renderer (sin descargas externas
 * ni assets). Diseño sobrio y médico, sin color salvo grises de jerarquía.
 *
 * El documento muestra SOLO contenido final validado por el médico. Las
 * secciones rechazadas no exponen el contenido IA: solo el aviso y el motivo.
 * No incluye transcripción literal ni presenta diferenciales como diagnóstico
 * cerrado (ver docs/AI_GUARDRAILS.md).
 */

const GENDER_LABELS: Record<PatientGender, string> = {
  female: "Femenino",
  male: "Masculino",
  non_binary: "No binario",
  other: "Otro",
  unknown: "No informado",
}

const ACTION_LABELS: Record<ValidationAction, string> = {
  accepted: "Aceptada por el médico",
  edited: "Editada por el médico",
  rejected: "Rechazada por el médico",
}

const styles = StyleSheet.create({
  page: {
    paddingTop: 42,
    paddingBottom: 56,
    paddingHorizontal: 48,
    fontSize: 10,
    fontFamily: "Helvetica",
    color: "#1f2937",
    lineHeight: 1.5,
  },
  brand: { fontSize: 16, fontFamily: "Helvetica-Bold", color: "#111827" },
  title: { fontSize: 12, color: "#374151", marginTop: 2, marginBottom: 14 },
  rule: { borderBottomWidth: 1, borderBottomColor: "#d1d5db", marginBottom: 14 },
  sectionTitle: {
    fontSize: 11,
    fontFamily: "Helvetica-Bold",
    color: "#111827",
    marginBottom: 4,
    marginTop: 12,
  },
  row: { flexDirection: "row", marginBottom: 2 },
  fieldLabel: { width: 110, color: "#6b7280" },
  fieldValue: { flex: 1 },
  body: { color: "#1f2937" },
  validatedSectionTitle: { fontSize: 10.5, fontFamily: "Helvetica-Bold", color: "#111827" },
  actionTag: { fontSize: 8.5, color: "#6b7280", marginBottom: 3 },
  sectionBlock: { marginBottom: 10 },
  rejected: { color: "#6b7280", fontStyle: "italic" },
  notice: {
    marginTop: 18,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: "#d1d5db",
    fontSize: 8.5,
    color: "#6b7280",
  },
  metaFooter: { marginTop: 8, fontSize: 8, color: "#9ca3af" },
})

function formatDate(iso: string | null): string {
  if (!iso) return "No registrada"
  try {
    return new Date(iso).toLocaleString("es-AR", {
      year: "numeric",
      month: "long",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    })
  } catch {
    return iso
  }
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <Text style={styles.fieldValue}>{value}</Text>
    </View>
  )
}

export function FinalReportDocument({ data }: { data: FinalReportData }) {
  const patientGender = data.patient.gender ? GENDER_LABELS[data.patient.gender] : GENDER_LABELS.unknown

  return (
    <Document
      title={data.reportTitle}
      author="BataGris"
      creator="BataGris"
      producer="BataGris"
      subject="Informe clínico validado por el médico"
    >
      <Page size="A4" style={styles.page}>
        <Text style={styles.brand}>BataGris</Text>
        <Text style={styles.title}>{data.reportTitle}</Text>
        <View style={styles.rule} />

        <Text style={styles.sectionTitle}>Datos del paciente</Text>
        <Field label="Nombre" value={data.patient.fullName || "Sin identificar"} />
        <Field label="DNI" value={data.patient.dni || "No informado"} />
        <Field label="Edad" value={data.patient.age != null ? `${data.patient.age} años` : "No informada"} />
        <Field label="Género" value={patientGender} />
        <Field label="Cobertura" value={data.patient.coverage || "No informada"} />

        <Text style={styles.sectionTitle}>Datos del profesional</Text>
        <Field label="Médico" value={data.doctor.name} />
        <Field label="Matrícula" value={data.doctor.licenseNumber} />
        <Field label="Email" value={data.doctor.email} />

        <Text style={styles.sectionTitle}>Datos de la consulta</Text>
        <Field label="Fecha de consulta" value={formatDate(data.createdAt)} />
        <Field label="Fecha de validación" value={formatDate(data.validatedAt)} />
        <Field label="ID interno" value={data.consultationId} />

        {data.clinicalSummary && (
          <>
            <Text style={styles.sectionTitle}>Resumen clínico</Text>
            <Text style={styles.body}>{data.clinicalSummary}</Text>
          </>
        )}

        <Text style={styles.sectionTitle}>Secciones validadas</Text>
        {data.sections.map((section) => (
          <View key={section.key} style={styles.sectionBlock} wrap={false}>
            <Text style={styles.validatedSectionTitle}>{section.label}</Text>
            <Text style={styles.actionTag}>{ACTION_LABELS[section.action]}</Text>
            {section.action === "rejected" ? (
              <Text style={styles.rejected}>
                Sección rechazada por el médico — sin contenido final.
                {section.rejectedReason ? ` Motivo: ${section.rejectedReason}` : ""}
              </Text>
            ) : (
              <Text style={styles.body}>{section.content || "Sin contenido final."}</Text>
            )}
          </View>
        ))}

        {data.validationNotes && (
          <>
            <Text style={styles.sectionTitle}>Notas de validación</Text>
            <Text style={styles.body}>{data.validationNotes}</Text>
          </>
        )}

        <View style={styles.notice}>
          <Text>
            Este informe fue generado a partir de un sistema de soporte a la decisión clínica (Clinical Decision
            Support) NO autónomo. La salida de IA original fue únicamente orientativa y fue revisada, editada o
            rechazada por el profesional, cuya validación es la fuente de verdad de este documento. No incluye la
            transcripción literal de la consulta. No constituye una prescripción automática ni un diagnóstico cerrado,
            y no reemplaza la historia clínica completa ni el criterio profesional.
          </Text>
          <Text style={styles.metaFooter}>
            Validación: {data.metadata.validationVersion} · análisis IA de origen: {data.metadata.promptVersion} ·
            modelo: {data.metadata.modelUsed}
          </Text>
        </View>
      </Page>
    </Document>
  )
}
