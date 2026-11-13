import "server-only"
import { z } from "zod"
import { getLocale } from "next-intl/server"
import { limitedBody, sameOrigin } from "./instruction-server"
import { CareError, privateJson } from "./server"
import { summaryRecordSchema } from "./summaries"
import { summaryText } from "./summary-presentation"
import { careSummaryPdf } from "@/lib/reports/care-summary-pdf"
import { translator } from "@/lib/i18n/translator"
import { translateMessage, type MessageKey } from "@/lib/i18n/server"
export async function careParse<T>(request: Request, schema: z.ZodType<T>) {
  sameOrigin(request)
  let input: unknown
  try {
    input = JSON.parse((await limitedBody(request, 65536)).toString("utf8"))
  } catch (e) {
    if (e instanceof CareError) throw e
    throw new CareError(400, "careSummaries.errors.body")
  }
  const parsed = schema.safeParse(input)
  if (!parsed.success)
    throw new CareError(400, "careSummaries.errors.fields")
  return parsed.data
}
// Código de la RPC → clave del mensaje; se traduce con el idioma del pedido (ADR-042).
const RESULT_ERRORS: Record<string, MessageKey> = {
  version_conflict: "careSummaries.errors.result.versionConflict",
  operation_conflict: "careSummaries.errors.result.operationConflict",
  preview_expired: "careSummaries.errors.result.previewExpired",
  period_invalid: "careSummaries.errors.result.periodInvalid",
  volume_limit: "careSummaries.errors.result.volumeLimit",
  previous_period: "careSummaries.errors.result.previousPeriod",
  already_published: "careSummaries.errors.result.alreadyPublished",
  already_authorized: "careSummaries.errors.result.alreadyAuthorized",
  withdrawn: "careSummaries.errors.result.withdrawn",
}
// Sin async a propósito: la falta de resultado se lanza en el acto, así el try/catch de quien hace
// `return summaryResult(...)` la recibe; solo el texto del error espera la traducción.
export function summaryResult(
  data: { status: number; code?: string } | null,
  error: unknown,
): Response | Promise<Response> {
  if (error || !data)
    throw new CareError(503, "careSummaries.errors.resultUnverified")
  if (data.status === 200) return privateJson(data, data.status)
  return rejected(
    data.status,
    data.code,
    data.status === 404
      ? "common.errors.accessUnavailable"
      : (RESULT_ERRORS[data.code ?? ""] ?? "careSummaries.errors.checkData"),
  )
}
async function rejected(status: number, code: string | undefined, key: MessageKey) {
  return privateJson({ code, error: await translateMessage(key) }, status)
}
export function queryKeys(q: URLSearchParams, allowed: string[]) {
  if (
    [...q.keys()].some((k) => !allowed.includes(k) || q.getAll(k).length !== 1)
  )
    throw new CareError(400, "careSummaries.errors.query")
}
export async function summaryExport(
  format: string,
  read: () => Promise<unknown>,
) {
  const record = summaryRecordSchema.parse(await read())
  if (record.version < 1)
    throw new CareError(409, "careSummaries.errors.saveBeforeExport")
  if (format !== "pdf" && format !== "text")
    throw new CareError(400, "careSummaries.errors.formatUnavailable")
  // Copia y PDF con el idioma del pedido, igual que la pantalla de quien exporta.
  const locale = await getLocale(),
    t = translator(locale, "careSummaries")
  const body =
    format === "text"
      ? summaryText(record, { summaries: t, instructions: translator(locale, "careInstructions") }, locale)
      : new Uint8Array(await careSummaryPdf(record, locale))
  // PDF rendering can take time: deny delivery if revocation committed meanwhile.
  await read()
  return new Response(body, {
    headers: {
      "Cache-Control": "private, no-store",
      "Content-Type":
        format === "pdf" ? "application/pdf" : "text/plain; charset=utf-8",
      "Content-Disposition": `attachment; filename="${t(format === "pdf" ? "files.pdf" : "files.text", { version: record.version })}"`,
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    },
  })
}
