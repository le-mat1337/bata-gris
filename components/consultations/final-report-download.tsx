"use client"

import { useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { FileDown } from "lucide-react"

/** Descarga autenticada desde el servidor; nunca guarda una página de error como PDF. */
export function FinalReportDownload({
  consultationId,
  compact = false,
  label = "Descargar PDF",
  context,
}: {
  consultationId: string
  compact?: boolean
  label?: string
  /** Para lectores de pantalla en listados: «de la consulta de …». */
  context?: string
}) {
  const lock = useRef(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const download = async () => {
    if (lock.current) return
    lock.current = true
    setPending(true)
    setError(null)
    try {
      const response = await fetch(`/api/consultations/${consultationId}/final-report`, {
        cache: "no-store",
        signal: AbortSignal.timeout(30000),
      })
      if (response.status === 401)
        throw new Error("Tu sesión venció. Volvé a ingresar para descargar el informe guardado.")
      if (!response.ok || !response.headers.get("content-type")?.includes("application/pdf"))
        throw new Error("No se pudo descargar el informe. Volvé a intentarlo.")
      const blob = await response.blob()
      if ((await blob.slice(0, 5).text()) !== "%PDF-")
        throw new Error("El archivo recibido no es un PDF válido. Volvé a intentarlo.")
      const url = URL.createObjectURL(blob)
      const link = document.createElement("a")
      link.href = url
      link.download = `batagris-informe-${consultationId}.pdf`
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (cause) {
      setError(
        cause instanceof Error && cause.name !== "TimeoutError"
          ? cause.message
          : "La descarga tardó demasiado. Volvé a intentarlo.",
      )
    } finally {
      lock.current = false
      setPending(false)
    }
  }
  return (
    <div className={compact ? "flex flex-col items-end" : "flex flex-col"}>
      <Button
        variant={compact ? "ghost" : "outline"}
        tone={compact ? "neutral" : undefined}
        className={compact ? "px-3" : undefined}
        onClick={() => download()}
        disabled={pending}
      >
        <FileDown aria-hidden="true" />
        {pending ? "Preparando PDF…" : compact ? "PDF" : label}
        {context && <span className="sr-only"> {context}</span>}
      </Button>
      {error && (
        <p role="alert" className="mt-1 max-w-xs text-body-sm font-medium text-danger-ink">
          {error}
        </p>
      )}
    </div>
  )
}
