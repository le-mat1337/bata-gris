import { Input } from "@/components/ui/input"
import { PopulationPreferences } from "@/components/metrics/population-preferences"
import { POPULATION_KEYS, populationPreferencesSchema } from "@/lib/clinical/contracts"
import Link from "next/link"
import { z } from "zod"
import { createClient } from "@/lib/supabase/server"
import { parseIsoDate } from "@/lib/consultations/follow-up"

export const dynamic = "force-dynamic"
const row = z.object({ label: z.string(), count: z.number().int().nonnegative() })
const populationSchema = z.object({ consultations: z.number(), patients: z.number(), anonymous: z.number(), first: z.number(), returning: z.number(), triage: z.array(row), diagnoses: z.array(row.extend({ state: z.enum(["confirmado", "provisional"]) })), gender: z.array(row), age: z.array(row) })
const labels: Record<string, string> = { sin_clasificacion: "Sin clasificación final", unknown: "No informado", female: "Femenino", male: "Masculino", non_binary: "No binario", other: "Otro", bajo: "Bajo", moderado: "Moderado", alto: "Alto", emergencia: "Emergencia" }
function Distribution({ title, rows, denominator }: { title: string; rows: z.infer<typeof row>[]; denominator: number }) {
  return <section className="space-y-2"><h2 className="text-xl font-semibold">{title}</h2><p>Denominador: {denominator}</p><table className="w-full text-left"><caption className="sr-only">{title}, cantidades y porcentajes</caption><thead><tr><th scope="col">Categoría</th><th scope="col">Cantidad</th><th scope="col">Porcentaje</th></tr></thead><tbody>{rows.map(r => <tr key={r.label}><th scope="row" className={r.label === "emergencia" ? "text-red-700" : ""}>{labels[r.label] ?? r.label}</th><td>{r.count}</td><td>{denominator ? `${(100 * r.count / denominator).toFixed(1)}%` : "—"}</td></tr>)}</tbody></table>{!rows.length && <p>Sin observaciones en el período.</p>}</section>
}
export default async function PopulationPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Tucuman", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date())
  const tomorrow = new Date(`${today}T00:00:00Z`); tomorrow.setUTCDate(tomorrow.getUTCDate() + 1)
  const beginning = new Date(tomorrow); beginning.setUTCDate(beginning.getUTCDate() - 30)
  const start = typeof params.start === "string" ? params.start : beginning.toISOString().slice(0,10)
  const end = typeof params.end === "string" ? params.end : tomorrow.toISOString().slice(0,10)
  const valid = parseIsoDate(start) && parseIsoDate(end) && start < end
  const client = await createClient()
  const {data:{user}}=await client.auth.getUser()
  const [clinical,legacy]=await Promise.all([
    client.from("clinical_population_preferences").select("enabled").eq("doctor_id",user?.id??"").maybeSingle(),
    client.from("doctor_dashboard_preferences").select("enabled_metrics").eq("doctor_id",user?.id??"").maybeSingle(),
  ])
  const preference=populationPreferencesSchema.safeParse(clinical.data)
  const preferenceError=clinical.error||legacy.error||(clinical.data&&!preference.success)
  const enabled:string[]=preference.success?preference.data.enabled:legacy.data?[
    ...(legacy.data.enabled_metrics.includes("gender_distribution")?["genero"]:[]),
    ...(legacy.data.enabled_metrics.includes("age_distribution")?["edad"]:[]),
  ]:[...POPULATION_KEYS]
  const response = valid ? await client.rpc("clinical_population", { p_start: start, p_end: end }) : null
  const parsed = populationSchema.safeParse(response?.data)
  const data = parsed.success && !response?.error ? parsed.data : null
  return <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-8">
    <Link href="/metrics" className="underline">Métricas de actividad</Link><h1 className="text-3xl font-semibold">Población atendida</h1>
    <p>America/Argentina/Tucuman. Consultas actualmente validadas por fecha de creación, la fecha de consulta disponible. Inicio inclusivo; fin exclusivo.</p>
    <form className="flex flex-wrap gap-4"><label>Inicio<Input name="start" type="date" defaultValue={start} className="block rounded border p-2" /></label><label>Fin exclusivo<Input name="end" type="date" defaultValue={end} className="block rounded border p-2" /></label><button className="rounded border px-4" type="submit">Aplicar período</button></form>
    {preferenceError?<p role="alert">No se pudieron leer las preferencias.</p>:<PopulationPreferences initial={enabled} />}
    {!valid ? <p role="alert">Revisá las fechas y el orden del período.</p> : !data ? <p role="alert">No se pudieron consultar los agregados clínicos. No equivale a cero pacientes.</p> : <>
      {enabled.includes("cohorte") && <p>Consultas: {data.consultations} · Pacientes únicos por ficha: {data.patients} · Consultas anónimas: {data.anonymous}</p>}
      {enabled.includes("visitas") && <Distribution title="Primera consulta / reconsulta" denominator={data.consultations} rows={[{ label: "Primera validada del historial accesible", count: data.first }, { label: "Reconsulta", count: data.returning }, { label: "Desconocida (anónimas)", count: data.anonymous }]} />}
      {enabled.includes("triage") && <Distribution title="Triage final médico" denominator={data.consultations} rows={data.triage} />}
      <p>Los históricos sin resultado v2 no aportan clasificación final. Rojo corresponde exclusivamente a emergencia.</p>
      {enabled.includes("diagnosticos") && <Distribution title="Diagnósticos confirmados" denominator={data.consultations} rows={data.diagnoses.filter(d => d.state === "confirmado")} />}
      {enabled.includes("diagnosticos") && <details><summary className="min-h-11 cursor-pointer py-2">Diagnósticos provisionales</summary><Distribution title="Provisionales" denominator={data.consultations} rows={data.diagnoses.filter(d => d.state === "provisional")} /></details>}
      <p>Cada diagnóstico cuenta una vez por consulta. Los múltiples diagnósticos pueden superar 100%. Descartados excluidos. Textos agrupados literalmente, sin fusionar sinónimos; códigos verificados agrupados por sistema, versión y código.</p>
      {enabled.includes("genero") && <Distribution title="Género administrativo actual" denominator={data.patients} rows={data.gender} />}
      {enabled.includes("edad") && <Distribution title="Edad en la última consulta del período" denominator={data.patients} rows={data.age} />}
      <p>Una observación por ficha. Género y fecha de nacimiento provienen de la ficha disponible. Edad histórica sin fecha de nacimiento: desconocida.</p>
    </>}
  </div>
}
