import Link from "next/link"
import { z } from "zod"
import { ArrowLeft } from "lucide-react"
import { clinicalSession } from "@/lib/clinical/server"
import { metricsPeriod, metricsSchema, blockSchema, BLOCK_LABELS, type MetricBlock } from "@/lib/metrics/clinical"
import { periodWords } from "@/lib/metrics/period-words"
import { homeDay } from "@/lib/home/dates"
import { dayInWords, patientDocument } from "@/lib/ui-patient"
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
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
const TITLE: Record<string, string> = {
  cohorte: "Consultas confirmadas",
  triage: "Consultas con prioridad registrada",
  seguimientos: "Consultas con seguimiento indicado",
  derivaciones: "Consultas con derivación aceptada",
}
function heading(block: MetricBlock, key: string | null, category: string, state: string) {
  if (block === "triage" && key && PRIORITY_LEVELS.map(String).includes(key))
    return (
      <>
        Consultas con prioridad <PriorityBadge level={Number(key) as Priority} />
      </>
    )
  if (block === "diagnosticos")
    return key ? `Consultas con «${category}»` : `Consultas con diagnósticos ${state === "provisional" ? "presuntivos" : "confirmados"}`
  if (block === "derivaciones" && key) return `Derivaciones a ${category}`
  if (key) return `${TITLE[block] ?? BLOCK_LABELS[block]}: ${category}`
  return TITLE[block] ?? BLOCK_LABELS[block]
}
/** Registros de Métricas (rework L4): fecha, paciente y documento de cada consulta, leídos con la sesión y los permisos del médico. */
export default async function RecordsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const raw = await searchParams,
    params = new URLSearchParams()
  for (const [k, v] of Object.entries(raw)) if (typeof v === "string") params.set(k, v)
  const back = new URLSearchParams(params)
  ;["block", "key", "page"].forEach((k) => back.delete(k))
  const backHref = `/metrics?${back}`
  const auth = await clinicalSession()
  if (auth.response) return <p role="alert">Sesión no disponible.</p>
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
    periodLabel = periodWords(period)
    const [response, aggregate] = await Promise.all([
      auth.client.rpc("metrics_records", { p_start: period.start, p_end: period.end, p_block: block, p_state: state, p_key: key, p_page: page }),
      key ? auth.client.rpc("metrics_block", { p_start: period.start, p_end: period.end, p_block: block, p_state: state }) : Promise.resolve(null),
    ])
    if (key) {
      const parsed = metricsSchema.safeParse(aggregate?.data)
      if (aggregate?.error || !parsed.success) throw Error()
      category = (parsed.data.rows.find((r) => r.key === key)?.label ?? "sin registros").replace(/\s*·\s*Sin código$/, "")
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
      day: dayInWords(homeDay(new Date(r.created_at), "America/Argentina/Tucuman")),
      name: r.patient_id ? (person?.full_name ?? "Paciente identificado") : "Consulta anónima",
      document: person ? patientDocument(person) : "",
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
        Volver a Métricas
      </Link>
      <header className="space-y-2">
        <p className="text-body-sm font-semibold text-ink-muted">{BLOCK_LABELS[block]}</p>
        <h1 className="flex flex-wrap items-center gap-3 text-title-sm sm:text-title">{heading(block, key, category, state)}</h1>
        <p className="text-body text-ink-muted">
          Consultas confirmadas · {periodLabel || "período sin leer"}
          {state === "provisional" ? " · diagnósticos presuntivos" : ""}
        </p>
      </header>
      {!data ? (
        <div role="alert" className="space-y-2 rounded-card border border-danger-border bg-danger-soft p-4 text-body-sm text-danger-ink">
          <p>No se pudo consultar el listado.</p>
          <Link className="font-semibold underline" href={returnTo}>
            Reintentar
          </Link>
        </div>
      ) : (
        <>
          <p className="text-body font-semibold">
            {plural(data.total, "consulta", "consultas")} · {plural(data.patients, "paciente", "pacientes")}{" "}
            <span className="font-normal text-ink-muted">· un paciente puede tener varias consultas</span>
          </p>
          {rows.length ? (
            <>
              <div className="hidden overflow-hidden rounded-card border border-line bg-surface md:block">
                <table className="w-full text-left">
                  <thead className="bg-surface-muted">
                    <tr className="text-meta uppercase tracking-wide text-ink-muted">
                      <th className="px-4 py-3 font-medium">Fecha</th>
                      <th className="px-4 py-3 font-medium">Paciente</th>
                      <th className="px-4 py-3 font-medium">Estado</th>
                      <th className="px-4 py-3">
                        <span className="sr-only">Acciones</span>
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
                          <StatusTag tone="success">Confirmada</StatusTag>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Link href={r.href} className="inline-flex min-h-11 items-center rounded-control px-3 text-body-sm font-semibold text-brand-ink hover:bg-brand-soft">
                            Ver consulta<span className="sr-only"> de {r.name} del {r.day}</span>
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
                      Ver consulta<span className="sr-only"> de {r.name} del {r.day}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="text-body-sm text-ink-muted">No hay registros para esta página.</p>
          )}
          <nav aria-label="Páginas del listado" className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-body-sm text-ink-muted" role="status">
              {rows.length ? `Mostrando ${first}–${first + rows.length - 1} de ${data.total}` : `Página ${page}`}
            </p>
            <div className="flex gap-2">
              {pageLink(page > 1, pagination(page - 1), "Anterior")}
              {pageLink(page * PAGE < data.total, pagination(page + 1), "Siguiente")}
            </div>
          </nav>
        </>
      )}
    </div>
  )
}
