import { z } from "zod"
import { getTranslations } from "next-intl/server"
import { careAdministrator, carePatientAccess } from "@/lib/care/admin"
import { CareError, careFailure, privateJson } from "@/lib/care/server"
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ patientId: string }> },
) {
  try {
    await careAdministrator()
    const { patientId } = await params
    if (!z.string().uuid().safeParse(patientId).success) throw new CareError(404, "admin.errors.notAvailable")
    return privateJson(await carePatientAccess(patientId, await getTranslations("admin")))
  } catch (e) {
    return careFailure(e)
  }
}
