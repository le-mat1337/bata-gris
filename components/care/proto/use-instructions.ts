"use client"
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"
import type { CarePatientSummary } from "@/lib/care/contracts"
import {
  instructionDetailSchema,
  instructionListSchema,
  type CareInstruction,
  type InstructionDetail,
  type InstructionRevision,
} from "@/lib/care/instructions"

// Carga de indicaciones del círculo (lógica de CU-02, antes en el panel de indicaciones retirado en L6).
export function useInstructions(patient: CarePatientSummary, enabled: boolean, onDenied: () => void) {
  const [records, setRecords] = useState<CareInstruction[] | null>(null)
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(false)
  const allowed = useRef(enabled),
    alive = useRef(true),
    sequence = useRef(0)
  useLayoutEffect(() => {
    allowed.current = enabled
  }, [enabled])
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  const base = `/api/care/circles/${patient.circleId}/instructions`
  const reload = useCallback(async () => {
    if (!allowed.current) return
    const seq = ++sequence.current
    setLoading(true)
    setError("")
    try {
      const res = await fetch(base, { cache: "no-store", signal: AbortSignal.timeout(12000) })
      if (!alive.current || seq !== sequence.current) return
      if (res.status === 401 || res.status === 404) {
        onDenied()
        return
      }
      if (!res.ok) throw Error()
      const data = instructionListSchema.parse(await res.json())
      if (alive.current && seq === sequence.current) setRecords(data.instructions)
    } catch {
      if (alive.current && seq === sequence.current) {
        setRecords(null)
        setError("No pudimos cargar las indicaciones. Reintentá; esto no significa que no haya registros.")
      }
    } finally {
      if (alive.current && seq === sequence.current) setLoading(false)
    }
  }, [base, onDenied])
  useEffect(() => {
    if (!enabled) return
    const timer = setTimeout(() => void reload(), 0)
    return () => clearTimeout(timer)
  }, [reload, enabled])
  const readDetail = useCallback(
    async (id: string): Promise<InstructionDetail> => {
      const res = await fetch(`${base}/${id}`, { cache: "no-store", signal: AbortSignal.timeout(12000) })
      if (res.status === 401 || res.status === 404) {
        onDenied()
        throw Error("Acceso no disponible")
      }
      if (!res.ok) throw Error("No pudimos cargar el detalle. Volvé a abrirlo para reintentar.")
      return instructionDetailSchema.parse(await res.json())
    },
    [base, onDenied],
  )
  const download = useCallback(
    async (revision: InstructionRevision) => {
      if (!revision.attachment) return
      const res = await fetch(`${base}/attachments/${revision.attachment.id}`, { cache: "no-store", signal: AbortSignal.timeout(20000) })
      if (res.status === 401 || res.status === 404) {
        onDenied()
        return
      }
      if (!res.ok) throw Error("No pudimos descargar el respaldo. Reintentá cuando tengas conexión.")
      const blob = await res.blob()
      const url = URL.createObjectURL(blob),
        link = document.createElement("a")
      link.href = url
      link.download = revision.attachment.name
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    },
    [base, onDenied],
  )
  return { records, error, loading, reload, readDetail, download }
}
export type InstructionsState = ReturnType<typeof useInstructions>
