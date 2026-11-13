import { searchPatients } from "@/lib/patients/search"
import { apiError } from "@/lib/care/server"
export async function POST(request: Request) {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return apiError(400, "patients.errors.invalidFilters")
  }
  try {
    return await searchPatients(body)
  } catch {
    return apiError(500, "patients.errors.searchFailed")
  }
}
