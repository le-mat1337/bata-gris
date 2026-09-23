import { NextRequest } from "next/server"
import { z } from "zod"
import { clinicalSession, privateClinical } from "@/lib/clinical/server"
import { verifyICD11 } from "@/lib/clinical/terminology"
export async function POST(req: NextRequest) {
  const auth = await clinicalSession()
  if (auth.response) return auth.response
  const input = z
    .object({ code: z.string().trim().min(1).max(200) })
    .strict()
    .safeParse(await req.json().catch(() => null))
  if (!input.success) return privateClinical({ error: "Código inválido" }, 400)
  const result = await verifyICD11(input.data.code, {
    clientId: process.env.WHO_ICD_CLIENT_ID ?? "",
    clientSecret: process.env.WHO_ICD_CLIENT_SECRET ?? "",
  })
  return privateClinical({ result })
}
