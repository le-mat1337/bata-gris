import webpush from "web-push"
import { allowedPushEndpoint } from "./reminders"
export type DispatchResult = "accepted" | "temporary" | "rejected" | "gone" | "network_unknown" | "invalid_response"
export type PushWork = { id: string; deviceId: string; expiresAt: string; ttl: number; locale: string; subscription: webpush.PushSubscription }
export type PushKeys = { publicKey: string; privateKey: string; subject: string }
// C2b (ADR-041): avisos de la cuenta. El teléfono arma el texto con el tipo y, para el de la mañana, el número; sin nombres
// ni contenido del día.
export type NoticeWork = PushWork & { kind: "dia" | "semana" }
export function noticePayload(work: NoticeWork, n: number | null): string {
  return JSON.stringify({ v: 2, id: work.id, device: work.deviceId, expires: work.expiresAt, locale: work.locale, kind: work.kind, ...(work.kind === "dia" ? { n } : {}) })
}
// A transport is injected only by the local harness, never via a route/env destination.
export async function dispatchReminder(work: PushWork, keys: PushKeys, transport: typeof fetch = fetch, payload?: string): Promise<DispatchResult> {
  if (!allowedPushEndpoint(work.subscription.endpoint) || work.ttl <= 0 || work.ttl > 900) return "rejected"
  let details: ReturnType<typeof webpush.generateRequestDetails>
  try {
    details = webpush.generateRequestDetails(work.subscription, payload ?? JSON.stringify({ v: 1, id: work.id, device: work.deviceId, expires: work.expiresAt, locale: work.locale }), {
      TTL: work.ttl, urgency: "normal", topic: work.id.replaceAll("-", ""), contentEncoding: "aes128gcm", vapidDetails: keys,
    })
  } catch { return "rejected" }
  try {
    const response = await transport(details.endpoint, { method: "POST", headers: details.headers as Record<string,string>, body: new Uint8Array(details.body!), redirect: "error", signal: AbortSignal.timeout(5000) })
    // Never read/record provider response bodies (may contain capability URLs).
    await response.body?.cancel()
    if (response.status === 201) return "accepted"
    if (response.status === 404 || response.status === 410) return "gone"
    if (response.status === 429 || response.status >= 500) return "temporary"
    if (response.status >= 400 && response.status < 500) return "rejected"
    return "invalid_response"
  } catch { return "network_unknown" }
}
