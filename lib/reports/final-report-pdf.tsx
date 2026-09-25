import { patientAge } from "@/lib/patients/directory"
import { Document, Page, StyleSheet, Text, View } from "@react-pdf/renderer"
import type { PatientGender } from "@/lib/consultations/types"
import type { InterconsultationDecision } from "@/lib/consultations/follow-up"
import type { ValidationAction } from "@/lib/schemas/clinical-validation"
import type { FinalReportData, FinalReportPatient } from "@/lib/reports/final-report-data"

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

/** Interconsulta presentada como DECISIÓN MÉDICA, nunca como mandato de la IA. */
const INTERCONSULTATION_DECISION_LABELS: Record<InterconsultationDecision, string> = {
  pending: "Pendiente de decisión médica",
  accepted: "Aceptada (decisión médica)",
  dismissed: "Descartada (decisión médica)",
  not_applicable: "No aplica",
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

/** Fecha de nacimiento (`YYYY-MM-DD`) en UTC, sin corrimiento por zona horaria. */
function formatBirthDate(birthDate: string | null): string {
  if (!birthDate) return "No informada"
  const parsed = new Date(`${birthDate}T00:00:00Z`)
  if (Number.isNaN(parsed.getTime())) return "No informada"
  return parsed.toLocaleDateString("es-AR", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  })
}

/** Texto de cobertura sin inventar cobertura (null/unknown → "No informada"). */
function formatCoverage(patient: FinalReportPatient): string {
  const name = patient.coverage?.trim() || null
  if (patient.coverageStatus === "without_coverage") return "Sin cobertura"
  if (patient.coverageStatus === "with_coverage")
    return name ? `Con cobertura — ${name}` : "Con cobertura"
  return name ?? "No informada"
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
  const patientGender = data.patient.gender
    ? GENDER_LABELS[data.patient.gender]
    : GENDER_LABELS.unknown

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
        <Field
          label="Documento"
          value={data.patient.documentLabel || data.patient.dni || "No informado"}
        />
        <Field label="Fecha nac." value={formatBirthDate(data.patient.birthDate)} />
        <Field
          label="Edad"
          value={patientAge(
            { birth_date: data.patient.birthDate, age: data.patient.age },
            new Date().toLocaleDateString("sv-SE"),
          )}
        />
        <Field label="Género" value={patientGender} />
        <Field label="Nacionalidad" value={data.patient.nationality || "No informada"} />
        <Field label="Dirección" value={data.patient.address || "No informada"} />
        <Field label="Localidad" value={data.patient.locality || "No informada"} />
        <Field label="País" value={data.patient.country || "No informado"} />
        <Field label="Cód. postal" value={data.patient.postalCode || "No informado"} />
        <Field label="Titular contacto" value={data.patient.contactOwner || "No informado"} />
        <Field label="Piso / depto." value={data.patient.apartment || "No informado"} />
        <Field label="Teléfono" value={data.patient.phone || "No informado"} />
        <Field label="Mail" value={data.patient.email || "No informado"} />
        <Field label="Cobertura" value={formatCoverage(data.patient)} />
        {data.patient.complementaryStudies && (
          <Field label="Estudios compl." value={data.patient.complementaryStudies} />
        )}

        <Text style={styles.sectionTitle}>Datos del profesional</Text>
        <Field label="Médico" value={data.doctor.name} />
        <Field label="Matrícula" value={data.doctor.licenseNumber} />
        <Field label="Email" value={data.doctor.email} />

        <Text style={styles.sectionTitle}>Datos de la consulta</Text>
        <Field label="Fecha de consulta" value={formatDate(data.createdAt)} />
        <Field label="Fecha de validación" value={formatDate(data.validatedAt)} />
        <Field label="ID interno" value={data.consultationId} />

        {data.medicalResultText && (
          <View>
            <Text style={styles.sectionTitle}>Resultado médico</Text>
            <Text style={styles.body}>{data.medicalResultText}</Text>
          </View>
        )}
        {data.clinicalSummary && (
          <>
            <Text style={styles.sectionTitle}>Resumen clínico fuente</Text>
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

        {data.followUp && (
          <View wrap={false}>
            <Text style={styles.sectionTitle}>Seguimiento clínico</Text>
            <Field label="Próxima consulta" value={data.followUp.followUpRequired ? "Sí" : "No"} />
            {data.followUp.followUpRequired && (
              <Field label="Fecha" value={formatBirthDate(data.followUp.followUpDate)} />
            )}
            {data.followUp.followUpNotes && (
              <Field label="Nota" value={data.followUp.followUpNotes} />
            )}
            {data.followUp.interconsultationDecision && (
              <>
                <Field
                  label="Interconsulta"
                  value={INTERCONSULTATION_DECISION_LABELS[data.followUp.interconsultationDecision]}
                />
                {data.followUp.interconsultationSpecialty && (
                  <Field label="Especialidad" value={data.followUp.interconsultationSpecialty} />
                )}
                {data.followUp.interconsultationNotes && (
                  <Field label="Nota interc." value={data.followUp.interconsultationNotes} />
                )}
              </>
            )}
          </View>
        )}

        <View style={styles.notice}>
          <Text>
            Este informe fue generado a partir de un sistema de soporte a la decisión clínica
            (Clinical Decision Support) NO autónomo. La salida de IA original fue únicamente
            orientativa y fue revisada, editada o rechazada por el profesional, cuya validación es
            la fuente de verdad de este documento. No incluye la transcripción literal de la
            consulta. No constituye una prescripción automática ni un diagnóstico cerrado, y no
            reemplaza la historia clínica completa ni el criterio profesional.
          </Text>
          <Text style={styles.metaFooter}>
            Validación: {data.metadata.validationVersion} · análisis IA de origen:{" "}
            {data.metadata.promptVersion} · modelo: {data.metadata.modelUsed}
          </Text>
        </View>
      </Page>
    </Document>
  )
}

export function PatientInstructionsDocument({
  version,
  createdAt,
  sections,
}: {
  version: number
  createdAt: string
  sections: { title: string; text: string }[]
}) {
  return (
    <Document title="Indicaciones médicas">
      <Page size="A4" style={styles.page}>
        <Text style={styles.brand}>BataGris</Text>
        <Text style={styles.title}>Indicaciones médicas · versión {version}</Text>
        <Text>{createdAt}</Text>
        {sections.map((s) => (
          <View key={s.title}>
            <Text style={styles.sectionTitle}>{s.title}</Text>
            <Text>{s.text}</Text>
          </View>
        ))}
      </Page>
    </Document>
  )
}
