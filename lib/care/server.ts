import "server-only"
import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { carePatientSummarySchema, careSessionSchema } from "./contracts"

export class CareError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}
export function privateJson(value: unknown, status = 200) {
  return NextResponse.json(value, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  })
}
export function careFailure(error: unknown) {
  return privateJson(
    {
      error:
        error instanceof CareError ? error.message : "No pudimos comprobar el acceso. Reintentá.",
    },
    error instanceof CareError ? error.status : 503,
  )
}
export async function readCare(circleId?: string) {
  const client = await createClient()
  const {
    data: { user },
    error: authError,
  } = await client.auth.getUser()
  if (!user)
    throw new CareError(
      authError && (!authError.status || authError.status >= 500) ? 503 : 401,
      "No pudimos comprobar la sesión. Volvé a ingresar.",
    )
  const { data, error } = circleId
    ? await client.rpc("care_circle_read", { p_circle: circleId })
    : await client.rpc("care_session_read")
  if (error) throw new CareError(503, "No pudimos comprobar el acceso. Reintentá.")
  if (circleId && !data) throw new CareError(404, "Acceso no disponible")
  return circleId ? carePatientSummarySchema.parse(data) : careSessionSchema.parse(data)
}
