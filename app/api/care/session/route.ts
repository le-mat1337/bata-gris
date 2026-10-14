import { careFailure, privateJson, readCare } from "@/lib/care/server"
export async function GET() {
  try {
    return privateJson(await readCare())
  } catch (e) {
    return careFailure(e)
  }
}
