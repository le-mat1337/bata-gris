"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { AlertTriangle, Loader2, Sparkles } from "lucide-react"

/**
 * Disparador manual del análisis clínico orientativo (Sesión 6). Solo se
 * renderiza para consultas en estado `transcribed`: la IA nunca corre sola,
 * la dispara el médico con un click explícito. Al terminar se refresca el
 * server component para mostrar el estado `ai_generated`.
 */

interface ClinicalAnalysisPanelProps {
  consultationId: string
}

export function ClinicalAnalysisPanel({ consultationId }: ClinicalAnalysisPanelProps) {
  const router = useRouter()
  const [isGenerating, setIsGenerating] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleGenerate = async () => {
    setIsGenerating(true)
    setError(null)
    try {
      const response = await fetch("/api/clinical-analysis", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ consultationId }),
      })
      const data = await response.json().catch(() => null)
      if (!response.ok) {
        throw new Error(data?.error ?? "No se pudo generar el análisis clínico")
      }
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo generar el análisis clínico")
      setIsGenerating(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Sparkles className="h-4 w-4 text-amber-500" />
          Análisis clínico orientativo
        </CardTitle>
        <CardDescription>
          La IA generará un análisis orientativo que requiere validación médica. No diagnostica ni prescribe.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {error && (
          <Alert variant="destructive">
            <AlertTriangle className="h-4 w-4" />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <div className="flex justify-end">
          <Button onClick={handleGenerate} disabled={isGenerating} className="bg-blue-600 hover:bg-blue-700">
            {isGenerating ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Generando análisis orientativo...
              </>
            ) : (
              <>
                <Sparkles className="mr-2 h-4 w-4" />
                Generar análisis clínico orientativo
              </>
            )}
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
