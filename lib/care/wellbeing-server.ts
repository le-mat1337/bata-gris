import "server-only"
import { createClient } from "@/lib/supabase/server"
import { CareError, privateJson } from "./server"
import { limitedBody, sameOrigin } from "./instruction-server"
import { wellbeingCommandSchema, wellbeingProblem } from "./wellbeing"
export async function wellbeingClient() {
  const client = await createClient()
  const { data: { user }, error } = await client.auth.getUser()
  if (!user) throw new CareError(error && (!error.status || error.status >= 500) ? 503 : 401, "No pudimos comprobar la sesión. Volvé a ingresar.")
  return client
}
export function wellbeingResult(data: { status: number; code?: string } | null, error: unknown) {
  if (error || !data) throw new CareError(503, "No pudimos comprobar el resultado. Comprobá el mismo pedido antes de continuar.")
  if (data.status !== 200) {
    const messages: Record<string, string> = {
      version_conflict: "El registro cambió en otra sesión. Consultá lo guardado y volvé a revisar tu borrador.",
      day_exists: "Ya hay un check-in para ese día. Consultalo antes de corregirlo.",
      identity_used: "Este registro ya fue utilizado. Consultá lo guardado antes de continuar.",
      operation_conflict: "Este pedido ya fue utilizado con otros datos.",
      calendar_changed: "Cambió el día o tu zona personal. Actualizá la referencia y volvé a revisar.",
      zone_required: "Confirmá primero tu zona horaria personal.",
      zone_invalid: "Elegí una zona horaria válida.",
      date_invalid: "Elegí un día entre hoy y los treinta días anteriores, según tu zona personal.",
      volume_limit: "Se alcanzó el límite de registros u operaciones. No se guardó una carga parcial.",
    }
    throw new CareError(data.status, data.status === 404 ? "Registro o acceso no disponible." : messages[data.code ?? ""] ?? "Revisá los datos del pedido.")
  }
  return data
}
export async function parseWellbeingCommand(request: Request) {
  sameOrigin(request)
  let raw: unknown
  try { raw = JSON.parse((await limitedBody(request, 24576)).toString("utf8")) }
  catch (e) { if (e instanceof CareError) throw e; throw new CareError(400, "Revisá la carga.") }
  const parsed = wellbeingCommandSchema.safeParse(raw)
  if (!parsed.success) throw new CareError(400, "Revisá los campos de la carga.")
  const problem = wellbeingProblem(parsed.data)
  if (problem) throw new CareError(400, problem)
  return parsed.data
}
export { privateJson }
