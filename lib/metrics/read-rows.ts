import "server-only"
import type { createClient } from "@/lib/supabase/server"
/** Agregación en servidor sin truncar silenciosamente al límite de PostgREST.
 * Solo columnas técnicas indicadas por callers; las filas nunca llegan al navegador.
 */
export async function readMetricRows<T>(
  supabase: Awaited<ReturnType<typeof createClient>>,
  table: "patients" | "consultations",
  columns: string,
  since?: string,
): Promise<T[]> {
  const result: T[] = []
  let cursor: string | undefined
  for (;;) {
    let query = supabase.from(table).select(`id,${columns}`).order("id").limit(500)
    if (cursor) query = query.gt("id", cursor)
    if (since) query = query.gte("created_at", since)
    const { data, error } = await query
    if (error) throw new Error("No se pudieron cargar las métricas")
    const rows = (data ?? []) as unknown as (T & { id: string })[]
    result.push(...rows)
    if (rows.length < 500) return result
    cursor = rows[rows.length - 1].id
  }
}
