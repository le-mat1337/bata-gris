"use client"

import { useState } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { FileText, CheckCircle, AlertTriangle } from "lucide-react"

/**
 * Revisión médica de la transcripción (Sesión 5). El médico corrige el texto
 * y lo confirma explícitamente; recién ahí se persiste (draft → transcribed).
 * Acá no hay IA: la transcripción confirmada es el insumo de la Sesión 6.
 */

interface TranscriptionReviewProps {
  originalTranscript: string
  onConfirm: (correctedTranscript: string) => Promise<void>
}

export function TranscriptionReview({ originalTranscript, onConfirm }: TranscriptionReviewProps) {
  const [corrected, setCorrected] = useState(originalTranscript)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleConfirm = async () => {
    setIsSaving(true)
    setError(null)
    try {
      await onConfirm(corrected.trim())
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo confirmar la transcripción")
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileText className="h-5 w-5" />
            Transcripción original
          </CardTitle>
          <CardDescription>
            Texto tal como lo devolvió la transcripción automática. Se conserva sin cambios como referencia.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="whitespace-pre-wrap rounded-md border bg-gray-50 p-4 text-sm text-gray-700">
            {originalTranscript}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Revisión y corrección</CardTitle>
          <CardDescription>
            Revise el texto, corrija los errores de transcripción y confirme. Nada avanza sin esta confirmación; la
            versión corregida queda guardada junto a la original.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="corrected-transcript">Transcripción corregida</Label>
            <Textarea
              id="corrected-transcript"
              value={corrected}
              onChange={(e) => setCorrected(e.target.value)}
              rows={12}
              disabled={isSaving}
            />
          </div>

          {error && (
            <Alert variant="destructive">
              <AlertTriangle className="h-4 w-4" />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <div className="flex justify-end">
            <Button
              onClick={handleConfirm}
              disabled={isSaving || corrected.trim().length === 0}
              className="bg-blue-600 hover:bg-blue-700"
            >
              <CheckCircle className="mr-2 h-4 w-4" />
              {isSaving ? "Guardando..." : "Confirmar transcripción"}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
