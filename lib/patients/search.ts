import "server-only"
import { z } from "zod"
import { getAuthenticatedDoctor, getAuthenticatedStaff, privateJson } from "./server"

const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((v) => {
    const d = new Date(v + "T00:00:00Z")
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v
  })
const cursor = z.object({ date: z.string().datetime({ offset: true }), id: z.string().uuid() }).strict()
const patientSearchSchema = z
  .object({
    query: z.string().trim().max(150).default(""),
    cursor: cursor.nullable().optional(),
    before: z.string().datetime({ offset: true }).optional(),
  })
  .strict()
export const searchSchema = z
  .object({
    query: z.string().trim().max(150).default(""),
    cursor: cursor.nullable().optional(),
    before: z.string().datetime({ offset: true }).optional(),
    status: z.enum(["draft", "summarized", "ai_generated", "validated", "transcribed", "pending"]).optional(),
    patientId: z.string().uuid().optional(),
    from: day.optional(),
    to: day.optional(),
  })
  .strict()
  .refine((v) => !v.from || !v.to || v.from <= v.to)

export async function searchPatients(body: unknown) {
  const auth = await getAuthenticatedStaff()
  if (auth.doctorId === null) return auth.response
  const parsed = patientSearchSchema.safeParse(body)
  if (!parsed.success) return privateJson({ error: "Filtros inválidos" }, 400)
  const f = parsed.data
  const before = f.before ?? new Date().toISOString()
  const { data, error } = await auth.supabase.rpc("ux05_search_patients", {
    p_query: f.query,
    p_before: before,
    p_cursor_date: f.cursor?.date ?? null,
    p_cursor_id: f.cursor?.id ?? null,
  })
  if (error) return privateJson({ error: "No se pudieron buscar pacientes" }, 500)
  const rows = (data ?? []).slice(0, 20)
  const last = rows.at(-1)
  return privateJson({
    patients: rows,
    before,
    next: data && data.length > 20 && last ? { date: last.created_at, id: last.id } : null,
  })
}
export async function searchConsultations(body: unknown) {
  const auth = await getAuthenticatedDoctor()
  if (auth.doctorId === null) return auth.response
  const parsed = searchSchema.safeParse(body)
  if (!parsed.success) return privateJson({ error: "Filtros inválidos" }, 400)
  const f = parsed.data
  if (f.patientId) {
    const { data, error } = await auth.supabase
      .from("patients")
      .select("id")
      .eq("id", f.patientId)
      .maybeSingle()
    if (error) return privateJson({ error: "No se pudo cargar el historial" }, 500)
    if (!data) return privateJson({ error: "Paciente no disponible" }, 404)
  }
  const before = f.before ?? new Date().toISOString()
  const { data, error } = await auth.supabase.rpc("ux05_search_consultations", {
    p_query: f.query,
    p_before: before,
    p_cursor_date: f.cursor?.date ?? null,
    p_cursor_id: f.cursor?.id ?? null,
    p_patient_id: f.patientId ?? null,
    p_status: f.status ?? null,
    p_from: f.from ? f.from + "T00:00:00Z" : null,
    p_until: f.to ? new Date(new Date(f.to + "T00:00:00Z").getTime() + 86400000).toISOString() : null,
  })
  if (error) return privateJson({ error: "No se pudieron cargar las consultas" }, 500)
  const rows = (data ?? []).slice(0, 20)
  const last = rows.at(-1)
  return privateJson({
    consultations: rows,
    before,
    next: data && data.length > 20 && last ? { date: last.created_at, id: last.id } : null,
  })
}
