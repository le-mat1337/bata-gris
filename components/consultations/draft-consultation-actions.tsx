"use client"

import { useRef, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import {
  AlertDialog, AlertDialogTrigger, AlertDialogContent, AlertDialogHeader,
  AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel,
} from "@/components/ui/alert-dialog"

/** Acciones de main integradas al recorrido UX; la ficha se edita por su ID. */
export function DraftConsultationActions({ consultationId, patientId }: {
  consultationId: string
  patientId?: string
}) {
  const router = useRouter()
  const lock = useRef(false)
  const [busy, setBusy] = useState(false)
  const [uncertain, setUncertain] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const url = `/api/consultations/${consultationId}`
  const complete = () => { router.replace("/consultations"); router.refresh() }

  async function removeOrCheck() {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setError(null)
    try {
      const response = await fetch(url, {
        method: uncertain ? "GET" : "DELETE", cache: "no-store", signal: AbortSignal.timeout(20000),
      })
      if (uncertain && response.status === 404) { complete(); return }
      const data = await response.json().catch(() => null)
      if (!response.ok) {
        if (response.status >= 500) setUncertain(true)
        throw new Error(data?.error ?? "No se pudo comprobar el borrador")
      }
      if (uncertain) {
        if (data?.consultation?.status !== "draft")
          throw new Error("La consulta cambió de estado. Volvé a abrirla para continuar.")
        setUncertain(false)
        setError("El borrador sigue guardado. Podés cancelar o confirmar su eliminación.")
      } else if (data?.success === true) complete()
      else { setUncertain(true); throw new Error("Respuesta incompleta. Comprobá el estado antes de repetir.") }
    } catch (cause) {
      if (cause instanceof TypeError || (cause instanceof Error && ["TimeoutError", "AbortError"].includes(cause.name)))
        setUncertain(true)
      setError(cause instanceof Error ? cause.message : "No se pudo comprobar la eliminación")
    } finally { lock.current = false; setBusy(false) }
  }

  return (
    <div className="flex flex-wrap gap-3">
      {patientId && <Button asChild variant="outline"><Link href={`/patients/${patientId}`}>Ver o editar ficha del paciente</Link></Button>}
      <AlertDialog open={open} onOpenChange={value => { if (!busy) { setOpen(value); setError(null) } }}>
        <AlertDialogTrigger asChild><Button variant="destructive">Eliminar borrador</Button></AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar este borrador?</AlertDialogTitle>
            <AlertDialogDescription>
              Se eliminará esta consulta y se perderá el audio o texto temporal de esta pestaña.
              La ficha del paciente y sus otras consultas se conservan. No hay papelera.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancelar</AlertDialogCancel>
            <Button variant="destructive" disabled={busy} onClick={() => void removeOrCheck()}>
              {busy ? "Comprobando…" : uncertain ? "Comprobar eliminación" : "Confirmar eliminación"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
