import { z } from "zod"
import { clinicalSession } from "@/lib/clinical/server"
import { privateJson } from "@/lib/patients/server"
import { PENDING_STATUSES } from "@/lib/home/dates"
import { historyCard, type HistoryRow } from "@/lib/patients/history"
const schema = z
  .object({
    status: z.enum(["all", "pending", "validated"]).default("all"),
    sort: z.enum(["latest", "oldest"]).default("latest"),
    page: z.number().int().min(1).max(1000000).default(1),
    from: z.string().datetime({ offset: true }).optional(),
    until: z.string().datetime({ offset: true }).optional(),
  })
  .strict()
  .refine((f) => !f.from || !f.until || Date.parse(f.from) < Date.parse(f.until))
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await clinicalSession()
    if (auth.response) return auth.response
    const { id } = await params
    if (!z.string().uuid().safeParse(id).success)
      return privateJson({ error: "Paciente no disponible" }, 404)
    const parsed = schema.safeParse(await request.json().catch(() => null))
    if (!parsed.success) return privateJson({ error: "Filtros inválidos" }, 400)
    const patient = await auth.client
      .from("patients")
      .select("id")
      .eq("id", id)
      .eq("doctor_id", auth.doctorId)
      .maybeSingle()
    if (patient.error) throw new Error()
    if (!patient.data) return privateJson({ error: "Paciente no disponible" }, 404)
    const f = parsed.data
    let query = auth.client
      .from("consultations")
      .select(
        "id,status,created_at,clinical_summary,structured_data,doctor_validated_output,follow_up_required,follow_up_date,follow_up_notes,interconsultation_decision,interconsultation_specialty,interconsultation_notes",
        { count: "exact" },
      )
      .eq("patient_id", id)
      .eq("doctor_id", auth.doctorId)
    if (f.status === "pending") query = query.in("status", PENDING_STATUSES)
    if (f.status === "validated") query = query.eq("status", "validated")
    if (f.from) query = query.gte("created_at", f.from)
    if (f.until) query = query.lt("created_at", f.until)
    const result = await query
      .order("created_at", { ascending: f.sort === "oldest" })
      .order("id", { ascending: f.sort === "oldest" })
      .range((f.page - 1) * 5, f.page * 5 - 1)
    if (result.error) throw new Error()
    const pending = result.data.filter((c) => c.status !== "validated").map((c) => c.id)
    const reviews = pending.length
      ? await auth.client
          .from("partial_reviews")
          .select("consultation_id,content")
          .in("consultation_id", pending)
          .eq("doctor_id", auth.doctorId)
          .gt("expires_at", new Date().toISOString())
      : { data: [], error: null }
    if (reviews.error) throw new Error()
    const byId = new Map(reviews.data?.map((r) => [r.consultation_id, r.content]))
    return privateJson({
      patientId: id,
      total: result.count,
      page: f.page,
      rows: result.data.map((c) => historyCard(c as HistoryRow, byId.get(c.id))),
    })
  } catch {
    return privateJson({ error: "No se pudo cargar el historial" }, 500)
  }
}
