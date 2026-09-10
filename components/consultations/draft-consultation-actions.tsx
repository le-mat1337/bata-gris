"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  AlertDialog, AlertDialogTrigger, AlertDialogContent, AlertDialogHeader,
  AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel,
} from "@/components/ui/alert-dialog"
import { NewConsultationFlow } from "@/components/consultations/new-consultation-flow"

import { DraftPatientEditor } from "@/components/consultations/draft-patient-editor"
import type { NewConsultationPatientInput } from "@/lib/consultations/types"

export function DraftConsultationActions({ consultationId, initialPatient }: {
  consultationId: string
  initialPatient: NewConsultationPatientInput
}) {
  const router = useRouter()
  const [clinicalStep, setClinicalStep] = useState(false)
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [open, setOpen] = useState(false)

  async function deleteDraft() {
    setDeleting(true)
    setError(null)
    try {
      const response = await fetch(`/api/consultations/${consultationId}`, { method: "DELETE" })
      const data = await response.json().catch(() => null)
      if (!response.ok) throw new Error(data?.error ?? "No se pudo eliminar el borrador")
      router.replace("/")
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo eliminar el borrador")
      setDeleting(false)
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-base">Consulta en borrador</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Puede continuar la carga y confirmar el resumen clínico de esta consulta.
            El audio y el texto temporal de sesiones anteriores no se conservan.
          </p>
          <div className="flex flex-wrap gap-3">
            {!editing && <Button onClick={() => setEditing(true)}>Editar borrador</Button>}
            <AlertDialog open={open} onOpenChange={(value) => { if (!deleting) { setOpen(value); setError(null) } }}>
              <AlertDialogTrigger asChild><Button variant="destructive">Eliminar borrador</Button></AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>¿Eliminar este borrador?</AlertDialogTitle>
                  <AlertDialogDescription>
                    La consulta se eliminará y no podrá recuperarse. La ficha del paciente se conservará.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
                <AlertDialogFooter>
                  <AlertDialogCancel disabled={deleting}>Cancelar</AlertDialogCancel>
                  <Button variant="destructive" disabled={deleting} onClick={deleteDraft}>
                    {deleting ? "Eliminando..." : "Eliminar borrador"}
                  </Button>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        </CardContent>
      </Card>
      {editing && (
        <>
          {!clinicalStep ? (
            <DraftPatientEditor consultationId={consultationId} initialPatient={initialPatient} onContinue={() => setClinicalStep(true)} />
          ) : (
            <NewConsultationFlow draftId={consultationId} />
          )}
        </>
      )}
    </div>
  )
}
