"use client"

import { useSyncExternalStore } from "react"
import { homeDay } from "@/lib/home/dates"

/** Snapshot primitivo estable: no releer bloques por cada tick del reloj. */
function getSnapshot() {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone
  return JSON.stringify({ day: homeDay(new Date(), timeZone), timeZone })
}
function subscribe(notify: () => void) {
  const timer = window.setInterval(notify, 15000)
  window.addEventListener("focus", notify)
  document.addEventListener("visibilitychange", notify)
  return () => {
    window.clearInterval(timer)
    window.removeEventListener("focus", notify)
    document.removeEventListener("visibilitychange", notify)
  }
}
const getServerSnapshot = () => ""

/** Sin geolocalización ni storage. Detecta cambio de día/zona y regreso a la pestaña. */
export function useDeviceCalendar(): { day: string; timeZone: string } | null {
  const snapshot = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot,
  )
  return snapshot ? JSON.parse(snapshot) : null
}
