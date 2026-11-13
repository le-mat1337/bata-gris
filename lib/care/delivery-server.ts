import "server-only"
import { z } from "zod"
import { createClient } from "@/lib/supabase/server"
import { CareError, privateJson } from "./server"
import { limitedBody, sameOrigin, uuid } from "./instruction-server"
import { deliveryReceiptSchema } from "./deliveries"
import { translateMessage, type MessageKey } from "@/lib/i18n/server"
export async function deliveryClient(id: string) {
  uuid(id)
  const client = await createClient()
  const { data: { user }, error } = await client.auth.getUser()
  if (!user) throw new CareError(error && (!error.status || error.status >= 500) ? 503 : 401, "careDeliveries.errors.session")
  return client
}
export async function deliveryBody<T extends z.ZodTypeAny>(request: Request, schema: T): Promise<z.infer<T>> {
  sameOrigin(request)
  const bytes = await limitedBody(request, 16384)
  let input: unknown
  try { input = JSON.parse(bytes.toString("utf8")) } catch { throw new CareError(400, "careDeliveries.errors.body") }
  const parsed = schema.safeParse(input)
  if (!parsed.success) throw new CareError(400, "careDeliveries.errors.fields")
  return parsed.data
}
// Código de la RPC → clave del mensaje; se traduce con el idioma del pedido (ADR-042).
const RESULT_ERRORS: Record<string, MessageKey> = {
  source_changed: "careDeliveries.errors.result.sourceChanged",
  already_published: "careDeliveries.errors.result.alreadyPublished",
  replacement_changed: "careDeliveries.errors.result.replacementChanged",
  no_destination: "careDeliveries.errors.result.noDestination",
  source_invalidated: "careDeliveries.errors.result.sourceInvalidated",
  operation_conflict: "careDeliveries.errors.result.operationConflict",
  version_conflict: "careDeliveries.errors.result.versionConflict",
}
// Sin async a propósito: la falta de resultado se lanza en el acto, así el try/catch de quien hace
// `return deliveryResult(...)` la recibe; solo el texto del error espera la traducción.
export function deliveryResult(data: {status: number; code?: string; pending?: boolean} | null, error: unknown): Response | Promise<Response> {
  if (error || !data) throw new CareError(503, "careDeliveries.errors.resultUnverified")
  if (data.status !== 200) return rejected(data.status, data.code, data.status === 404 ? "common.errors.accessUnavailable" : RESULT_ERRORS[data.code || ""] || "careDeliveries.errors.checkSelection")
  return privateJson(data.pending ? {status:200,pending:true} : deliveryReceiptSchema.parse(data))
}
async function rejected(status: number, code: string | undefined, key: MessageKey) {
  return privateJson({ code, error: await translateMessage(key) }, status)
}
