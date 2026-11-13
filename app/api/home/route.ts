import { z } from "zod"
import { getAuthenticatedDoctor, privateJson } from "@/lib/patients/server"
import { apiError } from "@/lib/care/server"
import {
  isCalendarDay,
  isValidTimeZone,
  PENDING_STATUSES,
} from "@/lib/home/dates"

const schema = z
  .object({
    // Solo filtros de lectura: no afectan identidad, permisos ni fechas persistidas.
    day: z.string().refine(isCalendarDay),
    timeZone: z.string().min(1).max(100).refine(isValidTimeZone),
    block: z.enum(["pending", "recent", "today", "future"]),
    cursor: z
      .object({
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        id: z.string().uuid(),
      })
      .strict()
      .optional(),
  })
  .strict()
export async function POST(request: Request) {
  try {
    const auth = await getAuthenticatedDoctor()
    if (auth.doctorId === null) return auth.response
    const parsed = schema.safeParse(await request.json().catch(() => null))
    if (!parsed.success) return apiError(400, "staffShell.home.errors.invalidFilters")
    const { block, cursor, day: today } = parsed.data
    const following = block === "today" || block === "future"
    if (cursor && !following) return apiError(400, "staffShell.home.errors.invalidFilters")
    const limit = block === "pending" ? 5 : block === "recent" ? 3 : 2
    let query = auth.supabase
      .from("consultations")
      .select(
        `id,status,created_at,validated_at,patient:patients(full_name,dni,birth_date)${following ? ",follow_up_date,follow_up_notes" : ""}`,
        { count: "exact" },
      )
      .eq("doctor_id", auth.doctorId)
    if (block === "pending")
      query = query
        .in("status", PENDING_STATUSES)
        .order("created_at", { ascending: false })
    if (block === "recent")
      query = query
        .eq("status", "validated")
        .order("validated_at", { ascending: false, nullsFirst: false })
    if (following) {
      query = query.eq("follow_up_required", true)
      query =
        block === "today"
          ? query.eq("follow_up_date", today)
          : query.gt("follow_up_date", today)
      if (cursor)
        query = query.or(
          `follow_up_date.gt.${cursor.date},and(follow_up_date.eq.${cursor.date},id.gt.${cursor.id})`,
        )
      query = query.order("follow_up_date", { ascending: true })
    }
    const { data, error, count } = await query
      .order("id", { ascending: following })
      .limit(limit + (following ? 1 : 0))
    if (error || count === null) return apiError(500, "staffShell.home.errors.blockFailed")
    const rows = (data ?? []).slice(0, limit)
    const last = rows.at(-1) as unknown as
      | { id: string; follow_up_date: string }
      | undefined
    return privateJson({
      rows,
      total: count,
      today,
      next:
        following && (data?.length ?? 0) > limit && last
          ? { date: last.follow_up_date, id: last.id }
          : null,
    })
  } catch {
    return apiError(500, "staffShell.home.errors.blockFailed")
  }
}
