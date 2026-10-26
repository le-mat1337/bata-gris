import { careFailure, CareError } from "@/lib/care/server"
import { wellbeingClient, privateJson } from "@/lib/care/wellbeing-server"
import { limitedBody, sameOrigin } from "@/lib/care/instruction-server"
import { profileNameSchema } from "@/lib/care/quick-items"

// CU-10: la cuenta corrige su nombre visible en el cuidado. Solo su propia fila de care_profiles.
export async function PUT(request: Request) {
  try {
    sameOrigin(request)
    let raw: unknown
    try {
      raw = JSON.parse((await limitedBody(request, 1024)).toString("utf8"))
    } catch (e) {
      if (e instanceof CareError) throw e
      throw new CareError(400, "Revisá el nombre.")
    }
    const parsed = profileNameSchema.safeParse(raw)
    if (!parsed.success) throw new CareError(400, "Escribí tu nombre (de 2 a 120 letras).")
    const client = await wellbeingClient()
    const { data, error } = await client.rpc("care_profile_update", { p_name: parsed.data.name })
    if (error || !data) throw new CareError(503, "No pudimos comprobar el resultado. Reintentá.")
    if (data.status !== 200) throw new CareError(data.status === 404 ? 404 : 400, data.status === 404 ? "Acceso no disponible" : "Escribí tu nombre (de 2 a 120 letras).")
    return privateJson({ status: 200, name: data.name })
  } catch (e) {
    return careFailure(e)
  }
}
