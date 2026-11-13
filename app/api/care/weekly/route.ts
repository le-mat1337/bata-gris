import { careFailure, CareError } from "@/lib/care/server"
import { wellbeingClient, privateJson } from "@/lib/care/wellbeing-server"
import { limitedBody, sameOrigin } from "@/lib/care/instruction-server"
import { weeklyListSchema, weeklyMessages, weeklyWriteSchema } from "@/lib/care/semana"

// C2 (ADR-038): check-in semanal de la cuidadora, privado por cuenta (como la escala de sobrecarga y el bienestar de
// CU-09). Sesión ordinaria y RPC con guarda propia; el servidor calcula el puntaje y la semana. Nada de esto va a
// registros. `zona` es la del dispositivo: solo se usa si la cuenta no confirmó una en Bienestar.
function result(data: { status: number; code?: string } | null, error: unknown) {
  if (error || !data) throw new CareError(503, "careWellbeing.errors.resultRetry")
  if (data.status !== 200) throw new CareError(data.status, weeklyMessages[data.code ?? ""] ?? "careWellbeing.errors.checkData")
  return data
}
export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams
    const zona = params.get("zona") ?? ""
    if ([...params.keys()].some((k) => k !== "zona") || zona.length > 64) throw new CareError(400, "careWellbeing.errors.checkQuery")
    const client = await wellbeingClient()
    const { data, error } = await client.rpc("care_weekly_list", { p_zone: zona })
    return privateJson(weeklyListSchema.parse(result(data, error)))
  } catch (e) {
    return careFailure(e)
  }
}
export async function POST(request: Request) {
  try {
    sameOrigin(request)
    let raw: unknown
    try {
      raw = JSON.parse((await limitedBody(request, 2048)).toString("utf8"))
    } catch (e) {
      if (e instanceof CareError) throw e
      throw new CareError(400, weeklyMessages.invalid)
    }
    const parsed = weeklyWriteSchema.safeParse(raw)
    if (!parsed.success) throw new CareError(400, parsed.error.issues.some((i) => i.path[0] === "consentimiento") ? weeklyMessages.consent_required : weeklyMessages.invalid)
    const c = parsed.data
    const client = await wellbeingClient()
    const { data, error } = await client.rpc("care_weekly_write", { p_id: c.id, p_zone: c.zona, p_sueno: c.sueno, p_cansancio: c.cansancio, p_animo: c.animo, p_tiempo: c.tiempo, p_ayuda: c.ayuda, p_consent: c.consentimiento })
    return privateJson(result(data, error))
  } catch (e) {
    return careFailure(e)
  }
}
export async function DELETE(request: Request) {
  try {
    sameOrigin(request)
    const client = await wellbeingClient()
    const { data, error } = await client.rpc("care_weekly_delete_all")
    return privateJson(result(data, error))
  } catch (e) {
    return careFailure(e)
  }
}
