import "server-only"
import { z } from "zod"
import { limitedBody, sameOrigin } from "./instruction-server"
import { CareError, privateJson } from "./server"
import { summaryRecordSchema } from "./summaries"
import { summaryText } from "./summary-presentation"
import { careSummaryPdf } from "@/lib/reports/care-summary-pdf"
export async function careParse<T>(request: Request, schema: z.ZodType<T>) {
  sameOrigin(request)
  let input: unknown
  try {
    input = JSON.parse((await limitedBody(request, 65536)).toString("utf8"))
  } catch (e) {
    if (e instanceof CareError) throw e
    throw new CareError(400, "Revisá la carga.")
  }
  const parsed = schema.safeParse(input)
  if (!parsed.success)
    throw new CareError(400, "Revisá los campos de la carga.")
  return parsed.data
}
export function summaryResult(
  data: { status: number; code?: string } | null,
  error: unknown,
) {
  if (error || !data)
    throw new CareError(
      503,
      "No pudimos comprobar el resultado. Comprobá el mismo pedido antes de continuar.",
    )
  const messages: Record<string, string> = {
    version_conflict:
      "Otra persona guardó cambios. Consultá la versión guardada y revisá tu borrador.",
    operation_conflict: "El pedido ya fue utilizado con otros datos.",
    preview_expired: "La vista previa venció. Generá y revisá otra.",
    period_invalid:
      "Elegí fechas válidas, inclusivas y no futuras: hasta 93 días.",
    volume_limit:
      "El alcance supera los límites de volumen. Probá un período menor. No se generó un resumen parcial.",
    previous_period:
      "La versión anterior debe pertenecer al mismo paciente y período.",
    already_published:
      "Esta versión ya fue publicada para esa autorización. Consultá sus publicaciones.",
    already_authorized: "Ese médico ya tiene una autorización vigente.",
    withdrawn: "La novedad fue retirada. Podés consultar su historia.",
  }
  return privateJson(
    data.status === 200
      ? data
      : {
          code: data.code,
          error:
            data.status === 404
              ? "Acceso no disponible"
              : (messages[data.code ?? ""] ?? "Revisá los datos."),
        },
    data.status,
  )
}
export function queryKeys(q: URLSearchParams, allowed: string[]) {
  if (
    [...q.keys()].some((k) => !allowed.includes(k) || q.getAll(k).length !== 1)
  )
    throw new CareError(400, "Revisá la consulta.")
}
export async function summaryExport(
  format: string,
  read: () => Promise<unknown>,
) {
  const record = summaryRecordSchema.parse(await read())
  if (record.version < 1)
    throw new CareError(409, "Guardá la versión revisada antes de exportar.")
  if (format !== "pdf" && format !== "text")
    throw new CareError(400, "Formato no disponible.")
  const body =
    format === "text"
      ? summaryText(record)
      : new Uint8Array(await careSummaryPdf(record))
  // PDF rendering can take time: deny delivery if revocation committed meanwhile.
  await read()
  return new Response(body, {
    headers: {
      "Cache-Control": "private, no-store",
      "Content-Type":
        format === "pdf" ? "application/pdf" : "text/plain; charset=utf-8",
      "Content-Disposition": `attachment; filename="resumen-cuidado-v${record.version}.${format === "pdf" ? "pdf" : "txt"}"`,
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    },
  })
}
