import { clinicalRpc, clinicalSession, privateClinical } from "@/lib/clinical/server"
import { apiError } from "@/lib/care/server"
import { commandSchema } from "@/lib/voice/contracts"
type Params = { params: Promise<{ id: string }> }
export async function GET(_request: Request, { params }: Params) { return clinicalRpc("voice_read", (await params).id) }
export async function POST(request: Request, { params }: Params) {
  const parsed = commandSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return apiError(400, "consultations.errors.reviewData")
  return clinicalRpc("voice_command", (await params).id, parsed.data)
}
export async function DELETE(_request: Request, { params }: Params) {
  const { id } = await params, auth = await clinicalSession(id)
  if (auth.response) return auth.response
  const { data, error } = await auth.client.rpc("voice_delete", { p_id: id })
  if (error || !data) return apiError(503, "consultations.errors.deleteFailed")
  return privateClinical(data, data.status)
}
