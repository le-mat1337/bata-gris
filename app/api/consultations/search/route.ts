import { searchConsultations } from "@/lib/patients/search"
import { apiError } from "@/lib/care/server"
export async function POST(request: Request) {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return apiError(400, "consultations.errors.invalidFilters")
  }
  try {
    return await searchConsultations(body)
  } catch {
    return apiError(500, "consultations.errors.searchFailed")
  }
}
