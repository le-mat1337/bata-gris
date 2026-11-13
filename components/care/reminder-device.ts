"use client"
import { currentIsIos, currentIsStandalone } from "@/lib/pwa/platform"
// Códigos, no texto (ADR-042): cada pantalla los muestra con careReminders.support y careReminders.device.
export type PushSupportProblem = "insecure" | "ios" | "unsupported"
export function pushSupport(): PushSupportProblem | null {
  if (typeof window === "undefined" || !window.isSecureContext) return "insecure"
  if (currentIsIos() && !currentIsStandalone()) return "ios"
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return "unsupported"
  return null
}
export type LocalDeviceProblem = "localUnverified" | "localSave" | "unsubscribe"
export class LocalDeviceError extends Error {
  constructor(public code: LocalDeviceProblem) { super(code) }
}
export async function deviceWorker(create = false) {
  if (!("serviceWorker" in navigator)) return null
  const existing = await navigator.serviceWorker.getRegistration("/")
  if (existing) return existing
  if (!create) return null
  await navigator.serviceWorker.register("/care-sw.js", { scope: "/", updateViaCache: "none" })
  return navigator.serviceWorker.ready
}
export async function setLocalDevice(id: string | null) {
  const registration = await deviceWorker()
  if (!registration?.active) return
  await new Promise<void>((resolve, reject) => {
    const channel = new MessageChannel(), timer = setTimeout(() => reject(new LocalDeviceError("localUnverified")), 4000)
    channel.port1.onmessage = e => { clearTimeout(timer);channel.port1.close();if(e.data?.ok)resolve();else reject(new LocalDeviceError("localSave")) }
    registration.active!.postMessage({ type: "care-device", id }, [channel.port2])
  })
}
export async function stopLocalDevice() {
  await setLocalDevice(null)
  const registration = await deviceWorker(), subscription = await registration?.pushManager.getSubscription()
  if (subscription && !(await subscription.unsubscribe())) throw new LocalDeviceError("unsubscribe")
}
export function applicationServerKey(value: string) {
  const bytes = atob(value.replace(/-/g,"+").replace(/_/g,"/"))
  return Uint8Array.from(bytes,c=>c.charCodeAt(0))
}
