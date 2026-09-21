"use client"

import { useEffect, useState } from "react"
import { ConsultationContext } from "./consultation-context"
import { Button } from "@/components/ui/button"
import type { ConsultationPatient } from "@/lib/consultations/types"
import { buildFullName } from "@/lib/consultations/patient"

/** Lee la asociación confirmada: el POST vincula una ficha por ID elegido explícitamente. */
export function SavedPatientContext({ consultationId }: { consultationId: string }) {
  const [patient, setPatient] = useState<ConsultationPatient | null>(null)
  const [state, setState] = useState<"loading" | "ready" | "error">("loading")
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    fetch(`/api/consultations/${consultationId}`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error()
        const data = await response.json()
        if (!controller.signal.aborted) {
          setPatient(data.consultation.patient)
          setState("ready")
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setState("error")
      })
    return () => controller.abort()
  }, [consultationId, attempt])
  if (state === "loading") return <p role="status">Consultando el paciente asociado…</p>
  if (state === "error")
    return (
      <div role="alert" className="rounded-xl border bg-card p-4">
        <p>No se pudo verificar el paciente asociado. Verificá su identidad antes de registrar contenido.</p>
        <Button
          variant="outline"
          onClick={() => {
            setState("loading")
            setAttempt((v) => v + 1)
          }}
        >
          Reintentar identificación
        </Button>
      </div>
    )
  return (
    <ConsultationContext
      name={buildFullName(patient?.first_name, patient?.last_name, patient?.full_name)}
      dni={patient?.dni}
    />
  )
}
