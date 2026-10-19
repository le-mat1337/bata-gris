import { careFailure, CareError } from "@/lib/care/server"
import { wellbeingClient, privateJson } from "@/lib/care/wellbeing-server"
import { limitedBody, sameOrigin } from "@/lib/care/instruction-server"
import { personalProfileCommandSchema, personalProfileReadSchema } from "@/lib/care/quick-items"

// Perfil personal de la cuenta (privado, como el espacio de CU-09).
function result(data: { status: number; code?: string } | null, error: unknown) {
  if (error || !data) throw new CareError(503, "No pudimos comprobar el resultado. Reintentá.")
  if (data.status === 409) throw new CareError(409, "Tu perfil cambió en otra sesión. Volvé a abrirlo antes de guardar.")
  if (data.status !== 200) throw new CareError(data.status === 404 ? 404 : 400, data.status === 404 ? "Acceso no disponible" : "Revisá los datos.")
  return data
}
export async function GET() {
  try {
    const client = await wellbeingClient()
    const { data, error } = await client.rpc("care_personal_profile_read")
    return privateJson(personalProfileReadSchema.parse(result(data, error)))
  } catch (e) {
    return careFailure(e)
  }
}
export async function PUT(request: Request) {
  try {
    sameOrigin(request)
    let raw: unknown
    try {
      raw = JSON.parse((await limitedBody(request, 40000)).toString("utf8"))
    } catch (e) {
      if (e instanceof CareError) throw e
      throw new CareError(400, "Revisá los datos.")
    }
    const parsed = personalProfileCommandSchema.safeParse(raw)
    if (!parsed.success) throw new CareError(400, "Revisá los datos.")
    const client = await wellbeingClient()
    const { data, error } = await client.rpc("care_personal_profile_write", { p_expected: parsed.data.expectedVersion, p_data: parsed.data.data })
    return privateJson(result(data, error))
  } catch (e) {
    return careFailure(e)
  }
}
