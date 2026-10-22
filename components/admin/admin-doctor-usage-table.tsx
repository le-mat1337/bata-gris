import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import type { AdminDoctorUsageRow } from "@/lib/admin/usage-analytics"

/**
 * Tabla de uso por profesional del panel admin (Sesión 15).
 *
 * Presentacional puro: recibe filas YA agregadas server-side (detrás de
 * requireAdmin). No muestra NINGÚN contenido clínico ni PII de pacientes: solo
 * identidad profesional del médico (nombre/email/matrícula) y conteos de uso.
 */

function formatActivity(iso: string | null): string {
  if (!iso) return "Sin actividad"
  return new Date(iso).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" })
}

function formatHours(row: AdminDoctorUsageRow): string {
  const avgMin = Math.round(row.averageRecordingDurationSeconds / 60)
  if (row.totalRecordingHours === 0) return "—"
  return `${row.totalRecordingHours} h · prom ${avgMin} min`
}

function formatModality(row: AdminDoctorUsageRow): string {
  const parts: string[] = []
  if (row.audioInputConsultations) parts.push(`Audio ${row.audioInputConsultations}`)
  if (row.manualInputConsultations) parts.push(`Manual ${row.manualInputConsultations}`)
  if (row.mixedInputConsultations) parts.push(`Mixto ${row.mixedInputConsultations}`)
  if (row.unknownInputConsultations) parts.push(`N/D ${row.unknownInputConsultations}`)
  return parts.length ? parts.join(" · ") : "—"
}

function formatFeedback(row: AdminDoctorUsageRow): string {
  if (row.aiFeedbackUseful === 0 && row.aiFeedbackNotUseful === 0) return "—"
  return `Útil ${row.aiFeedbackUseful} · No útil ${row.aiFeedbackNotUseful}`
}

export function AdminDoctorUsageTable({ rows }: { rows: AdminDoctorUsageRow[] }) {
  if (rows.length === 0) {
    return <p className="text-sm text-slate-500">No hay médicos con cuenta para mostrar.</p>
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Médico</TableHead>
          <TableHead className="text-right">Consultas</TableHead>
          <TableHead className="text-right">Confirmadas</TableHead>
          <TableHead>Horas</TableHead>
          <TableHead>Modalidad</TableHead>
          <TableHead className="text-right">PDFs</TableHead>
          <TableHead className="text-right">Seguimientos</TableHead>
          <TableHead>Feedback IA</TableHead>
          <TableHead>Última actividad</TableHead>
          <TableHead className="text-right">Validación</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.doctorId}>
            <TableCell>
              <div className="font-medium text-slate-900">{row.doctorName}</div>
              <div className="text-xs text-slate-500">{row.doctorEmail}</div>
              <div className="text-xs text-muted-foreground">Mat. {row.licenseNumber}</div>
            </TableCell>
            <TableCell className="text-right">
              <div className="font-medium">{row.totalConsultations}</div>
              <div className="text-xs text-muted-foreground">
                Resumen {row.summarizedConsultations} · IA {row.aiGeneratedConsultations} · Val{" "}
                {row.validatedConsultations}
              </div>
            </TableCell>
            <TableCell className="text-right">{row.validatedConsultations}</TableCell>
            <TableCell className="text-sm text-slate-600">{formatHours(row)}</TableCell>
            <TableCell className="text-sm text-slate-600">{formatModality(row)}</TableCell>
            <TableCell className="text-right">{row.pdfDownloads}</TableCell>
            <TableCell className="text-right">{row.followupUpdates}</TableCell>
            <TableCell className="text-sm text-slate-600">{formatFeedback(row)}</TableCell>
            <TableCell className="text-sm text-slate-500">{formatActivity(row.lastActivityAt)}</TableCell>
            <TableCell className="text-right">
              {row.totalConsultations > 0 ? `${Math.round(row.validationRate * 100)}%` : "—"}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}
