import { z } from "zod"
import { getAuthenticatedDoctor, privateJson } from "@/lib/patients/server"
import { isCalendarDay } from "@/lib/home/dates"
const schema = z
  .object({
    day: z.string().refine(isCalendarDay),
    cursor: z
      .object({ date: z.string().refine(isCalendarDay), id: z.string().uuid() })
      .strict()
      .optional(),
  })
  .strict()
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await getAuthenticatedDoctor()
    if (auth.doctorId === null) return auth.response
    const { id } = await params
    if (!z.string().uuid().safeParse(id).success)
      return privateJson({ error: "Paciente no disponible" }, 404)
    const parsed = schema.safeParse(await request.json().catch(() => null))
    if (!parsed.success) return privateJson({ error: "Filtros inválidos" }, 400)
    const { day, cursor } = parsed.data
    const { data: patient, error } = await auth.supabase
      .from("patients")
      .select(
        "id,full_name,dni,birth_date,age,coverage,coverage_status,phone,email,locality,document_type,document_country,document_unknown,nationalities,apartment,no_last_name,birth_date_unknown,no_contact,contact_owner,responsible_name,responsible_relationship,phone_country,coverage_name_unknown",
      )
      .eq("doctor_id", auth.doctorId)
      .eq("id", id)
      .maybeSingle()
    if (error) return privateJson({ error: "No se pudo cargar la ficha" }, 500)
    if (!patient) return privateJson({ error: "Paciente no disponible" }, 404)
    let following = auth.supabase
      .from("consultations")
      .select("id,status,created_at,follow_up_date", { count: "exact" })
      .eq("doctor_id", auth.doctorId)
      .eq("patient_id", id)
      .eq("follow_up_required", true)
      .gte("follow_up_date", day)
    if (cursor)
      following = following.or(
        `follow_up_date.gt.${cursor.date},and(follow_up_date.eq.${cursor.date},id.gt.${cursor.id})`,
      )
    const [history, followup] = await Promise.all([
      cursor
        ? Promise.resolve(null)
        : auth.supabase
            .from("consultations")
            .select("id,status,created_at")
            .eq("doctor_id", auth.doctorId)
            .eq("patient_id", id)
            .order("created_at", { ascending: false })
            .order("id", { ascending: false })
            .limit(2),
      following.order("follow_up_date").order("id").limit(6),
    ])
    const rows = followup.error ? null : (followup.data ?? []).slice(0, 5)
    const last = rows?.at(-1)
    return privateJson({
      patient,
      history: history?.error ? null : history?.data,
      followup: rows,
      followupTotal: followup.error ? null : followup.count,
      next:
        !followup.error && (followup.data?.length ?? 0) > 5 && last
          ? { date: last.follow_up_date, id: last.id }
          : null,
    })
  } catch {
    return privateJson({ error: "No se pudo cargar la ficha" }, 500)
  }
}
