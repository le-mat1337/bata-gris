import "server-only"
import { z } from "zod"
import { createClient } from "@/lib/supabase/server"
import { CareError, privateJson } from "./server"
import { limitedBody, sameOrigin, uuid } from "./instruction-server"
import { deliveryReceiptSchema } from "./deliveries"
export async function deliveryClient(id: string) {
  uuid(id)
  const client = await createClient()
  const { data: { user }, error } = await client.auth.getUser()
  if (!user) throw new CareError(error && (!error.status || error.status >= 500) ? 503 : 401, "No pudimos comprobar la sesión.")
  return client
}
export async function deliveryBody<T extends z.ZodTypeAny>(request: Request, schema: T): Promise<z.infer<T>> {
  sameOrigin(request)
  const bytes = await limitedBody(request, 16384)
  let input: unknown
  try { input = JSON.parse(bytes.toString("utf8")) } catch { throw new CareError(400, "Revisá la solicitud.") }
  const parsed = schema.safeParse(input)
  if (!parsed.success) throw new CareError(400, "Revisá los campos de la solicitud.")
  return parsed.data
}
export function deliveryResult(data: {status: number; code?: string; pending?: boolean} | null, error: unknown) {
  if (error || !data) throw new CareError(503, "No pudimos comprobar el resultado. Conservá la operación y comprobala antes de repetir.")
  const messages: Record<string,string> = {
    source_changed: "La consulta cambió. Volvé a cargar y revisar la revisión confirmada antes de publicar.",
    already_published: "Esta revisión ya tiene otra selección publicada. Consultala; para cambiarla confirmá una nueva revisión clínica.",
    replacement_changed: "Cambió la entrega anterior. Volvé a revisar qué reemplaza y qué conserva esta publicación.",
    no_destination: "Sin círculo habilitado. Administración debe habilitar al menos un acceso de paciente o cuidador a esta ficha.",
    source_invalidated: "La fuente fue retirada o reemplazada. Actualizá las entregas antes de incorporar.",
    operation_conflict: "La operación corresponde a otro pedido. Comprobá el resultado guardado.",
    version_conflict: "Otra persona guardó cambios. Actualizá y revisá antes de continuar.",
  }
  if (data.status !== 200) return privateJson({ code: data.code, error: data.status === 404 ? "Acceso no disponible" : messages[data.code || ""] || "Revisá la selección." },data.status)
  return privateJson(data.pending ? {status:200,pending:true} : deliveryReceiptSchema.parse(data))
}
