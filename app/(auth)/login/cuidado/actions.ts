"use server"
import { createClient } from "@/lib/supabase/server"

// «Solicitar demo»: guarda solo el mail para que administración decida si invita.
export async function requestCareAccess(mail: string): Promise<{ ok: boolean; message: string }> {
  const value = String(mail ?? "").trim().toLowerCase()
  if (!value || value.length > 320 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value)) return { ok: false, message: "Poné un mail válido." }
  try {
    const client = await createClient()
    const { data, error } = await client.rpc("care_request_access", { p_mail: value })
    if (error || !data || (data as { status: number }).status !== 200) return { ok: false, message: "No se pudo enviar. Probá de nuevo en un ratito." }
    return { ok: true, message: "" }
  } catch {
    return { ok: false, message: "No se pudo enviar. Probá de nuevo en un ratito." }
  }
}
