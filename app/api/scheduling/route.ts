import { staffSession } from "@/lib/scheduling/session"
import {
  scheduleCommandSchema,
  scheduleQuerySchema,
  slotQuerySchema,
  ERRORS,
} from "@/lib/scheduling/contracts"
import { privateJson } from "@/lib/patients/server"
import { apiError } from "@/lib/care/server"
import { translateMessage } from "@/lib/i18n/server"
// Solo los mensajes propios del contrato llegan a la pantalla; los de zod por defecto (en inglés) no (ADR-042).
const VALIDATION = "schedule.validation."
export async function GET(request: Request) {
  const auth = await staffSession()
  if (!auth.staff) return auth.response
  const url = new URL(request.url),
    slots = url.searchParams.get("mode") === "slots"
  url.searchParams.delete("mode")
  const query = Object.fromEntries(url.searchParams)
  const parsed = slots ? slotQuerySchema.safeParse(query) : scheduleQuerySchema.safeParse(query)
  if (!parsed.success) return apiError(400, "schedule.errors.invalidFilters")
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
  if (result.error || !result.data) return apiError(503, "schedule.errors.refreshFailed")
  return privateJson(result.data, result.data.status)
}
export async function POST(request: Request) {
  const auth = await staffSession()
  if (!auth.staff) return auth.response
  const parsed = scheduleCommandSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? ""
    return apiError(400, message.startsWith(VALIDATION) ? message : "schedule.errors.invalidData")
  }
  const { data, error } = await auth.client.rpc(
    new URL(request.url).searchParams.get("preview") === "1"
      ? "schedule_impact"
      : "schedule_command",
    { p_request: parsed.data },
  )
  if (error || !data) return apiError(503, "schedule.errors.unverified")
  return privateJson(
    {
      ...data,
      ...(data.status !== 200
        ? {
            error: await translateMessage(
              ERRORS[data.code] ?? (data.status === 404 ? "schedule.errors.notFound" : "schedule.errors.failed"),
            ),
          }
        : {}),
    },
    data.status,
  )
}
