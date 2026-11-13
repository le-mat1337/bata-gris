import { useLocale, useTranslations } from "next-intl"
import type { AdminDoctorUsageRow } from "@/lib/admin/usage-analytics"
import { activity, feedback, modality, recorded } from "./usage-format"

/**
 * Uso por profesional (rework L4). Presentacional: recibe filas ya agregadas server-side (detrás de
 * requireAdmin). Solo identidad profesional del médico y conteos de uso, sin contenido clínico.
 * En escritorio la tabla se recorre con teclado; en celulares cada médico es una tarjeta.
 */
const HEAD = ["doctor", "consultations", "confirmed", "audio", "modality", "pdf", "followUps", "feedback", "lastActivity"] as const
const RIGHT = new Set<(typeof HEAD)[number]>(["consultations", "confirmed", "pdf", "followUps"])

export function AdminDoctorUsageTable({ rows }: { rows: AdminDoctorUsageRow[] }) {
  const t = useTranslations("admin")
  const text = { t: useTranslations("patients"), locale: useLocale() }
  if (rows.length === 0) return <p className="text-body-sm text-ink-muted">{t("usage.table.empty")}</p>
  const confirmed = (r: AdminDoctorUsageRow) =>
    r.totalConsultations ? t("usage.table.confirmedRate", { count: r.validatedConsultations, rate: Math.round(r.validationRate * 100) }) : `${r.validatedConsultations}`
  return (
    <>
      <div className="hidden overflow-x-auto rounded-control border border-line md:block" tabIndex={0} role="region" aria-label={t("usage.table.region")}>
        <table className="w-full text-left text-body-sm">
          <thead className="bg-surface-muted">
            <tr className="text-meta uppercase tracking-wide text-ink-muted">
              {HEAD.map((h) => (
                <th key={h} className={`whitespace-nowrap px-4 py-3 font-medium ${RIGHT.has(h) ? "text-right" : ""}`}>
                  {t(`usage.table.columns.${h}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.doctorId} className="border-t border-line align-top">
                <td className="px-4 py-3">
                  <p className="whitespace-nowrap font-semibold">{r.doctorName}</p>
                  <p className="text-ink-muted">{r.doctorEmail}</p>
                  <p className="tabular-nums text-ink-muted">{r.licenseNumber}</p>
                </td>
                <td className="px-4 py-3 text-right tabular-nums">
                  <p className="font-semibold">{r.totalConsultations}</p>
                  <p className="whitespace-nowrap text-meta text-ink-muted">
                    {t("usage.table.withSummary", { summarized: r.summarizedConsultations, ai: r.aiGeneratedConsultations })}
                  </p>
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{confirmed(r)}</td>
                <td className="whitespace-nowrap px-4 py-3 tabular-nums">{recorded(r, t)}</td>
                <td className="whitespace-nowrap px-4 py-3">{modality(r, t)}</td>
                <td className="px-4 py-3 text-right tabular-nums">{r.pdfDownloads}</td>
                <td className="px-4 py-3 text-right tabular-nums">{r.followupUpdates}</td>
                <td className="whitespace-nowrap px-4 py-3">{feedback(r, t)}</td>
                <td className="whitespace-nowrap px-4 py-3">{activity(r.lastActivityAt, t, text)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="divide-y divide-line md:hidden">
        {rows.map((r) => (
          <li key={r.doctorId} className="space-y-2 py-3">
            <div>
              <p className="break-words font-semibold">{r.doctorName}</p>
              <p className="text-body-sm text-ink-muted">{activity(r.lastActivityAt, t, text)}</p>
            </div>
            <dl className="grid grid-cols-[9rem_1fr] gap-x-4 gap-y-1 text-body-sm">
              {(
                [
                  [t("usage.table.columns.consultations"), t("usage.table.mobileConsultations", { total: r.totalConsultations, confirmed: confirmed(r) })],
                  [t("usage.table.columns.audio"), recorded(r, t)],
                  [t("usage.table.columns.modality"), modality(r, t)],
                  [t("usage.table.columns.pdf"), String(r.pdfDownloads)],
                  [t("usage.table.columns.followUps"), String(r.followupUpdates)],
                  [t("usage.table.columns.feedback"), feedback(r, t)],
                ] as const
              ).map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-ink-muted">{k}</dt>
                  <dd className="min-w-0 break-words font-medium">{v}</dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
    </>
  )
}
