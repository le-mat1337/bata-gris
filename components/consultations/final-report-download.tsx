"use client"

import { useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog"
import { FileDown } from "lucide-react"

/** Descarga autenticada desde el servidor; nunca guarda una página de error como PDF. */
export function FinalReportDownload({
  consultationId,
  compact = false,
}: {
  consultationId: string
  compact?: boolean
}) {
  const lock = useRef(false)
  const opener = useRef<HTMLButtonElement>(null)
  const title = useRef<HTMLHeadingElement>(null)
  const [preview, setPreview] = useState<string | null>(null)
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview)
    },
    [preview],
  )
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const download = async (view = false) => {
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
      if (view) {
        setPreview(url)
        return
      }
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
    <div className="flex flex-wrap gap-2">
      {!compact && (
        <Button ref={opener} disabled={pending} onClick={() => download(true)}>
          Ver informe
        </Button>
      )}
      <Dialog
        open={!!preview}
        onOpenChange={(open) => {
          if (!open) setPreview(null)
        }}
      >
        <DialogContent
          className="max-w-5xl"
          onOpenAutoFocus={(e) => {
            e.preventDefault()
            title.current?.focus()
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault()
            opener.current?.focus()
          }}
        >
          <DialogTitle ref={title} tabIndex={-1}>
            Informe clínico validado
          </DialogTitle>
          <DialogDescription>Versión guardada de la consulta.</DialogDescription>
          {preview && <iframe title="Informe clínico validado" src={preview} className="h-[70dvh] w-full" />}
        </DialogContent>
      </Dialog>
      <Button
        aria-label={compact ? "Descargar informe PDF" : undefined}
        className={compact ? "h-9 border-transparent px-2 text-primary" : undefined}
        variant="outline"
        onClick={() => download()}
        disabled={pending}
      >
        <FileDown className="mr-2 h-4 w-4" />
        {pending ? "Preparando PDF…" : compact ? "PDF" : "Descargar informe PDF"}
      </Button>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
