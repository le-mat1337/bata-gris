import { z } from "zod"
import { careAdministrator, carePatientAccess } from "@/lib/care/admin"
import { CareError, careFailure, privateJson } from "@/lib/care/server"
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ patientId: string }> },
) {
  try {
    await careAdministrator()
    const { patientId } = await params
    if (!z.string().uuid().safeParse(patientId).success) throw new CareError(404, "No disponible")
    return privateJson(await carePatientAccess(patientId))
  } catch (e) {
    return careFailure(e)
  }
}
