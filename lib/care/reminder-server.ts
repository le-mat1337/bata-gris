import "server-only"
import { createHash, createECDH, ECDH, randomBytes, timingSafeEqual } from "node:crypto"
import { cookies } from "next/headers"
import { createAdminClient } from "@/lib/supabase/admin"
import { CareError, privateJson } from "./server"
import { translateMessage, type MessageKey } from "@/lib/i18n/server"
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
  if (error || data?.status !== 200) throw new CareError(503,"careReminders.errors.unbind")
}
// Códigos de las RPC de recordatorios y avisos → mensaje traducido con el idioma del pedido (ADR-042).
const REPLY: Record<string, MessageKey> = {
  version_conflict: "careReminders.errors.version_conflict",
  operation_conflict: "careReminders.errors.operation_conflict",
  missing_time: "careReminders.errors.missing_time",
  subscription_conflict: "careReminders.errors.subscription_conflict",
  device_limit: "careReminders.errors.device_limit",
  selection_limit: "careReminders.errors.selection_limit",
  source_invalidated: "careReminders.errors.source_invalidated",
  instruction_closed: "careReminders.errors.instruction_closed",
  dispatch_disabled: "careReminders.errors.dispatch_disabled",
}
export async function reminderReply(data: {status: number; code?: string} | null, error: unknown) {
  if (error || !data) throw new CareError(503,"careReminders.errors.resultRetry")
  if (data.status === 200) return privateJson(data)
  const key = data.status===404 ? "common.errors.accessUnavailable" : Object.hasOwn(REPLY,data.code||"") ? REPLY[data.code!] : "careReminders.errors.reviewData"
  return privateJson({code:data.code,error:await translateMessage(key)},data.status)
}
