import { NextRequest } from "next/server"
import { clinicalCommandSchema } from "@/lib/clinical/contracts"
import { clinicalRpc, privateClinical } from "@/lib/clinical/server"
type Params = { params: Promise<{ id: string }> }
export async function GET(_: NextRequest, { params }: Params) {
  return clinicalRpc("clinical_operational_read", (await params).id)
}
export async function POST(req: NextRequest, { params }: Params) {
  const parsed = clinicalCommandSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return privateClinical({ error: "Solicitud inválida" }, 400)
  if (["message", "delivery"].includes(parsed.data.kind)) {
    const url = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "https://unconfigured.invalid")
    if (process.env.CLINICAL_MAIL_MODE !== "simulated" || !["localhost", "127.0.0.1"].includes(url.hostname))
      return privateClinical({ error: "Correo no configurado" }, 503)
  }
  return clinicalRpc("clinical_command", (await params).id, parsed.data)
}
