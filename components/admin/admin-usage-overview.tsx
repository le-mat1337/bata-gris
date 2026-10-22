import type { AdminDoctorUsageRow, AdminUsageOverview } from "@/lib/admin/usage-analytics"
import { activity, duration } from "./usage-format"

/** Resumen de uso (rework L4): números en palabras, sin contenido clínico. Recibe agregados ya calculados. */
export function AdminUsageOverviewCards({ overview, rows }: { overview: AdminUsageOverview; rows: AdminDoctorUsageRow[] }) {
  const withAudio = rows.reduce((n, r) => n + r.audioInputConsultations + r.mixedInputConsultations, 0)
  const rate = overview.totalConsultations ? Math.round((100 * overview.validatedConsultations) / overview.totalConsultations) : 0
  const cards: { label: string; value: string; hint?: string }[] = [
    { label: "Médicos activos", value: `${overview.activeDoctors}`, hint: `de ${overview.totalDoctors} con cuenta` },
    { label: "Consultas", value: `${overview.totalConsultations}`, hint: "creadas" },
    { label: "Confirmadas", value: `${overview.validatedConsultations}`, hint: overview.totalConsultations ? `${rate} % de las consultas` : undefined },
    { label: "Audio grabado", value: duration(overview.totalRecordingDurationSeconds), hint: withAudio ? `en ${withAudio} ${withAudio === 1 ? "consulta" : "consultas"} con audio` : undefined },
    { label: "PDF descargados", value: `${overview.pdfDownloads}` },
    { label: "Última actividad", value: activity(overview.lastActivityAt) },
  ]
  return (
    <ul className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6" aria-label="Resumen de uso">
      {cards.map((card) => (
        <li key={card.label} className="min-w-0 rounded-card border border-line bg-surface p-4 shadow-card">
          <p className="break-words text-section font-bold tabular-nums">{card.value}</p>
          <h2 className="text-body-sm font-semibold">{card.label}</h2>
          {card.hint && <p className="text-meta text-ink-muted">{card.hint}</p>}
        </li>
      ))}
    </ul>
  )
}
