import "server-only"
import { NextResponse } from "next/server"
import { z } from "zod"
import { createClient } from "@/lib/supabase/server"
export const privateClinical = (data: unknown, status = 200) =>
  NextResponse.json(data, { status, headers: { "Cache-Control": "private, no-store" } })
export async function clinicalSession(id?: string) {
  const client = await createClient()
  const {
    data: { user },
  } = await client.auth.getUser()
  if (!user) return { client, doctorId: null, response: privateClinical({ error: "Sesión requerida" }, 401) }
  const { data: doctor, error } = await client
    .from("doctors")
    .select("deactivated_at")
    .eq("id", user.id)
    .maybeSingle()
  if (error)
    return { client, doctorId: null, response: privateClinical({ error: "Servicio no disponible" }, 503) }
  if (!doctor || doctor.deactivated_at)
    return { client, doctorId: null, response: privateClinical({ error: "Cuenta no habilitada" }, 403) }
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
