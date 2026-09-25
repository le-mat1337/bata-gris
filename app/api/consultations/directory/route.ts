import { z } from "zod"
import { getAuthenticatedDoctor, privateJson } from "@/lib/patients/server"
import { isCalendarDay, isValidTimeZone } from "@/lib/home/dates"

const schema = z
  .object({
    query: z.string().trim().max(150).default(""),
    status: z
      .enum(["pending", "validated", "draft", "summarized", "ai_generated", "transcribed"])
      .optional(),
    from: z.string().refine(isCalendarDay).optional(),
    to: z.string().refine(isCalendarDay).optional(),
    timeZone: z.string().max(100).refine(isValidTimeZone),
    sort: z.enum(["latest", "oldest"]).default("latest"),
    page: z.number().int().min(1).max(1000000).default(1),
  })
  .strict()
  .refine((f) => !f.from || !f.to || f.from <= f.to)

export async function POST(request: Request) {
  try {
    const auth = await getAuthenticatedDoctor()
    if (auth.doctorId === null) return auth.response
    const parsed = schema.safeParse(await request.json().catch(() => null))
    if (!parsed.success) return privateJson({ error: "Filtros inválidos" }, 400)
    const f = parsed.data
    const { data, error } = await auth.supabase.rpc("consultation_directory", {
      p_query: f.query,
      p_status: f.status ?? null,
      p_from: f.from ?? null,
      p_to: f.to ?? null,
      p_timezone: f.timeZone,
      p_sort: f.sort,
      p_page: f.page,
    })
    if (error) return privateJson({ error: "No se pudieron cargar las consultas" }, 500)
    return privateJson(data)
  } catch {
    return privateJson({ error: "No se pudieron cargar las consultas" }, 500)
  }
}
