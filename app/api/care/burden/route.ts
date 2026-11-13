import { careFailure, CareError } from "@/lib/care/server"
import { wellbeingClient, privateJson } from "@/lib/care/wellbeing-server"
import { limitedBody, sameOrigin } from "@/lib/care/instruction-server"
import { burdenListSchema, burdenMessages, burdenWriteSchema } from "@/lib/care/zarit"

// CU-10: escala de sobrecarga del cuidador, privada por cuenta (como el bienestar de CU-09). Sesión
// ordinaria y RPC con guarda propia; el servidor calcula total y nivel. Nada de esto va a registros.
function result(data: { status: number; code?: string } | null, error: unknown) {
  if (error || !data) throw new CareError(503, "careWellbeing.errors.resultRetry")
  if (data.status !== 200) throw new CareError(data.status, burdenMessages[data.code ?? ""] ?? "careWellbeing.errors.checkData")
  return data
}
export async function GET(request: Request) {
  try {
    if ([...new URL(request.url).searchParams.keys()].length) throw new CareError(400, "careWellbeing.errors.checkQuery")
    const client = await wellbeingClient()
    const { data, error } = await client.rpc("care_burden_list")
    return privateJson(burdenListSchema.parse(result(data, error)))
  } catch (e) {
    return careFailure(e)
  }
}
export async function POST(request: Request) {
  try {
    sameOrigin(request)
    let raw: unknown
    try {
      raw = JSON.parse((await limitedBody(request, 4096)).toString("utf8"))
    } catch (e) {
      if (e instanceof CareError) throw e
      throw new CareError(400, burdenMessages.invalid)
    }
    const parsed = burdenWriteSchema.safeParse(raw)
    if (!parsed.success) throw new CareError(400, parsed.error.issues.some((i) => i.path[0] === "consentimiento") ? burdenMessages.consent_required : burdenMessages.invalid)
    const client = await wellbeingClient()
    const c = parsed.data
    const { data, error } = await client.rpc("care_burden_write", { p_id: c.id, p_answers: c.respuestas, p_profile: c.perfil, p_consent: c.consentimiento })
    return privateJson(result(data, error))
  } catch (e) {
    return careFailure(e)
  }
}
export async function DELETE(request: Request) {
  try {
    sameOrigin(request)
    const client = await wellbeingClient()
    const { data, error } = await client.rpc("care_burden_delete_all")
    return privateJson(result(data, error))
  } catch (e) {
    return careFailure(e)
  }
}
