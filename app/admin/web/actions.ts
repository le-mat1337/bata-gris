"use server"

import { revalidatePath } from "next/cache"
import { requireAdmin } from "@/lib/admin/auth"
import { createClient } from "@/lib/supabase/server"

/** Fase B (ADR-036): marca una consulta de la landing como vista; deja de listarse en Administración · Web. */
export async function marcarVista(id: string): Promise<{ ok: boolean }> {
  await requireAdmin()
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { ok: false }
  const { data, error } = await (await createClient()).rpc("web_consulta_vista", { p_id: id })
  const ok = !error && (data as { status?: number } | null)?.status === 200
  if (ok) revalidatePath("/admin/web")
  return { ok }
}
