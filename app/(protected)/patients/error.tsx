"use client"

import { Button } from "@/components/ui/button"

export default function MetricsError({ reset }: { reset: () => void }) {
  return (
    <div className="mx-auto max-w-5xl space-y-4 p-6" role="alert">
      <h1 className="text-2xl font-semibold">No se pudieron cargar las pacientes</h1>
      <p>Tus datos no se muestran como cero. Volvé a intentar la carga.</p>
      <Button onClick={reset}>Reintentar</Button>
    </div>
  )
}
