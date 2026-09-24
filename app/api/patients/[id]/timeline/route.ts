import { NextRequest } from "next/server"
import { clinicalSession, privateClinical } from "@/lib/clinical/server"
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params,
    auth = await clinicalSession(id)
  if (auth.response) return auth.response
  const page = Number(req.nextUrl.searchParams.get("page") ?? 0)
  if (!Number.isInteger(page) || page < 0) return privateClinical({ error: "Página inválida" }, 400)
  const { data, error } = await auth.client.rpc("clinical_timeline", { p_patient: id, p_page: page })
  return error
    ? privateClinical({ error: "Historial no disponible" }, 503)
    : privateClinical(data, data?.status ?? 503)
}
