import { careAdministrator, executeCareCommand } from "@/lib/care/admin"
import { CareError, careFailure, privateJson } from "@/lib/care/server"
export async function POST(request: Request) {
  try {
    await careAdministrator()
    let input: unknown
    try {
      input = await request.json()
    } catch {
      throw new CareError(400, "admin.errors.invalidRequest")
    }
    return privateJson(await executeCareCommand(input))
  } catch (e) {
    return careFailure(e)
  }
}
