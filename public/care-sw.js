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
// Textos del aviso por idioma efectivo (ADR-042): el payload trae solo `locale` y códigos, el teléfono arma el texto.
// es-AR con vos, otras variantes del español con tú, inglés para en-*. El título siempre es BataGris; sin nombres ni
// contenido del día (CU-06, CU-18).
const COPY = {
  vos: {
    day: n => `Tenés ${n} ${n === 1 ? "cosa" : "cosas"} para hoy.`,
    week: "¿Cómo fue tu semana? Hacé el check-in en BataGris.",
    reminder: "Tenés un recordatorio en BataGris. Abrí la app para verlo.",
  },
  tu: {
    day: n => `Tienes ${n} ${n === 1 ? "cosa" : "cosas"} para hoy.`,
    week: "¿Cómo fue tu semana? Haz el check-in en BataGris.",
    reminder: "Tienes un recordatorio en BataGris. Abre la app para verlo.",
  },
  en: {
    day: n => `You have ${n} ${n === 1 ? "thing" : "things"} for today.`,
    week: "How was your week? Open BataGris for your weekly check-in.",
    reminder: "You have a reminder in BataGris. Open the app to see it.",
  },
}
function copyFor(p) {
  return p.locale === "es-AR" ? COPY.vos : typeof p.locale === "string" && p.locale.startsWith("en") ? COPY.en : COPY.tu
}
// C2b (ADR-041): avisos de la cuenta (v2). «Tenés N cosas para hoy» y el recordatorio del check-in semanal; el texto
// solo lleva el número, sin nombres ni contenido del día.
function noticeBody(p) {
  const copy = copyFor(p)
  if (p.kind === "semana") return p.n === undefined ? copy.week : null
  if (p.kind !== "dia" || !Number.isInteger(p.n) || p.n < 1 || p.n > 99) return null
  return copy.day(p.n)
}
const NOTICE_PATHS = { dia: "/cuidado/hoy", semana: "/cuidado/bienestar/semana" }
self.addEventListener("push", event => event.waitUntil((async () => {
  let p
  try { p = event.data.json() } catch { return }
  if ((p?.v !== 1 && p?.v !== 2) || !UUID.test(p.id) || !UUID.test(p.device) || !Number.isFinite(Date.parse(p.expires)) || Date.parse(p.expires) <= Date.now()) return
  const body = p.v === 2 ? noticeBody(p) : copyFor(p).reminder
  if (!body) return
  if (await state() !== p.device) return
  await self.registration.showNotification("BataGris", {
    body, icon: "/brand/icon-192.png", badge: "/care/brand/badge-96.png", tag: `care-${p.id}`, renotify: false,
    data: p.v === 2 ? { id: p.id, kind: p.kind } : { id: p.id },
  })
})()))
self.addEventListener("notificationclick", event => {
  event.notification.close()
  const id = event.notification.data?.id, kind = event.notification.data?.kind
  if (!UUID.test(id)) return
  event.waitUntil(self.clients.openWindow(kind === "dia" || kind === "semana" ? NOTICE_PATHS[kind] : `/cuidado/avisos/${id}`))
})
// Closing a notification has no server-side effect and never records a result.
