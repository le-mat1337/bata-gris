import { z } from "zod"
import { clinicalSession, privateClinical } from "@/lib/clinical/server"
import { apiError } from "@/lib/care/server"
import { quickIdentitySchema, quickPatient } from "@/lib/voice/identity"
import { searchConsultations } from "@/lib/patients/search"
const startSchema = z.union([
  z.object({ operationId: z.string().uuid(), patientId: z.string().uuid() }).strict(),
  z.object({ operationId: z.string().uuid(), identity: quickIdentitySchema, confirmedMatches: z.array(z.string().uuid()).max(100) }).strict(),
])
export async function POST(request: Request) {
  const auth = await clinicalSession()
  if (auth.response) return auth.response
  const parsed = startSchema.safeParse(await request.json().catch(() => null))
  // Solo los avisos propios del alta breve (code «custom») llegan a la pantalla; los mensajes por defecto de zod
  // están en inglés y no se muestran (ADR-042).
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    return apiError(400, issue?.code === "custom" ? issue.message : "consultations.errors.invalidData")
  }
  const v = parsed.data
  const { data, error } = await auth.client.rpc("voice_start", { p_operation: v.operationId, ...("patientId" in v ? { p_patient: v.patientId } : { p_identity: quickPatient(v.identity), p_matches: v.confirmedMatches }) })
  if (error || !data) return apiError(503, "consultations.errors.startUnverified")
  return privateClinical(data, data.status)
}
export async function GET() { return searchConsultations({}) }
