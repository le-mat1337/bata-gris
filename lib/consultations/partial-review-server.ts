import "server-only"
import { createClient } from "@/lib/supabase/server"

// Migración ausente equivale a capacidad no instalada; otros fallos no son vacío.
export async function partialReviewAvailable(client: Awaited<ReturnType<typeof createClient>>) {
  const { data, error } = await client.rpc("ux04b_available")
  if (error?.code === "PGRST202") return false
  if (error || typeof data !== "boolean") throw new Error("Servicio no disponible")
  return data
}
