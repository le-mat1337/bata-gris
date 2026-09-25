import { z } from "zod"
import { getAuthenticatedDoctor, privateJson } from "@/lib/patients/server"
import {
  isCalendarDay,
  isValidTimeZone,
  PENDING_STATUSES,
} from "@/lib/home/dates"
const schema = z
  .object({
    query: z.string().trim().max(150).default(""),
    filter: z.enum(["all", "pending", "followup"]).default("all"),
    sort: z.enum(["latest", "name", "recent"]).default("latest"),
    day: z.string().refine(isCalendarDay),
    timeZone: z.string().max(100).refine(isValidTimeZone),
    before: z.string().datetime({ offset: true }).optional(),
    cursor: z
      .object({
        id: z.string().uuid(),
        date: z.string().datetime({ offset: true }).nullable(),
        name: z.string().max(1000).nullable(),
      })
      .strict()
      .nullable()
      .optional(),
  })
  .strict()
export async function POST(request: Request) {
  try {
    const auth = await getAuthenticatedDoctor()
    if (auth.doctorId === null) return auth.response
    const parsed = schema.safeParse(await request.json().catch(() => null))
    if (!parsed.success) return privateJson({ error: "Filtros inválidos" }, 400)
    const f = parsed.data
    const before = f.before ?? new Date().toISOString()
    const { data, error } = await auth.supabase.rpc("patient_directory", {
      p_query: f.query,
      p_filter: f.filter,
      p_sort: f.sort,
      p_day: f.day,
      p_before: before,
      p_pending: PENDING_STATUSES,
      p_cursor: f.cursor ?? null,
    })
    if (error || !data)
      return privateJson({ error: "No se pudo cargar el directorio" }, 500)
    const patients = data.patients.slice(0, 10)
    const last = patients.at(-1)
    return privateJson({
      ...data,
      patients,
      before,
      next:
        data.patients.length > 10 && last
          ? { id: last.id, date: last.sort_date, name: last.sort_name }
          : null,
    })
  } catch {
    return privateJson({ error: "No se pudo cargar el directorio" }, 500)
  }
}
