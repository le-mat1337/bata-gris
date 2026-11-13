import { z } from "zod"
import { CareError, careFailure, privateJson, readCare } from "@/lib/care/server"
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ circleId: string }> },
) {
  try {
    const { circleId } = await params
    if (!z.string().uuid().safeParse(circleId).success)
      throw new CareError(404, "common.errors.accessUnavailable")
    return privateJson(await readCare(circleId))
  } catch (e) {
    return careFailure(e)
  }
}
