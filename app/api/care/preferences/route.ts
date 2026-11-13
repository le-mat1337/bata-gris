import { z } from "zod"
import { createClient } from "@/lib/supabase/server"
import { CareError, careFailure, privateJson } from "@/lib/care/server"
import { careParse } from "@/lib/care/summary-server"
import { careVariantSchema } from "@/lib/care/assistance"
// ADR-042: se elige la variante regional (vos/tú); la RPC calcula el idioma efectivo (en-US con la interfaz en inglés).
export async function PUT(request: Request) {
  try {
    const client = await createClient(), { data: { user } } = await client.auth.getUser()
    if (!user) throw new CareError(401, "careAssist.errors.signIn")
    const { locale } = await careParse(request, z.object({ locale: careVariantSchema }).strict())
    const { data, error } = await client.rpc("care_assist_preference", { p_locale: locale })
    if (error || !data) throw new CareError(503, "careAssist.errors.preferenceSave")
    return privateJson(data)
  } catch (e) { return careFailure(e) }
}
