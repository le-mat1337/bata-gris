import "server-only"
import { z } from "zod"
import type { SupabaseClient } from "@supabase/supabase-js"
import { createClient } from "@/lib/supabase/server"
import { CareError, privateJson } from "./server"
import { careRequestOriginAllowed } from "./request-origin"
import { commandProblem, instructionCommandSchema } from "./instructions"

export const CARE_FILE_BUCKET = "care-instruction-files"
export const uuid = (value: string) => {
  if (!z.string().uuid().safeParse(value).success) throw new CareError(404, "Acceso no disponible")
  return value
}
export async function instructionClient(circle: string) {
  uuid(circle)
  const client = await createClient()
  const {
    data: { user },
    error,
  } = await client.auth.getUser()
  if (!user)
    throw new CareError(
      error && (!error.status || error.status >= 500) ? 503 : 401,
      "No pudimos comprobar la sesión.",
    )
  const { data, error: accessError } = await client.rpc("care_circle_read", {
    p_circle: circle,
  })
  if (accessError) throw new CareError(503, "No pudimos comprobar el acceso. Reintentá.")
  if (!data) throw new CareError(404, "Acceso no disponible")
  return client
}
export async function limitedBody(request: Request, max: number) {
  if (Number(request.headers.get("content-length")) > max)
    throw new CareError(413, "La carga es demasiado grande.")
  const reader = request.body?.getReader()
  if (!reader) throw new CareError(400, "Revisá la carga.")
  const chunks: Uint8Array[] = []
  let length = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      length += value.length
      if (length > max) {
        await reader.cancel()
        throw new CareError(413, "La carga es demasiado grande.")
      }
      chunks.push(value)
    }
    return Buffer.concat(chunks)
  } finally {
    reader.releaseLock()
  }
}
export function sameOrigin(request: Request) {
  if (!careRequestOriginAllowed(request.url, request.headers))
    throw new CareError(400, "Solicitud no disponible.")
}
export async function parseInstructionCommand(request: Request) {
  sameOrigin(request)
  const bytes = await limitedBody(request, 65536)
  let input: unknown
  try {
    input = JSON.parse(bytes.toString("utf8"))
  } catch {
    throw new CareError(400, "Revisá la carga.")
  }
  const parsed = instructionCommandSchema.safeParse(input)
  if (!parsed.success) throw new CareError(400, "Revisá los campos de la carga.")
  const problem = commandProblem(parsed.data)
  if (problem) throw new CareError(400, problem)
  return parsed.data
}
const messages: Record<string, string> = {
  protected_source: "El texto profesional está protegido. Podés agregar una nota familiar separada.",
  source_invalidated: "La fuente fue retirada o reemplazada. Revisá la nueva entrega antes de organizar. Esto no indica suspender el tratamiento.",
  conditional_source: "Las pautas de alarma requieren una organización condicional. El seguimiento admite puntual o condicional, sin reservar un turno.",
  version_conflict: "Otra persona guardó cambios. Compará las versiones antes de continuar.",
  operation_conflict: "Esta operación ya se usó para otra carga.",
  archived: "El registro fue archivado. Podés consultar su historia.",
  state_conflict: "El estado cambió. Volvé a consultar el registro.",
  attachment_unavailable: "No pudimos confirmar el respaldo. Volvé a subirlo antes de guardar.",
  attachment_expired: "Venció la carga del respaldo. Volvé a seleccionarlo.",
  attachment_limit: "Hay demasiados respaldos pendientes. Reintentá más tarde.",
}
export function instructionResult(data: { status: number; code?: string } | null, error: unknown) {
  if (error || !data)
    throw new CareError(
      503,
      "No pudimos comprobar el resultado. Comprobá antes de volver a guardar.",
    )
  if (data.status !== 200)
    return privateJson(
      {
        code: data.code,
        error:
          messages[data.code ?? ""] ??
          (data.status === 404 ? "Acceso no disponible" : "Revisá la carga."),
      },
      data.status,
    )
  return privateJson(data)
}
export async function cleanupAttachments(client: SupabaseClient, circle: string) {
  // No privileged worker. Expiry denies access immediately; physical deletion retries on next visit.
  try {
    const { data, error } = await client.rpc("care_attachment_cleanup", {
      p_circle: circle,
    })
    if (error || !Array.isArray(data)) return
    for (const item of data) {
      const removed = await client.storage.from(CARE_FILE_BUCKET).remove([item.path])
      if (!removed.error)
        await client.rpc("care_attachment_cleanup", {
          p_circle: circle,
          p_cleaned: item.id,
        })
    }
  } catch {
    /* Pending objects stay private and retryable. No file names or content in logs. */
  }
}
