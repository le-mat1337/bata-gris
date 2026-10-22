import Link from "next/link"
import { z } from "zod"
import { clinicalSession } from "@/lib/clinical/server"
import {
  metricsPeriod,
  metricsSchema,
  shiftDay,
  blockSchema,
  BLOCK_LABELS,
} from "@/lib/metrics/clinical"
import { calendarLabel, homeDay } from "@/lib/home/dates"
export const dynamic = "force-dynamic"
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
export default async function RecordsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const raw = await searchParams,
    params = new URLSearchParams()
  for (const [k, v] of Object.entries(raw)) if (typeof v === "string") params.set(k, v)
  const back = new URLSearchParams(params)
  ;["block", "key", "page"].forEach((k) => back.delete(k))
  const backHref = `/metrics?${back}`
  const auth = await clinicalSession()
  if (auth.response) return <p role="alert">Sesión no disponible.</p>
  let data: z.infer<typeof schema> | null = null,
    title = "Registros",
    periodLabel = "",
    categoryLabel = "",
    page = 1
  try {
    const period = metricsPeriod(params),
      block = blockSchema.parse(params.get("block")),
      state = params.get("state") ?? "confirmado"
    page = Number(params.get("page") ?? 1)
    if (
      !Number.isInteger(page) ||
      page < 1 ||
      page > 100000 ||
      !["confirmado", "provisional"].includes(state)
    )
      throw Error()
    title = BLOCK_LABELS[block]
    periodLabel =
      period.start && period.end
        ? `${calendarLabel(period.start)} – ${calendarLabel(shiftDay(period.end, -1))}`
        : "Todo el historial"
    const [response, aggregate] = await Promise.all([
      auth.client.rpc("metrics_records", {
        p_start: period.start,
        p_end: period.end,
        p_block: block,
        p_state: state,
        p_key: params.get("key"),
        p_page: page,
      }),
      params.has("key")
        ? auth.client.rpc("metrics_block", {
            p_start: period.start,
            p_end: period.end,
            p_block: block,
            p_state: state,
          })
        : Promise.resolve(null),
    ])
    if (params.has("key")) {
      const parsed = metricsSchema.safeParse(aggregate?.data)
      if (aggregate?.error || !parsed.success) throw Error()
      categoryLabel =
        parsed.data.rows.find((r) => r.key === params.get("key"))?.label ??
        "Sin registros para la categoría seleccionada"
      const triageLabels: Record<string, string> = {
        bajo: "Bajo",
        moderado: "Moderado",
        alto: "Alto",
        emergencia: "Emergencia",
      }
      categoryLabel = triageLabels[categoryLabel] ?? categoryLabel
    }
    if (response.error) throw Error()
    data = schema.parse(response.data)
  } catch {}
  const pagination = (n: number) => {
    const p = new URLSearchParams(params)
    p.set("page", String(n))
    return `/metrics/records?${p}`
  }
  const returnTo = `/metrics/records?${params}`
  return (
    <div className="mx-auto max-w-5xl space-y-5 p-4 sm:p-8">
      <Link href={backHref} className="inline-flex min-h-11 items-center text-brand-ink underline">
        Volver a Métricas
      </Link>
      <h1 className="page-banner tone-analysis text-3xl font-semibold">{title}</h1>
      <p className="text-sm text-muted-foreground">
        Período: {periodLabel}. Consultas actualmente confirmadas.{" "}
        {params.get("state") === "provisional" ? "Diagnósticos provisionales." : ""}
      </p>
      {!data ? (
        <div role="alert">
          No se pudo consultar el listado.{" "}
          <Link className="underline" href={returnTo}>
            Reintentar
          </Link>
        </div>
      ) : (
        <>
          <p>
            {data.total} consultas · {data.patients} pacientes únicos. Un paciente puede tener
            varias consultas de origen.
          </p>
          {params.get("key") && <p className="break-words text-sm">Categoría: {categoryLabel}</p>}
          <ul className="divide-y rounded-lg border bg-white">
            {data.rows.map((r, i) => (
              <li key={r.id} className="p-4">
                <Link
                  className="inline-flex min-h-11 items-center gap-3 text-brand-ink underline"
                  href={`/consultations/${r.id}?returnTo=${encodeURIComponent(returnTo)}`}
                >
                  Consulta {(page - 1) * 20 + i + 1} ·{" "}
                  {calendarLabel(homeDay(new Date(r.created_at), "America/Argentina/Tucuman"))} ·{" "}
                  {r.patient_id ? "Paciente identificado" : "Anónima"}
                </Link>
              </li>
            ))}
          </ul>
          {!data.rows.length && <p>No hay registros para esta página.</p>}
          <nav aria-label="Páginas del listado" className="flex items-center justify-between gap-4">
            {page > 1 ? (
              <Link className="min-h-11 p-3 underline" href={pagination(page - 1)}>
                Anterior
              </Link>
            ) : (
              <span />
            )}
            <span>
              Página {page} de {Math.max(1, Math.ceil(data.total / 20))}
            </span>
            {page * 20 < data.total && (
              <Link className="min-h-11 p-3 underline" href={pagination(page + 1)}>
                Siguiente
              </Link>
            )}
          </nav>
        </>
      )}
    </div>
  )
}
