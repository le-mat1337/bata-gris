import type { AdminDoctorUsageRow } from "@/lib/admin/usage-analytics"
import { activity, feedback, modality, recorded } from "./usage-format"

/**
 * Uso por profesional (rework L4). Presentacional: recibe filas ya agregadas server-side (detrás de
 * requireAdmin). Solo identidad profesional del médico y conteos de uso, sin contenido clínico.
 * En escritorio la tabla se recorre con teclado; en celulares cada médico es una tarjeta.
 */
export function AdminDoctorUsageTable({ rows }: { rows: AdminDoctorUsageRow[] }) {
  if (rows.length === 0) return <p className="text-body-sm text-ink-muted">No hay médicos con cuenta para mostrar.</p>
  const confirmed = (r: AdminDoctorUsageRow) => (r.totalConsultations ? `${r.validatedConsultations} · ${Math.round(r.validationRate * 100)} %` : `${r.validatedConsultations}`)
  const head = ["Médico", "Consultas", "Confirmadas", "Audio", "Cómo se cargaron", "PDF", "Seguimientos", "Opinión sobre la IA", "Última actividad"]
  const right = new Set(["Consultas", "Confirmadas", "PDF", "Seguimientos"])
  return (
    <>
      <div className="hidden overflow-x-auto rounded-control border border-line md:block" tabIndex={0} role="region" aria-label="Uso por médico (se desplaza a los costados)">
        <table className="w-full text-left text-body-sm">
          <thead className="bg-surface-muted">
            <tr className="text-meta uppercase tracking-wide text-ink-muted">
              {head.map((h) => (
                <th key={h} className={`whitespace-nowrap px-4 py-3 font-medium ${right.has(h) ? "text-right" : ""}`}>
                  {h}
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
                    con resumen {r.summarizedConsultations} · con IA {r.aiGeneratedConsultations}
                  </p>
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{confirmed(r)}</td>
                <td className="whitespace-nowrap px-4 py-3 tabular-nums">{recorded(r)}</td>
                <td className="whitespace-nowrap px-4 py-3">{modality(r)}</td>
                <td className="px-4 py-3 text-right tabular-nums">{r.pdfDownloads}</td>
                <td className="px-4 py-3 text-right tabular-nums">{r.followupUpdates}</td>
                <td className="whitespace-nowrap px-4 py-3">{feedback(r)}</td>
                <td className="whitespace-nowrap px-4 py-3">{activity(r.lastActivityAt)}</td>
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
              <p className="text-body-sm text-ink-muted">{activity(r.lastActivityAt)}</p>
            </div>
            <dl className="grid grid-cols-[9rem_1fr] gap-x-4 gap-y-1 text-body-sm">
              {(
                [
                  ["Consultas", `${r.totalConsultations} · ${confirmed(r)} confirmadas`],
                  ["Audio", recorded(r)],
                  ["Cómo se cargaron", modality(r)],
                  ["PDF", String(r.pdfDownloads)],
                  ["Seguimientos", String(r.followupUpdates)],
                  ["Opinión sobre la IA", feedback(r)],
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
