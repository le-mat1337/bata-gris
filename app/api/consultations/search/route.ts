import { searchConsultations } from "@/lib/patients/search"
import { privateJson } from "@/lib/patients/server"
export async function POST(request: Request) {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return privateJson({ error: "Filtros inválidos" }, 400)
  }
  try {
    return await searchConsultations(body)
  } catch {
    return privateJson({ error: "No se pudo realizar la búsqueda" }, 500)
  }
}
