import "server-only"
import { createHash, randomUUID } from "node:crypto"
import { createAdminClient } from "@/lib/supabase/admin"
import { CareError, privateJson } from "./server"
import { instructionClient, limitedBody, sameOrigin, uuid } from "./instruction-server"
import { resultadoParaGuardar, assistRequestSchema, assistResultSchema, type AssistResult } from "./assistance"
import { AssistProcessingError, normalizedImage, processAssistance, validateDictation } from "./assistance-processor"

export function assistanceConfiguration() {
  const simulation = process.env.CARE_ASSIST_TEST_MODE === "1" && process.env.NEXT_PUBLIC_SUPABASE_URL === "http://127.0.0.1:55321"
  return {
    enabled: process.env.CARE_ASSIST_ENABLED === "1" && Boolean(process.env.CARE_OPENAI_API_KEY) && Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),
    simulation,
  }
}
export function assistanceReply(data: { status: number; code?: string } | null, error: unknown) {
  if (error || !data) throw new CareError(503, "No pudimos comprobar el resultado de la asistencia.")
  if (data.status === 200) return privateJson(data)
  const messages: Record<string,string> = {
    operation_conflict: "Este pedido ya se usó con otros datos. No se volvió a procesar.",
    busy: "Hay un pedido de asistencia en curso. Esperá a que termine.",
    limit: "Se alcanzó el límite de asistencia. Podés continuar manualmente.",
    assist_expired: "La asistencia venció o se descartó. Volvé a revisar una nueva carga; no se guardó.",
    assist_context: "La asistencia pertenece a otro formulario. No se aplicó.",
    version_conflict: "Otra persona guardó cambios. Compará la versión guardada y volvé a revisar.",
  }
  return privateJson({ code: data.code, error: data.status === 404 ? "Acceso no disponible" : messages[data.code || ""] || "Revisá los datos de la asistencia." }, data.status)
}
export async function runAssistance(request: Request, circle: string) {
  sameOrigin(request)
  const client = await instructionClient(circle)
  if (!assistanceConfiguration().enabled) throw new CareError(503, "La asistencia no está configurada. Podés completar la carga manual.")
  const body = await limitedBody(request, 4 * 1024 * 1024)
  let raw: unknown, bytes: Uint8Array | null = null, mime = ""
  try {
    if (request.headers.get("content-type")?.startsWith("multipart/form-data")) {
      const form = await new Request("http://local.invalid", { method: "POST", headers: { "Content-Type": request.headers.get("content-type")! }, body: new Uint8Array(body) }).formData()
      if ([...form.keys()].some(k => !["request", "file"].includes(k)) || form.getAll("request").length !== 1 || form.getAll("file").length !== 1) throw Error()
      raw = JSON.parse(String(form.get("request")))
      const file = form.get("file")
      if (!(file instanceof File)) throw Error()
      bytes = new Uint8Array(await file.arrayBuffer()); mime = file.type
    } else raw = JSON.parse(body.toString("utf8"))
  } catch { throw new CareError(400, "Revisá el archivo y los datos del pedido.") }
  const parsed = assistRequestSchema.safeParse(raw)
  if (!parsed.success) throw new CareError(400, "Revisá el pedido de asistencia.")
  const input = parsed.data
  if ((input.kind === "structure") === Boolean(bytes) || (input.kind !== "structure" && input.text !== null) || (input.kind !== "structure" && input.parentId !== null))
    throw new CareError(400, "Revisá la entrada de asistencia.")
  // C3 (ADR-039): la foto es solo de indicaciones; estructurar acepta además gastos y turnos dictados.
  if ((input.kind === "image" && input.context.form !== "instruction") || (input.kind === "structure" && !["instruction", "expense", "appointment"].includes(input.context.form)))
    throw new CareError(400, "Esta extracción no está disponible para este formulario.")
  try {
    if (input.kind === "image") await normalizedImage(bytes!, mime)
    if (input.kind === "transcribe") {
      if (mime !== "audio/wav") throw new AssistProcessingError("invalid_file")
      validateDictation(bytes!)
    }
  } catch (e) {
    throw new CareError(415, e instanceof AssistProcessingError && e.code === "silence" ? "No detectamos audio suficiente. Volvé a dictar; no se envió a transcribir." : "Usá JPEG/PNG hasta 3 MB y 24 megapíxeles, o un dictado WAV de hasta 60 segundos. El archivo no es válido.")
  }
  let parent: AssistResult | null = null
  if (input.parentId) {
    const result = await client.rpc("care_assist_read", { p_circle: circle, p_id: input.parentId })
    if (result.error || result.data?.state !== "ready") throw new CareError(409, "La transcripción ya no está disponible.")
    parent = assistResultSchema.parse(result.data.result)
    if (parent.context.draftId !== input.context.draftId || parent.context.form !== input.context.form || parent.channel !== "voice") throw new CareError(409, "La transcripción pertenece a otro formulario.")
  }
  const { data: { user } } = await client.auth.getUser()
  if (!user) throw new CareError(401, "Volvé a ingresar.")
  const hash = createHash("sha256").update(JSON.stringify(input)).update(mime).update(bytes || "").digest("hex"), lease = randomUUID()
  // The only privileged calls here are narrow reserve/finish RPCs; never table reads.
  const processor = createAdminClient()
  const reservation = await processor.rpc("care_assist_begin", { p_actor: user.id, p_circle: circle, p_request: input, p_hash: hash, p_lease: lease })
  if (reservation.error || reservation.data?.status !== 200) return assistanceReply(reservation.data, reservation.error)
  if (reservation.data.execute) {
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 45000)
    const abort = () => controller.abort()
    request.signal.addEventListener("abort", abort, { once: true })
    try {
      if (request.signal.aborted) controller.abort()
      // Session/membership rechecked immediately before provider dispatch.
      const access = await client.rpc("care_circle_read", { p_circle: circle })
      if (access.error || !access.data || controller.signal.aborted) throw Error()
      const result = await processAssistance(input, bytes, mime, process.env.CARE_OPENAI_API_KEY!, controller.signal, parent)
      const completed = await processor.rpc("care_assist_complete", { p_id: input.operationId, p_lease: lease, p_result: resultadoParaGuardar(result) })
      if (completed.error || !completed.data) throw Error()
    } catch {
      await processor.rpc("care_assist_complete", { p_id: input.operationId, p_lease: lease, p_result: null })
    } finally {
      clearTimeout(timer); request.signal.removeEventListener("abort", abort)
      bytes = null
    }
  }
  const result = await client.rpc("care_assist_read", { p_circle: circle, p_id: uuid(input.operationId) })
  return assistanceReply(result.data, result.error)
}
