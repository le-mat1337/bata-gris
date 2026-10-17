"use client"
import { useCallback, useEffect, useLayoutEffect, useRef } from "react"
export class CareRequestError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message)
  }
}
export function useCareIO(
  base: string,
  enabled: boolean,
  onDenied: () => void,
) {
  const alive = useRef(false),
    allowed = useRef(enabled),
    epoch = useRef(0),
    controllers = useRef(new Set<AbortController>())
  useLayoutEffect(() => {
    allowed.current = enabled
  }, [enabled])
  useEffect(() => {
    const activeControllers = controllers.current
    alive.current = true
    return () => {
      alive.current = false
      activeControllers.forEach((c) => c.abort())
    }
  }, [])
  useEffect(() => {
    if (!enabled) {
      epoch.current++
      controllers.current.forEach((c) => c.abort())
    }
  }, [enabled])
  return useCallback(
    async (query = "", body?: unknown, method = "POST") => {
      if (!alive.current || !allowed.current)
        throw new CareRequestError("Esperá a que se compruebe el acceso.", 0)
      const generation = epoch.current,
        c = new AbortController()
      controllers.current.add(c)
      const timeout = setTimeout(() => c.abort(), 30000)
      try {
        const r = await fetch(base + query, {
          method: body ? method : "GET",
          headers: body ? { "Content-Type": "application/json" } : undefined,
          body: body ? JSON.stringify(body) : undefined,
          cache: "no-store",
          signal: c.signal,
        })
        const d = await r.json()
        if (!alive.current || !allowed.current || generation !== epoch.current)
          throw new CareRequestError("Contexto anterior", 0)
        if ([401, 403, 404].includes(r.status)) {
          onDenied()
          throw new CareRequestError("Acceso no disponible", r.status)
        }
        if (!r.ok)
          throw new CareRequestError(
            d.error || "No pudimos comprobar el resultado.",
            r.status,
          )
        return d
      } finally {
        clearTimeout(timeout)
        controllers.current.delete(c)
      }
    },
    [base, onDenied],
  )
}
