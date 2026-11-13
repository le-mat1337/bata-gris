import { staffSession } from "@/lib/scheduling/session"
import "server-only"
import { NextResponse } from "next/server"
import { z } from "zod"
import { translateMessage, type MessageKey } from "@/lib/i18n/server"
export const privateClinical = (data: unknown, status = 200) =>
  NextResponse.json(data, { status, headers: { "Cache-Control": "private, no-store" } })
// Los errores viajan como clave y se traducen con el idioma del pedido (ADR-042).
const clinicalError = async (key: MessageKey, status: number, extra: object = {}) =>
  privateClinical({ error: await translateMessage(key), ...extra }, status)
export async function clinicalSession(id?: string) {
  const auth = await staffSession(), client = auth.client
  if (!auth.staff) return { client, doctorId: null, response: auth.response! }
  if (auth.staff.role !== "doctor")
    return { client, doctorId: null, response: await clinicalError("consultations.errors.doctorRequired", 403) }
  const user = { id: auth.staff.user_id }
  if (id && !z.string().uuid().safeParse(id).success)
    return { client, doctorId: user.id, response: await clinicalError("consultations.errors.notFound", 404) }
  return { client, doctorId: user.id, response: null }
}
export async function clinicalRpc(name: string, id: string, request?: unknown) {
  const auth = await clinicalSession(id)
  if (auth.response) return auth.response
  const { data, error } = await auth.client.rpc(name, {
    p_id: id,
    ...(request === undefined ? {} : { p_request: request }),
  })
  if (error || !data) return clinicalError("consultations.errors.operationUnverified", 503)
  const status = data.status ?? 200
  if (status !== 200)
    return clinicalError(
      status === 404
        ? "consultations.errors.notFound"
        : status === 409
          ? "consultations.errors.versionChanged"
          : status === 503
            ? "consultations.errors.notConfigured"
            : "consultations.errors.invalidRequest",
      status,
      {
        code: data.code,
        ...(status === 409 && data.code === "sources_outdated" ? { record: data.record } : {}),
      },
    )
  return privateClinical(data)
}
