import "server-only"
import { CareError } from "./server"
import { limitedBody } from "./instruction-server"
import { personalMessages } from "./personal"

// CU-11: lectura acotada del cuerpo y traducción de los resultados de las RPC de personas propias.
export async function personalBody(request: Request) {
  try {
    return JSON.parse((await limitedBody(request, 4096)).toString("utf8")) as unknown
  } catch (e) {
    if (e instanceof CareError) throw e
    throw new CareError(400, "careWellbeing.errors.checkData")
  }
}
export function personalResult(data: { status: number; code?: string } | null, error: unknown) {
  if (error || !data) throw new CareError(503, "careWellbeing.personal.errors.resultUnverified")
  if (data.status !== 200)
    throw new CareError(data.status, Object.hasOwn(personalMessages, data.code ?? "") ? personalMessages[data.code!] : data.status === 404 ? "common.errors.accessUnavailable" : "careWellbeing.errors.checkData")
  return data as { status: 200; replayed?: boolean } & Record<string, unknown>
}
