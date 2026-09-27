"use client"

import { useRef, useState } from "react"
import { readConsultation } from "@/lib/consultations/reconcile"

/** Nunca reenvía una generación cuyo resultado todavía sea incierto. */
export function useConsultationTransition({
  id,
  from,
  completed,
  onCompleted,
  generation = false,
}: {
  id: string
  from: string
  completed: string[]
  onCompleted: () => void
  generation?: boolean
}) {
  const lock = useRef(false)
  const uncertain = useRef(false)
  const [checkingOnly, setCheckingOnly] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const run = async (url: string, method: string, payload: unknown) => {
    if (lock.current) return
    lock.current = true
    setPending(true)
    setError(null)
    const check = async () => {
      const state = await readConsultation(id)
      if (completed.includes(state.status)) {
        onCompleted()
        return true
      }
      if (generation && state.analysis_attempt_state === "failed") uncertain.current = false
      if (state.status !== from)
        throw new Error("La consulta cambió de estado. Abrí el estado guardado antes de continuar.")
      return false
    }
    try {
      if (await check()) return
      if (generation && uncertain.current) {
        throw new Error(
          "El análisis todavía no figura guardado. La solicitud anterior podría seguir procesándose; volvé a comprobar el estado. No se enviará otra generación mientras el resultado sea incierto.",
        )
      }
      try {
        uncertain.current = true
        const response = await fetch(url, {
          method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(generation ? 90000 : 20000),
        })
        const data = await response.json().catch(() => null)
        // Solo el fallo explícito anterior a persistir permite reintentar una
        // generación. Un 5xx genérico o una respuesta perdida siguen inciertos.
        if (response.status < 500 || (generation && data?.code === "ANALYSIS_GENERATION_FAILED"))
          uncertain.current = false
        if (data?.code === "ANALYSIS_IN_PROGRESS") uncertain.current = true
        if (!response.ok) throw new Error(data?.error ?? "No se pudo completar la operación")
        if (!(await check())) throw new Error("El servidor todavía no confirmó el cambio. Volvé a comprobar.")
      } catch (cause) {
        if (await check()) return
        throw cause
      }
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "No se pudo comprobar la operación. Conservá esta pestaña.",
      )
    } finally {
      setCheckingOnly(generation && uncertain.current)
      setPending(false)
      lock.current = false
    }
  }
  return { run, pending, error, checkingOnly }
}
