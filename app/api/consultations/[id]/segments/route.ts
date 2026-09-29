import { clinicalSession, privateClinical } from "@/lib/clinical/server"
import { segmentSchema } from "@/lib/voice/contracts"
type Params = { params: Promise<{ id: string }> }
async function segment(request: Request, { params }: Params, commit: boolean) {
  const { id } = await params, auth = await clinicalSession(id)
  if (auth.response) return auth.response
  const parsed = segmentSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return privateClinical({ error: "Fragmento inválido" }, 400)
  const { data, error } = await auth.client.rpc("voice_segment", { p_id: id, p_request: parsed.data, p_commit: commit })
  if (error || !data) return privateClinical({ error: "No se pudo comprobar el audio guardado" }, 503)
  return privateClinical(data, data.status)
}
export async function POST(request: Request, params: Params) { return segment(request, params, false) }
export async function PATCH(request: Request, params: Params) { return segment(request, params, true) }
