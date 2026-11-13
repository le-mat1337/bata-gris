import "server-only"
import { z } from "zod"
import type { SupabaseClient } from "@supabase/supabase-js"
import { createClient } from "@/lib/supabase/server"
import { CareError, privateJson } from "./server"
import { translateMessage } from "@/lib/i18n/server"
import { careRequestOriginAllowed } from "./request-origin"
import { commandProblem, instructionCommandSchema } from "./instructions"

export const CARE_FILE_BUCKET = "care-instruction-files"
export const uuid = (value: string) => {
  if (!z.string().uuid().safeParse(value).success) throw new CareError(404, "common.errors.accessUnavailable")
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
      "careInstructions.errors.sessionUnverified",
    )
  const { data, error: accessError } = await client.rpc("care_circle_read", {
    p_circle: circle,
  })
  if (accessError) throw new CareError(503, "common.errors.accessUnverified")
  if (!data) throw new CareError(404, "common.errors.accessUnavailable")
  return client
}
export async function limitedBody(request: Request, max: number) {
  if (Number(request.headers.get("content-length")) > max)
    throw new CareError(413, "careInstructions.errors.payloadTooLarge")
  const reader = request.body?.getReader()
  if (!reader) throw new CareError(400, "careInstructions.errors.reviewPayload")
  const chunks: Uint8Array[] = []
  let length = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      length += value.length
      if (length > max) {
        await reader.cancel()
        throw new CareError(413, "careInstructions.errors.payloadTooLarge")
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
    throw new CareError(400, "careInstructions.errors.requestUnavailable")
}
export async function parseInstructionCommand(request: Request) {
  sameOrigin(request)
  const bytes = await limitedBody(request, 65536)
  let input: unknown
  try {
    input = JSON.parse(bytes.toString("utf8"))
  } catch {
    throw new CareError(400, "careInstructions.errors.reviewPayload")
  }
  const parsed = instructionCommandSchema.safeParse(input)
  if (!parsed.success) throw new CareError(400, "careInstructions.errors.reviewFields")
  const problem = commandProblem(parsed.data)
  if (problem) throw new CareError(400, `careInstructions.problems.${problem}`)
  return parsed.data
}
// Códigos de las RPC de indicaciones y seguimiento → clave del mensaje (se traduce con el idioma del pedido).
const messages = {
  protected_source: "careInstructions.errors.protectedSource",
  source_invalidated: "careInstructions.errors.sourceInvalidated",
  conditional_source: "careInstructions.errors.conditionalSource",
  version_conflict: "careInstructions.errors.versionConflict",
  operation_conflict: "careInstructions.errors.operationConflict",
  archived: "careInstructions.errors.archived",
  state_conflict: "careInstructions.errors.stateConflict",
  attachment_unavailable: "careInstructions.errors.attachmentUnavailable",
  attachment_expired: "careInstructions.errors.attachmentExpired",
  attachment_limit: "careInstructions.errors.attachmentLimit",
} as const
export async function instructionResult(data: { status: number; code?: string } | null, error: unknown) {
  if (error || !data) throw new CareError(503, "careInstructions.errors.resultUnverified")
  if (data.status !== 200)
    return privateJson(
      {
        code: data.code,
        error: await translateMessage(
          Object.hasOwn(messages, data.code ?? "")
            ? messages[data.code as keyof typeof messages]
            : data.status === 404
              ? "common.errors.accessUnavailable"
              : "careInstructions.errors.reviewPayload",
        ),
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
