"use client"
// C2b (ADR-041): activar este dispositivo desde «Avisos para vos», con la misma secuencia que el panel de recordatorios
// de CU-06 (components/care/reminders-panel.tsx), que no cambia: preparar la cookie técnica, pedir el permiso dentro del
// gesto, suscribirse con la clave pública del canal, registrar en el servidor y comprobar el vínculo antes de decir que
// quedó activado. El permiso del navegador por sí solo no activa nada.
import { useCallback, useEffect, useRef, useState } from "react"
import type { NoticeOverview } from "@/lib/care/avisos"
import { reminderCopy, type ReminderRegister } from "@/lib/care/reminders"
import { applicationServerKey, deviceWorker, pushSupport, setLocalDevice, stopLocalDevice } from "../reminder-device"
import { withSystemPrompt } from "../system-prompt"

export class AvisoError extends Error {
  constructor(message: string, public status: number) { super(message) }
}
/** Pedido JSON privado a la API del cuidado; un error trae el mensaje del servidor. */
export async function pedir<T>(url: string, body?: unknown, method = body === undefined ? "GET" : "POST"): Promise<T> {
  const r = await fetch(url, { method, cache: "no-store", headers: body === undefined ? undefined : { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(15000) })
  const d = await r.json().catch(() => ({}))
  if (!r.ok) throw new AvisoError(d.error || "No pudimos comprobar el resultado. Reintentá.", r.status)
  return d as T
}

export function useDispositivo(overview: NoticeOverview | null, reload: () => Promise<NoticeOverview | null>) {
  const [support, setSupport] = useState<string | null>(null)
  const [permission, setPermission] = useState<NotificationPermission>("default")
  const [prepared, setPrepared] = useState(false), [native, setNative] = useState(false)
  const [busy, setBusy] = useState(false), [message, setMessage] = useState("")
  // Hasta saber si este navegador tiene suscripción no se toca el estado del service worker.
  const [preparado, setPreparado] = useState(false)
  const [registration, setRegistration] = useState<ReminderRegister | null>(null)
  const busyRef = useRef(false), live = useRef(true)
  useEffect(() => { live.current = true; return () => { live.current = false } }, [])
  useEffect(() => {
    const problem = pushSupport()
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Las capacidades del navegador solo existen en el cliente.
    setSupport(problem)
    if ("Notification" in window) setPermission(Notification.permission)
    if (problem) { setPreparado(true); return }
    let current = true
    void (async () => {
      try {
        await pedir("/api/care/devices", { prepare: true }, "PUT")
        const worker = await deviceWorker(true), sub = await worker?.pushManager.getSubscription()
        if (current) { setPrepared(Boolean(worker?.active)); setNative(Boolean(sub)) }
      } catch { if (current) setMessage("No pudimos preparar este dispositivo. Reintentá con conexión.") }
      finally { if (current) setPreparado(true) }
    })()
    return () => { current = false }
  }, [])
  // El service worker solo muestra avisos del dispositivo vinculado y comprobado en este navegador. Antes de terminar la
  // preparación todavía no se sabe si hay suscripción: apagarlo ahí cerraría las notificaciones que se están mostrando.
  useEffect(() => {
    if (!overview || !preparado) return
    void setLocalDevice(overview.currentDevice && native && permission === "granted" ? overview.currentDevice : null).catch(() => {})
  }, [overview, native, permission, preparado])

  const register = useCallback(async (input: ReminderRegister) => {
    setRegistration(input)
    const result = await pedir<{ deviceId: string }>("/api/care/devices", input)
    const confirmed = await reload()
    if (!confirmed || confirmed.currentDevice !== result.deviceId || !confirmed.devices.some((d) => d.id === result.deviceId && d.enabled)) throw Error("El vínculo cambió. Volvé a comprobar este dispositivo.")
    await setLocalDevice(result.deviceId)
    if (!live.current) return
    setRegistration(null); setNative(true)
    setMessage("Dispositivo vinculado y comprobado. Elegí tus avisos y guardalos.")
  }, [reload])

  const activate = useCallback(async (name: string) => {
    if (busyRef.current || !overview?.ready || !overview.publicKey || !prepared) return
    busyRef.current = true; setBusy(true); setMessage("")
    try {
      if (registration) { await register(registration); return }
      // El pedido de permiso queda dentro del gesto, antes de cualquier espera de red.
      const granted = Notification.permission === "default" ? await withSystemPrompt(() => Notification.requestPermission()) : Notification.permission
      setPermission(granted)
      if (granted !== "granted") { setMessage(reminderCopy("denied", "es-AR")); return }
      const worker = await deviceWorker(true)
      if (!worker) return
      let sub = await worker.pushManager.getSubscription()
      if (sub) {
        const actual = sub.options.applicationServerKey
        if (actual && btoa(String.fromCharCode(...new Uint8Array(actual))).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_") !== overview.publicKey) { await stopLocalDevice(); sub = null }
      }
      sub ??= await withSystemPrompt(() => worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: applicationServerKey(overview.publicKey!) }))
      const json = sub.toJSON()
      setNative(true)
      await register({ operationId: crypto.randomUUID(), consent: true, name: name.trim() || "Mi dispositivo", subscription: { endpoint: sub.endpoint, expirationTime: sub.expirationTime, keys: { p256dh: json.keys!.p256dh, auth: json.keys!.auth } } })
    } catch (e) {
      // Un 400 es definitivo (un servicio push que BataGris no acepta): reintentar lo mismo no puede funcionar.
      if (e instanceof AvisoError && e.status === 400) {
        setRegistration(null); setNative(false); void stopLocalDevice().catch(() => {})
        setMessage("Este navegador no es compatible con los avisos de BataGris. Probá con otro navegador.")
      } else setMessage(`${(e as Error).message || "No pudimos comprobar la vinculación."} El permiso del navegador por sí solo no activa avisos.`)
    } finally { busyRef.current = false; if (live.current) setBusy(false) }
  }, [overview, prepared, registration, register])

  const probar = useCallback(async () => {
    try {
      const worker = await deviceWorker(false)
      if (!worker) throw Error()
      await worker.showNotification("BataGris", { body: "Prueba de este dispositivo. Los avisos reales dicen cuántas cosas tenés para hoy o te recuerdan el check-in.", icon: "/brand/icon-192.png", badge: "/care/brand/badge-96.png", tag: "care-test" })
      setMessage("Mostramos un aviso de prueba en este dispositivo. Si no lo ves, revisá los ajustes de notificaciones del teléfono.")
    } catch { setMessage("No pudimos mostrar el aviso de prueba en este dispositivo.") }
  }, [])

  const vinculado = Boolean(overview?.currentDevice && overview.devices.some((d) => d.id === overview.currentDevice && d.enabled) && native && permission === "granted")
  return { support, permission, prepared, native, busy, message, setMessage, registration, vinculado, activate, probar }
}
