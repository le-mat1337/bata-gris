import { NextRequest } from "next/server"
import { clinicalSession, clinicalRpc, privateClinical } from "@/lib/clinical/server"
import { contextRequestSchema, contextSnapshotSchema } from "@/lib/clinical/contracts"
import { buildContextPrompt } from "@/lib/prompts/clinical-analysis.v3"
type Params = { params: Promise<{ id: string }> }
export async function GET(req: NextRequest, { params }: Params) {
  const { id } = await params,
    auth = await clinicalSession(id)
  if (auth.response) return auth.response
  const page = Number(req.nextUrl.searchParams.get("page") ?? 0)
  if (!Number.isInteger(page) || page < 0) return privateClinical({ error: "Página inválida" }, 400)
  const { data, error } = await auth.client.rpc("clinical_history", { p_id: id, p_page: page })
  if (error) return privateClinical({ error: "No se pudo cargar el contexto" }, 503)
  const snapshot = contextSnapshotSchema.safeParse(data?.context)
  return privateClinical(
    { ...data, ...(snapshot.success ? { preview: buildContextPrompt(snapshot.data) } : {}) },
    data?.status ?? 503,
  )
}
export async function POST(req: NextRequest, { params }: Params) {
  const parsed = contextRequestSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return privateClinical({ error: "Solicitud inválida" }, 400)
  return clinicalRpc("clinical_context_save", (await params).id, parsed.data)
}
