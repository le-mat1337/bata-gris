import { useLocale, useTranslations } from "next-intl"
import type { AdminDoctorUsageRow, AdminUsageOverview } from "@/lib/admin/usage-analytics"
import { activity, duration } from "./usage-format"

/** Resumen de uso (rework L4): números en palabras, sin contenido clínico. Recibe agregados ya calculados. */
export function AdminUsageOverviewCards({ overview, rows }: { overview: AdminUsageOverview; rows: AdminDoctorUsageRow[] }) {
  const t = useTranslations("admin")
  const text = { t: useTranslations("patients"), locale: useLocale() }
  const withAudio = rows.reduce((n, r) => n + r.audioInputConsultations + r.mixedInputConsultations, 0)
  const rate = overview.totalConsultations ? Math.round((100 * overview.validatedConsultations) / overview.totalConsultations) : 0
  const cards: { label: string; value: string; hint?: string }[] = [
    { label: t("usage.cards.activeDoctors"), value: `${overview.activeDoctors}`, hint: t("usage.cards.activeDoctorsHint", { total: overview.totalDoctors }) },
    { label: t("usage.cards.consultations"), value: `${overview.totalConsultations}`, hint: t("usage.cards.consultationsHint") },
    { label: t("usage.cards.confirmed"), value: `${overview.validatedConsultations}`, hint: overview.totalConsultations ? t("usage.cards.confirmedHint", { rate }) : undefined },
    { label: t("usage.cards.audio"), value: duration(overview.totalRecordingDurationSeconds, t), hint: withAudio ? t("usage.cards.audioHint", { count: withAudio }) : undefined },
    { label: t("usage.cards.pdf"), value: `${overview.pdfDownloads}` },
    { label: t("usage.cards.lastActivity"), value: activity(overview.lastActivityAt, t, text) },
  ]
  return (
    <ul className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6" aria-label={t("usage.summary")}>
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
