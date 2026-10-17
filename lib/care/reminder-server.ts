import "server-only"
import { createHash, createECDH, ECDH, randomBytes, timingSafeEqual } from "node:crypto"
import { cookies } from "next/headers"
import { createAdminClient } from "@/lib/supabase/admin"
import { CareError, privateJson } from "./server"
import type { PushKeys } from "./reminder-dispatch"
export const REMINDER_COOKIE = "bg-care-browser"
export function pushConfiguration(): { keys: PushKeys | null; simulation: boolean } {
  const publicKey = process.env.CARE_PUSH_PUBLIC_KEY || "", privateKey = process.env.CARE_PUSH_PRIVATE_KEY || "", subject = process.env.CARE_PUSH_SUBJECT || ""
  let valid = false
  try {
    const key = createECDH("prime256v1"); key.setPrivateKey(Buffer.from(privateKey, "base64url"))
    valid = key.getPublicKey().toString("base64url") === publicKey && /^(mailto:[^\s@]+@[^\s@]+|https:\/\/[^\s]+)$/.test(subject)
  } catch { /* Configuration absent/invalid is unavailable, never simulated success. */ }
  return {
    keys: process.env.CARE_PUSH_ENABLED === "1" && valid && (process.env.CARE_PUSH_WORKER_SECRET?.length || 0) >= 32 && process.env.SUPABASE_SERVICE_ROLE_KEY ? { publicKey, privateKey, subject } : null,
    simulation: process.env.CARE_PUSH_TEST_MODE === "1" && process.env.NEXT_PUBLIC_SUPABASE_URL === "http://127.0.0.1:55321",
  }
}
export function subscriptionKeyValid(key: string) {
  try { return ECDH.convertKey(Buffer.from(key,"base64url"),"prime256v1").length === 65 } catch { return false }
}
export function workerAuthorized(request: Request) {
  const expected = process.env.CARE_PUSH_WORKER_SECRET || "", actual = request.headers.get("x-care-worker-secret") || ""
  return expected.length >= 32 && Buffer.byteLength(actual) === Buffer.byteLength(expected) && timingSafeEqual(Buffer.from(actual),Buffer.from(expected))
}
export async function browserBinding(create = false) {
  const jar = await cookies()
  let value = jar.get(REMINDER_COOKIE)?.value
  if (!value || !/^[A-Za-z0-9_-]{43}$/.test(value)) {
    if (!create) return null
    value = randomBytes(32).toString("base64url")
    jar.set(REMINDER_COOKIE,value,{ httpOnly: true, secure: process.env.NODE_ENV === "production" && !process.env.NEXT_PUBLIC_SUPABASE_URL?.startsWith("http://127.0.0.1:"), sameSite: "strict", path: "/", maxAge: 31536000 })
  }
  return createHash("sha256").update(value).digest("hex")
}
export async function unbindBrowser(actor: string | null = null) {
  const binding = await browserBinding()
  if (!binding) return
  const {data,error} = await createAdminClient().rpc("care_reminder_device",{ p_actor: actor, p_binding: binding, p_command: { action: actor ? "switch" : "logout" } })
  if (error || data?.status !== 200) throw new CareError(503,"No pudimos comprobar la baja remota de los avisos de este navegador. Reintentá con conexión.")
}
export function reminderReply(data: {status: number; code?: string} | null, error: unknown) {
  if (error || !data) throw new CareError(503,"No pudimos comprobar el resultado. Reintentá el mismo pedido.")
  if (data.status === 200) return privateJson(data)
  const messages: Record<string,string> = {
    version_conflict: "La configuración cambió en otra pestaña. Volvé a consultarla y revisá los cambios.",
    operation_conflict: "Este pedido ya se usó con otros datos.", missing_time: "Elegí los dispositivos y una hora de aviso para cada momento sin hora.",
    subscription_conflict: "Esta suscripción no se puede vincular. Quitá la suscripción del navegador y activá una nueva.",
    device_limit: "Podés vincular hasta cinco dispositivos. Quitá uno para agregar otro.", selection_limit: "Se alcanzó el límite de doscientas organizaciones por cuenta.",
    source_invalidated: "La fuente profesional fue retirada o reemplazada. Revisá una nueva organización antes de elegir avisos.",
    instruction_closed: "La organización ya no está vigente. Revisá el seguimiento.", dispatch_disabled: "El canal de avisos no está disponible en este entorno.",
  }
  return privateJson({code:data.code,error:data.status===404?"Acceso no disponible":messages[data.code||""]||"Revisá los datos del pedido."},data.status)
}
