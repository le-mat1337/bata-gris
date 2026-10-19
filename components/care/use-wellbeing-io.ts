"use client"
import { useCallback, useEffect, useLayoutEffect, useRef } from "react"
import { CareRequestError } from "./use-care-io"
// This context has no circle. Missing entries are not evidence of lost account access.
export function useWellbeingIO(enabled: boolean, onDenied: () => void) {
  const live = useRef(false), allowed = useRef(enabled), epoch = useRef(0), controllers = useRef(new Set<AbortController>())
  useLayoutEffect(() => {
    allowed.current = enabled
    if (!enabled) { epoch.current++; controllers.current.forEach(c => c.abort()) }
  }, [enabled])
  useEffect(() => {
    live.current = true
    const pending = controllers.current
    return () => { live.current = false; pending.forEach(c => c.abort()) }
  }, [])
  return useCallback(async (query = "", body?: unknown, method = "POST") => {
    if (!live.current || !allowed.current || document.hidden) throw new CareRequestError("Esperá a que se compruebe el acceso.", 0)
    const generation = epoch.current, c = new AbortController()
    controllers.current.add(c)
    const timer = setTimeout(() => c.abort(), 15000)
    try {
      const r = await fetch(method === "PUT" ? "/api/care/preferences" : `/api/care/wellbeing${query}`, { method: body ? method : "GET", headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined, signal: c.signal, cache: "no-store" })
      const data = await r.json()
      if (!live.current || !allowed.current || generation !== epoch.current) throw new CareRequestError("Contexto anterior", 0)
      if ([401, 403].includes(r.status)) onDenied()
      if (!r.ok) throw new CareRequestError(data.error || "No pudimos comprobar el resultado.", r.status)
      return data
    } finally { clearTimeout(timer); controllers.current.delete(c) }
  }, [onDenied])
}
