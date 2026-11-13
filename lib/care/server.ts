import "server-only"
import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { carePatientSummarySchema, careSessionSchema } from "./contracts"
import { translateMessage, type MessageKey, type MessageValues } from "@/lib/i18n/server"

// El mensaje es una clave de messages/* («careExpenses.errors.amount») que careFailure traduce con el idioma
// del pedido (ADR-042). Mientras dura la migración también acepta el texto heredado en español.
export class CareError extends Error {
  constructor(
    public status: number,
    message: MessageKey | (string & {}),
    public values?: MessageValues,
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
export async function careFailure(error: unknown) {
  return privateJson(
    {
      error:
        error instanceof CareError
          ? await translateMessage(error.message, error.values)
          : await translateMessage("common.errors.accessUnverified"),
    },
    error instanceof CareError ? error.status : 503,
  )
}
// Respuesta de error para route handlers fuera del cuidado: misma regla de clave traducida en el borde.
export async function apiError(status: number, key: MessageKey | (string & {}), values?: MessageValues) {
  return privateJson({ error: await translateMessage(key, values) }, status)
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
      "common.errors.sessionUnverifiedSignIn",
    )
  const { data, error } = circleId
    ? await client.rpc("care_circle_read", { p_circle: circleId })
    : await client.rpc("care_session_read")
  if (error) throw new CareError(503, "common.errors.accessUnverified")
  if (circleId && !data) throw new CareError(404, "common.errors.accessUnavailable")
  return circleId ? carePatientSummarySchema.parse(data) : careSessionSchema.parse(data)
}
