"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { PatientBasicForm } from "@/components/consultations/patient-basic-form"
import type { NewConsultationPatientInput } from "@/lib/consultations/types"
import { draftPatientPayloadSchema } from "@/lib/schemas/consultation-patient"

export function DraftPatientEditor({ consultationId, initialPatient, onContinue }: {
  onContinue: () => void
  consultationId: string
  initialPatient: NewConsultationPatientInput
}) {
  const router = useRouter()
  const [patient, setPatient] = useState(initialPatient)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [savedPatient, setSavedPatient] = useState(initialPatient)

  async function save(event: React.FormEvent) {
    event.preventDefault()
    const continueAfterSave = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "continue"
    setMessage(null)
    setError(null)
    const parsed = draftPatientPayloadSchema.safeParse({ patient })
    if (!parsed.success) {
      setError("Revise los datos: la fecha de nacimiento, el mail o la longitud de algún campo no son válidos.")
      return
    }
    setSaving(true)
    try {
      const response = await fetch(`/api/consultations/${consultationId}/patient`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      })
      const data = await response.json().catch(() => null)
      if (!response.ok) throw new Error(data?.error ?? "No se pudieron guardar los datos del paciente")
      setSavedPatient(patient)
      setMessage("Datos del paciente guardados.")
      router.refresh()
      if (continueAfterSave) onContinue()
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudieron guardar los datos del paciente")
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <h2 className="text-lg font-semibold">Editar datos del paciente</h2>
      <p className="text-sm text-muted-foreground">Los cambios se guardan en este borrador. Las otras consultas conservan sus datos.</p>
      {initialPatient.fullName !== undefined && (
        <div className="space-y-2">
          <Label htmlFor="patient-legacy-name">Nombre completo registrado anteriormente</Label>
          <Input id="patient-legacy-name" value={patient.fullName ?? ""} maxLength={300} disabled={saving}
            onChange={(event) => setPatient({ ...patient, fullName: event.target.value || undefined })} />
          <p className="text-xs text-muted-foreground">Se utiliza cuando Nombre y Apellido están vacíos.</p>
        </div>
      )}
      <PatientBasicForm value={patient} onChange={(value) => { setPatient(value); setMessage(null); setError(null) }} disabled={saving} />
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      {message && <p role="status" className="text-sm text-green-700">{message}</p>}
      <div className="flex flex-wrap justify-end gap-3">
        <Button type="button" variant="outline" disabled={saving} onClick={() => { setPatient(savedPatient); setMessage(null); setError(null) }}>Descartar cambios</Button>
        <Button type="submit" disabled={saving}>{saving ? "Guardando..." : "Guardar datos del paciente"}</Button>
        <Button type="submit" value="continue" disabled={saving}>Guardar y continuar con la consulta</Button>
      </div>
    </form>
  )
}
