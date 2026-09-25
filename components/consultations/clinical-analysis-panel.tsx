"use client"
import { ClinicalContextSelector } from "./clinical-context-selector"

import { useConsultationTransition } from "@/hooks/use-consultation-transition"
import { useWorkProtection } from "./work-protection"
import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { AlertTriangle, Loader2, Sparkles } from "lucide-react"

/**
 * Disparador manual del análisis clínico orientativo (Sesión 6). Solo se
 * renderiza para consultas en estado `summarized`: la IA nunca corre sola,
 * la dispara el médico con un click explícito. Al terminar se refresca el
 * server component para mostrar el estado `ai_generated`.
 */

interface ClinicalAnalysisPanelProps {
  consultationId: string
  contextEnabled?: boolean
  summary?: string
  summaryVersion?: string | null
}

export function ClinicalAnalysisPanel({ consultationId, contextEnabled = false, summary = "", summaryVersion = null }: ClinicalAnalysisPanelProps) {
  const router = useRouter()
  const [contextId, setContextId] = useState<string|null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { heading.current?.focus() }, [])
  const {
    run,
    pending: isGenerating,
    error,
    checkingOnly,
  } = useConsultationTransition({
    id: consultationId,
    from: "summarized",
    completed: ["ai_generated", "validated"],
    onCompleted: () => router.refresh(),
    generation: true,
  })
  useWorkProtection(isGenerating || checkingOnly)
  const handleGenerate = () => run("/api/clinical-analysis", "POST", { consultationId, ...(contextId ? {contextId} : {}) })

  return (
    <Card>
      <CardHeader>
        <CardTitle><h2 id="clinical-analysis" ref={heading} tabIndex={-1} className="flex scroll-mt-6 items-center gap-2 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <Sparkles className="h-4 w-4 text-amber-500" />
          Análisis clínico orientativo
        </h2></CardTitle>
        <CardDescription>
          Resumen guardado. La IA generará un análisis orientativo que requiere validación médica. No diagnostica ni prescribe.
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
          <Button className="h-auto min-h-11 whitespace-normal text-left" onClick={handleGenerate} disabled={isGenerating || (contextEnabled && !contextId && !checkingOnly)}>
            {isGenerating ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Generando análisis orientativo...
              </>
            ) : (
              <>
                <Sparkles className="mr-2 h-4 w-4" />
                {checkingOnly ? "Comprobar estado del análisis" : "Generar análisis clínico orientativo"}
              </>
            )}
          </Button>
        </div>
        {contextEnabled && <ClinicalContextSelector id={consultationId} summary={summary} summaryVersion={summaryVersion} onReady={setContextId} />}
      </CardContent>
    </Card>
  )
}
