import { z } from "zod"
import { CareError, careFailure, privateJson, readCare } from "@/lib/care/server"
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ circleId: string }> },
) {
  try {
    const { circleId } = await params
    if (!z.string().uuid().safeParse(circleId).success)
      throw new CareError(404, "Acceso no disponible")
    return privateJson(await readCare(circleId))
  } catch (e) {
    return careFailure(e)
  }
}
