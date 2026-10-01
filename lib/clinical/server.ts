import { staffSession } from "@/lib/scheduling/session"
import "server-only"
import { NextResponse } from "next/server"
import { z } from "zod"
export const privateClinical = (data: unknown, status = 200) =>
  NextResponse.json(data, { status, headers: { "Cache-Control": "private, no-store" } })
export async function clinicalSession(id?: string) {
  const auth = await staffSession(), client = auth.client
  if (!auth.staff) return { client, doctorId: null, response: auth.response! }
  if (auth.staff.role !== "doctor") return { client, doctorId: null, response: privateClinical({ error: "Acceso médico requerido" }, 403) }
  const user = { id: auth.staff.user_id }
  if (id && !z.string().uuid().safeParse(id).success)
    return { client, doctorId: user.id, response: privateClinical({ error: "No encontrada" }, 404) }
  return { client, doctorId: user.id, response: null }
}
export async function clinicalRpc(name: string, id: string, request?: unknown) {
  const auth = await clinicalSession(id)
  if (auth.response) return auth.response
  const { data, error } = await auth.client.rpc(name, {
    p_id: id,
    ...(request === undefined ? {} : { p_request: request }),
  })
  if (error || !data)
    return privateClinical(
      { error: "No se pudo comprobar la operación. Consultá el estado guardado antes de repetir." },
      503,
    )
  const status = data.status ?? 200
  if (status !== 200)
    return privateClinical(
      {
        error:
          status === 404
            ? "No encontrada"
            : status === 409
              ? "La versión cambió. Volvé a consultar el estado guardado."
              : status === 503
                ? "Capacidad no configurada"
                : "Solicitud inválida",
        code: data.code,
        ...(status === 409 && data.code === "sources_outdated" ? { record: data.record } : {}),
      },
      status,
    )
  return privateClinical(data)
}
