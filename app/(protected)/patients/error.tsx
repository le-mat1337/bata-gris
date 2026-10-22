"use client"

import { Button } from "@/components/ui/button"

export default function PatientsError({ reset }: { reset: () => void }) {
  return (
    <div className="mx-auto max-w-reading space-y-4 px-4 py-6 sm:px-6 lg:py-8" role="alert">
      <h1 className="text-title-sm sm:text-title">No se pudo cargar la ficha del paciente</h1>
      <p className="text-body text-ink-muted">Los datos no se muestran vacíos: volvé a intentar la carga.</p>
      <Button onClick={reset}>Reintentar</Button>
    </div>
  )
}
