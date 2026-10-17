"use client"
export function pushSupport() {
  if (typeof window === "undefined" || !window.isSecureContext) return "Necesitás una conexión segura para activar avisos."
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  if (ios && !window.matchMedia("(display-mode: standalone)").matches && !(navigator as Navigator & {standalone?:boolean}).standalone)
    return "En iPhone/iPad, agregá BataGris a la pantalla de inicio y abrila desde su icono. Requiere iOS/iPadOS 16.4 o posterior."
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return "Este navegador no admite los avisos. El cuidado manual sigue disponible."
  return null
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
    const channel = new MessageChannel(), timer = setTimeout(() => reject(Error("No pudimos comprobar el estado local de los avisos.")), 4000)
    channel.port1.onmessage = e => { clearTimeout(timer);channel.port1.close();if(e.data?.ok)resolve();else reject(Error("No pudimos guardar el estado local de los avisos.")) }
    registration.active!.postMessage({ type: "care-device", id }, [channel.port2])
  })
}
export async function stopLocalDevice() {
  await setLocalDevice(null)
  const registration = await deviceWorker(), subscription = await registration?.pushManager.getSubscription()
  if (subscription && !(await subscription.unsubscribe())) throw Error("No pudimos confirmar la baja de la suscripción del navegador.")
}
export function applicationServerKey(value: string) {
  const bytes = atob(value.replace(/-/g,"+").replace(/_/g,"/"))
  return Uint8Array.from(bytes,c=>c.charCodeAt(0))
}
