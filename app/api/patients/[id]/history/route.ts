import { z } from "zod"
import { clinicalSession } from "@/lib/clinical/server"
import { privateJson } from "@/lib/patients/server"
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
    const f = parsed.data
    const { data, error } = await auth.client.rpc("hospital_history", { p_patient: id, p_page: f.page, p_status: f.status, p_oldest: f.sort === "oldest", p_from: f.from ?? null, p_until: f.until ?? null })
    if (error || !data) throw new Error()
    if (data.status !== 200) return privateJson({ error: "Paciente no disponible" }, data.status)
    return privateJson({ patientId: id, total: data.total, page: f.page,
      rows: data.rows.map((c: HistoryRow & { draft?: unknown; author: string }) => ({ ...historyCard(c, c.draft), source: `Consulta de ${c.author} · ${c.status === "validated" ? "Versión confirmada" : "Borrador propio"}` })) })

  } catch {
    return privateJson({ error: "No se pudo cargar el historial" }, 500)
  }
}
