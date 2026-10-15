import { z } from "zod"
import { createClient } from "@/lib/supabase/server"
import { CareError, careFailure, privateJson } from "@/lib/care/server"
import { careParse } from "@/lib/care/summary-server"
import { careLocaleSchema } from "@/lib/care/assistance"
export async function PUT(request: Request) {
  try {
    const client = await createClient(), { data: { user } } = await client.auth.getUser()
    if (!user) throw new CareError(401, "Volvé a ingresar.")
    const { locale } = await careParse(request, z.object({ locale: careLocaleSchema }).strict())
    const { data, error } = await client.rpc("care_assist_preference", { p_locale: locale })
    if (error || !data) throw new CareError(503, "No pudimos guardar la preferencia.")
    return privateJson(data)
  } catch (e) { return careFailure(e) }
}
