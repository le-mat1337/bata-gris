import Link from "next/link"
import { z } from "zod"
import { ArrowLeft } from "lucide-react"
import type { ReactNode } from "react"
import { getLocale, getTranslations } from "next-intl/server"
import { clinicalSession } from "@/lib/clinical/server"
import { METRICS_ZONE, metricsPeriod, metricsSchema, blockSchema, type MetricBlock } from "@/lib/metrics/clinical"
import { periodWords } from "@/lib/metrics/period-words"
import { diagnosisLabel, storedLabel } from "@/lib/metrics/labels"
import { formatDateTime } from "@/lib/i18n/format"
import type { Translator } from "@/lib/i18n/types"
import { patientDocument } from "@/lib/ui-patient"
import { PriorityBadge } from "@/components/ui/priority-badge"
import { StatusTag } from "@/components/ui/status-tag"
import { PatientAvatar } from "@/components/patients/patient-avatar"
import { PRIORITY_LEVELS } from "@/lib/ui-priority"
import type { Priority } from "@/lib/voice/contracts"
export const dynamic = "force-dynamic"
const PAGE = 20
const schema = z.object({
  total: z.number(),
  patients: z.number(),
  rows: z.array(
    z.object({
      id: z.string().uuid(),
      patient_id: z.string().uuid().nullable(),
      created_at: z.string(),
    }),
  ),
})
type PatientRow = { id: string; full_name: string | null; dni: string | null; document_type: string | null; document_country: string | null }
const TITLED = ["cohorte", "triage", "seguimientos", "derivaciones"] as const
const title = (block: MetricBlock, t: Translator<"metrics">) =>
  (TITLED as readonly string[]).includes(block) ? t(`records.titles.${block as (typeof TITLED)[number]}`) : t(`blocks.${block}`)
const sr = (chunks: ReactNode) => <span className="sr-only">{chunks}</span>
function heading(block: MetricBlock, key: string | null, category: string, state: string, t: Translator<"metrics">): ReactNode {
  if (block === "triage" && key && PRIORITY_LEVELS.map(String).includes(key))
    return t.rich("records.withPriority", { badge: () => <PriorityBadge level={Number(key) as Priority} /> })
  if (block === "diagnosticos") return key ? t("records.withDiagnosis", { category }) : t("records.withDiagnoses", { state })
  if (block === "derivaciones" && key) return t("records.referralsTo", { category })
  if (key) return `${title(block, t)}: ${category}`
  return title(block, t)
}
/** Registros de Métricas (rework L4): fecha, paciente y documento de cada consulta, leídos con la sesión y los permisos del médico. */
export default async function RecordsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const raw = await searchParams,
    params = new URLSearchParams()
  for (const [k, v] of Object.entries(raw)) if (typeof v === "string") params.set(k, v)
  const back = new URLSearchParams(params)
  ;["block", "key", "page"].forEach((k) => back.delete(k))
  const backHref = `/metrics?${back}`
  const [t, tPatients, locale] = await Promise.all([getTranslations("metrics"), getTranslations("patients"), getLocale()])
  const auth = await clinicalSession()
  if (auth.response) return <p role="alert">{t("records.sessionUnavailable")}</p>
  let data: z.infer<typeof schema> | null = null,
    block: MetricBlock = "cohorte",
    periodLabel = "",
    category = "",
    page = 1,
    people = new Map<string, PatientRow>()
  const state = params.get("state") ?? "confirmado"
  const key = params.get("key")
  try {
    const period = metricsPeriod(params)
    block = blockSchema.parse(params.get("block"))
    page = Number(params.get("page") ?? 1)
    if (!Number.isInteger(page) || page < 1 || page > 100000 || !["confirmado", "provisional"].includes(state)) throw Error()
    periodLabel = periodWords(period, t, locale)
    const [response, aggregate] = await Promise.all([
      auth.client.rpc("metrics_records", { p_start: period.start, p_end: period.end, p_block: block, p_state: state, p_key: key, p_page: page }),
      key ? auth.client.rpc("metrics_block", { p_start: period.start, p_end: period.end, p_block: block, p_state: state }) : Promise.resolve(null),
    ])
    if (key) {
      const parsed = metricsSchema.safeParse(aggregate?.data)
      if (aggregate?.error || !parsed.success) throw Error()
      const label = parsed.data.rows.find((r) => r.key === key)?.label
      category = label === undefined ? t("records.noRecordsCategory") : block === "diagnosticos" ? diagnosisLabel(label, t) : storedLabel(label, t, locale)
    }
    if (response.error) throw Error()
    data = schema.parse(response.data)
    const ids = [...new Set(data.rows.map((r) => r.patient_id).filter((id): id is string => !!id))]
    if (ids.length) {
      // Sin nombre no se puede volver a una consulta; si la lectura falla, la fila igual enlaza.
      const { data: rows } = await auth.client.from("patients").select("id,full_name,dni,document_type,document_country").in("id", ids)
      people = new Map((rows ?? []).map((p) => [p.id, p as PatientRow]))
    }
  } catch {}
  const pagination = (n: number) => {
    const p = new URLSearchParams(params)
    p.set("page", String(n))
    return `/metrics/records?${p}`
  }
  const returnTo = `/metrics/records?${params}`
  const first = (page - 1) * PAGE + 1
  const rows = (data?.rows ?? []).map((r) => {
    const person = r.patient_id ? people.get(r.patient_id) : undefined
    return {
      id: r.id,
      day: formatDateTime(locale, r.created_at, { timeZone: METRICS_ZONE, day: "numeric", month: "long", year: "numeric" }),
      name: r.patient_id ? (person?.full_name ?? t("records.identifiedPatient")) : t("records.anonymousConsultation"),
      document: person ? patientDocument(person, { t: tPatients, locale }) : "",
      href: `/consultations/${r.id}?returnTo=${encodeURIComponent(returnTo)}`,
    }
  })
  const pageLink = (enabled: boolean, href: string, label: string) =>
    enabled ? (
      <Link href={href} className="ui-button button-outline tone-neutral inline-flex min-h-11 items-center rounded-control border px-4 text-body-sm font-semibold">
        {label}
      </Link>
    ) : (
      <span aria-disabled="true" className="inline-flex min-h-11 cursor-not-allowed items-center rounded-control border border-line px-4 text-body-sm font-semibold text-ink-subtle">
        {label}
      </span>
    )
  return (
    <div className="mx-auto max-w-reading space-y-5 px-4 py-6 sm:px-6 lg:py-8">
      <Link href={backHref} className="inline-flex min-h-11 items-center gap-2 text-body-sm font-semibold text-brand-ink hover:underline">
        <ArrowLeft className="size-4" aria-hidden="true" />
        {t("records.back")}
      </Link>
      <header className="space-y-2">
        <p className="text-body-sm font-semibold text-ink-muted">{t(`blocks.${block}`)}</p>
        <h1 className="flex flex-wrap items-center gap-3 text-title-sm sm:text-title">{heading(block, key, category, state, t)}</h1>
        <p className="text-body text-ink-muted">{t("records.subtitle", { period: periodLabel || t("records.periodUnread"), state })}</p>
      </header>
      {!data ? (
        <div role="alert" className="space-y-2 rounded-card border border-danger-border bg-danger-soft p-4 text-body-sm text-danger-ink">
          <p>{t("records.loadError")}</p>
          <Link className="font-semibold underline" href={returnTo}>
            {t("retry")}
          </Link>
        </div>
      ) : (
        <>
          <p className="text-body font-semibold">
            {t("records.totals", { total: data.total, patients: data.patients })}{" "}
            <span className="font-normal text-ink-muted">{t("records.totalsNote")}</span>
          </p>
          {rows.length ? (
            <>
              <div className="hidden overflow-hidden rounded-card border border-line bg-surface md:block">
                <table className="w-full text-left">
                  <thead className="bg-surface-muted">
                    <tr className="text-meta uppercase tracking-wide text-ink-muted">
                      <th className="px-4 py-3 font-medium">{t("records.columns.date")}</th>
                      <th className="px-4 py-3 font-medium">{t("records.columns.patient")}</th>
                      <th className="px-4 py-3 font-medium">{t("records.columns.status")}</th>
                      <th className="px-4 py-3">
                        <span className="sr-only">{t("records.columns.actions")}</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.id} className="border-t border-line">
                        <td className="px-4 py-3 text-body-sm tabular-nums">{r.day}</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <PatientAvatar name={r.name} />
                            <div className="min-w-0">
                              <p className="break-words font-semibold">{r.name}</p>
                              {r.document && <p className="text-body-sm text-ink-muted tabular-nums">{r.document}</p>}
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <StatusTag tone="success">{t("records.confirmed")}</StatusTag>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Link href={r.href} className="inline-flex min-h-11 items-center rounded-control px-3 text-body-sm font-semibold text-brand-ink hover:bg-brand-soft">
                            {t.rich("records.view", { name: r.name, day: r.day, sr })}
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <ul className="divide-y divide-line rounded-card border border-line bg-surface md:hidden">
                {rows.map((r) => (
                  <li key={r.id} className="space-y-2 p-4">
                    <div className="flex items-center gap-3">
                      <PatientAvatar name={r.name} />
                      <div className="min-w-0">
                        <p className="break-words font-semibold">{r.name}</p>
                        <p className="text-body-sm text-ink-muted tabular-nums">{[r.document, r.day].filter(Boolean).join(" · ")}</p>
                      </div>
                    </div>
                    <Link href={r.href} className="-ml-3 inline-flex min-h-11 items-center rounded-control px-3 text-body-sm font-semibold text-brand-ink hover:bg-brand-soft">
                      {t.rich("records.view", { name: r.name, day: r.day, sr })}
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="text-body-sm text-ink-muted">{t("records.emptyPage")}</p>
          )}
          <nav aria-label={t("records.pages")} className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-body-sm text-ink-muted" role="status">
              {rows.length ? t("records.showing", { from: first, to: first + rows.length - 1, total: data.total }) : t("records.page", { page })}
            </p>
            <div className="flex gap-2">
              {pageLink(page > 1, pagination(page - 1), t("records.previous"))}
              {pageLink(page * PAGE < data.total, pagination(page + 1), t("records.next"))}
            </div>
          </nav>
        </>
      )}
    </div>
  )
}
