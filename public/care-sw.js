/* CU-06: notifications only. No fetch handler, response cache, health or session storage. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
function state(value) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("bg-care-push", 1)
    request.onupgradeneeded = () => request.result.createObjectStore("technical")
    request.onerror = () => reject(Error("storage_unavailable"))
    request.onsuccess = () => {
      const db = request.result, tx = db.transaction("technical", value === undefined ? "readonly" : "readwrite"), store = tx.objectStore("technical")
      const op = value === undefined ? store.get("device") : store.put(value, "device")
      tx.oncomplete = () => { db.close(); resolve(op.result) }
      tx.onerror = () => { db.close(); reject(Error("storage_unavailable")) }
    }
  })
}
self.addEventListener("install", () => self.skipWaiting())
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()))
self.addEventListener("message", event => {
  if (!event.source || new URL(event.source.url).origin !== self.location.origin) return
  if (!event.data || event.data.type !== "care-device" || (event.data.id !== null && !UUID.test(event.data.id))) return
  event.waitUntil((async () => {
    try {
      await state(event.data.id)
      if (!event.data.id) for (const notification of await self.registration.getNotifications()) notification.close()
      event.ports[0]?.postMessage({ ok: true })
    } catch { event.ports[0]?.postMessage({ ok: false }) }
  })())
})
self.addEventListener("pushsubscriptionchange", event => event.waitUntil(state(null)))
self.addEventListener("push", event => event.waitUntil((async () => {
  let p
  try { p = event.data.json() } catch { return }
  if (p?.v !== 1 || !UUID.test(p.id) || !UUID.test(p.device) || !Number.isFinite(Date.parse(p.expires)) || Date.parse(p.expires) <= Date.now()) return
  if (await state() !== p.device) return
  await self.registration.showNotification("BataGris", {
    body: p.locale === "es-AR" ? "Tenés un recordatorio en BataGris. Abrí la app para verlo." : "Tienes un recordatorio en BataGris. Abre la app para verlo.",
    icon: "/brand/icon-192.png", badge: "/care/brand/badge-96.png", tag: `care-${p.id}`, renotify: false,
    data: { id: p.id },
  })
})()))
self.addEventListener("notificationclick", event => {
  event.notification.close()
  const id = event.notification.data?.id
  if (!UUID.test(id)) return
  event.waitUntil(self.clients.openWindow(`/cuidado/avisos/${id}`))
})
// Closing a notification has no server-side effect and never records a result.
