import "server-only"
import { createClient } from "@/lib/supabase/server"
import type { MessageKey } from "@/lib/i18n/server"
import { CareError, privateJson } from "./server"
import { limitedBody, sameOrigin } from "./instruction-server"
import { wellbeingCommandSchema, wellbeingProblem } from "./wellbeing"
export async function wellbeingClient() {
  const client = await createClient()
  const { data: { user }, error } = await client.auth.getUser()
  if (!user) throw new CareError(error && (!error.status || error.status >= 500) ? 503 : 401, "common.errors.sessionUnverifiedSignIn")
  return client
}
// Código de la RPC → clave del mensaje (se traduce en careFailure con el idioma del pedido, ADR-042).
const messages: Record<string, MessageKey> = {
  version_conflict: "careWellbeing.errors.versionConflict",
  day_exists: "careWellbeing.errors.dayExists",
  identity_used: "careWellbeing.errors.identityUsed",
  operation_conflict: "careWellbeing.errors.operationConflict",
  calendar_changed: "careWellbeing.errors.calendarChanged",
  zone_required: "careWellbeing.errors.zoneRequired",
  zone_invalid: "careWellbeing.errors.zoneInvalid",
  date_invalid: "careWellbeing.errors.dateInvalid",
  volume_limit: "careWellbeing.errors.volumeLimit",
}
export function wellbeingResult(data: { status: number; code?: string } | null, error: unknown) {
  if (error || !data) throw new CareError(503, "careWellbeing.errors.resultUnverified")
  if (data.status !== 200)
    throw new CareError(data.status, data.status === 404 ? "careWellbeing.errors.recordUnavailable" : (Object.hasOwn(messages, data.code ?? "") ? messages[data.code!] : "careWellbeing.errors.checkRequest"))
  return data
}
export async function parseWellbeingCommand(request: Request) {
  sameOrigin(request)
  let raw: unknown
  try { raw = JSON.parse((await limitedBody(request, 24576)).toString("utf8")) }
  catch (e) { if (e instanceof CareError) throw e; throw new CareError(400, "careWellbeing.errors.checkPayload") }
  const parsed = wellbeingCommandSchema.safeParse(raw)
  if (!parsed.success) throw new CareError(400, "careWellbeing.errors.checkPayloadFields")
  const problem = wellbeingProblem(parsed.data)
  if (problem) throw new CareError(400, `careWellbeing.${problem}`)
  return parsed.data
}
export { privateJson }
