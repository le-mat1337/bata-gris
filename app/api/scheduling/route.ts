import { staffSession } from "@/lib/scheduling/session"
import {
  scheduleCommandSchema,
  scheduleQuerySchema,
  slotQuerySchema,
  ERRORS,
} from "@/lib/scheduling/contracts"
import { privateJson } from "@/lib/patients/server"
export async function GET(request: Request) {
  const auth = await staffSession()
  if (!auth.staff) return auth.response
  const url = new URL(request.url),
    slots = url.searchParams.get("mode") === "slots"
  url.searchParams.delete("mode")
  const query = Object.fromEntries(url.searchParams)
  const parsed = slots ? slotQuerySchema.safeParse(query) : scheduleQuerySchema.safeParse(query)
  if (!parsed.success) return privateJson({ error: "Filtros inválidos" }, 400)
  const v = parsed.data
  const result =
    "minutes" in v
      ? await auth.client.rpc("schedule_slots", {
          p_doctor: v.doctor,
          p_day: v.day,
          p_minutes: v.minutes,
          p_exclude: v.exclude ?? null,
        })
      : await auth.client.rpc("schedule_read", {
          p_day: v.day,
          p_days: v.days,
          p_doctor: v.doctor ?? null,
        })
  if (result.error || !result.data)
    return privateJson({ error: "No se pudo actualizar la agenda" }, 503)
  return privateJson(result.data, result.data.status)
}
export async function POST(request: Request) {
  const auth = await staffSession()
  if (!auth.staff) return auth.response
  const parsed = scheduleCommandSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success)
    return privateJson({ error: parsed.error.issues[0]?.message ?? "Datos inválidos" }, 400)
  const { data, error } = await auth.client.rpc(
    new URL(request.url).searchParams.get("preview") === "1"
      ? "schedule_impact"
      : "schedule_command",
    { p_request: parsed.data },
  )
  if (error || !data)
    return privateJson(
      { error: "No se pudo comprobar la operación. Reintentá con los mismos datos." },
      503,
    )
  return privateJson(
    {
      ...data,
      ...(data.status !== 200
        ? {
            error:
              ERRORS[data.code] ||
              (data.status === 404 ? "Registro no disponible" : "No se pudo completar la acción"),
          }
        : {}),
    },
    data.status,
  )
}
