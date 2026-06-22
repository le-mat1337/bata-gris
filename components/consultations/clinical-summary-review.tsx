"use client"

import { useState } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { FileText, CheckCircle, AlertTriangle, ShieldAlert, Sparkles, Loader2, ChevronDown } from "lucide-react"

/**
 * Revisión y confirmación del RESUMEN CLÍNICO (Sesión 8 — minimización legal).
 *
 * La transcripción literal llega solo como dato EFÍMERO (estado del cliente) y
 * se muestra de forma secundaria/colapsable, con aviso claro de que NO se
 * guarda. El médico redacta/edita un resumen clínico NO literal (asistido por
 * IA o manual) y lo confirma; recién ahí se persiste (draft → summarized).
 * La transcripción literal nunca se envía al endpoint de persistencia.
 */

/** Mínimo coherente con clinicalSummaryConfirmSchema (lib/schemas/clinical-summary.ts). */
const MIN_SUMMARY = 20

interface ClinicalSummaryReviewProps {
  /** Transcripción efímera (solo para ayudar a redactar; no se persiste). */
  transcript: string
  /** Persiste el resumen clínico confirmado por el médico. */
  onConfirm: (clinicalSummary: string) => Promise<void>
}

export function ClinicalSummaryReview({ transcript, onConfirm }: ClinicalSummaryReviewProps) {
  const [summary, setSummary] = useState("")
  const [isSaving, setIsSaving] = useState(false)
  const [isGenerating, setIsGenerating] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const generateSummary = async () => {
    setIsGenerating(true)
    setError(null)
    try {
      const response = await fetch("/api/clinical-summary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ transcript }),
      })
      const data = await response.json().catch(() => null)
      if (!response.ok) {
        throw new Error(data?.error ?? "No se pudo generar el resumen clínico")
      }
      setSummary(data.clinicalSummary ?? "")
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo generar el resumen clínico")
    } finally {
      setIsGenerating(false)
    }
  }

  const handleConfirm = async () => {
    setIsSaving(true)
    setError(null)
    try {
      await onConfirm(summary.trim())
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo confirmar el resumen clínico")
      setIsSaving(false)
    }
  }

  const tooShort = summary.trim().length < MIN_SUMMARY

  return (
    <div className="space-y-6">
      <Alert className="border-amber-300 bg-amber-50">
        <ShieldAlert className="h-4 w-4 text-amber-600" />
        <AlertTitle className="text-amber-900">La transcripción literal no se guarda</AlertTitle>
        <AlertDescription className="text-amber-800">
          La transcripción se muestra solo temporalmente para ayudarte a construir el resumen clínico. No se
          guardará en la historia ni en la base de datos. Lo que se persiste es el <strong>resumen clínico</strong>{" "}
          que confirmes: será el insumo del análisis orientativo.
        </AlertDescription>
      </Alert>

      <Collapsible>
        <Card className="border-slate-200">
          <CardHeader className="pb-3">
            <CollapsibleTrigger className="flex w-full items-center justify-between gap-2 text-left">
              <CardTitle className="flex items-center gap-2 text-base text-slate-600">
                <FileText className="h-4 w-4" />
                Transcripción temporal (no se guarda)
              </CardTitle>
              <ChevronDown className="h-4 w-4 text-slate-400" />
            </CollapsibleTrigger>
            <CardDescription>
              Material efímero para apoyar la redacción del resumen. Se descarta al confirmar.
            </CardDescription>
          </CardHeader>
          <CollapsibleContent>
            <CardContent>
              <div className="whitespace-pre-wrap rounded-md border bg-gray-50 p-4 text-sm text-gray-700">
                {transcript || "Sin texto temporal."}
              </div>
            </CardContent>
          </CollapsibleContent>
        </Card>
      </Collapsible>

      <Card>
        <CardHeader>
          <CardTitle>Resumen clínico a guardar</CardTitle>
          <CardDescription>
            Revise y edite el resumen antes de guardarlo. Debe ser una síntesis clínica útil,{" "}
            <strong>no una transcripción textual</strong> ni citas del paciente. Puede generarlo con asistencia de
            IA desde la transcripción temporal o escribirlo manualmente.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" onClick={generateSummary} disabled={isGenerating || isSaving || !transcript}>
              {isGenerating ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Generando resumen...
                </>
              ) : (
                <>
                  <Sparkles className="mr-2 h-4 w-4" />
                  Generar resumen asistido por IA
                </>
              )}
            </Button>
          </div>

          <div className="space-y-2">
            <Label htmlFor="clinical-summary">Resumen clínico</Label>
            <Textarea
              id="clinical-summary"
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              rows={12}
              disabled={isSaving}
              placeholder="Síntesis clínica de la consulta (motivo, síntomas y evolución, antecedentes/medicación/alergias si se mencionan, datos faltantes relevantes)..."
            />
            <p className="text-xs text-slate-500">
              Mínimo {MIN_SUMMARY} caracteres. El resumen asistido por IA siempre debe revisarse y editarse antes de
              confirmar.
            </p>
          </div>

          {error && (
            <Alert variant="destructive">
              <AlertTriangle className="h-4 w-4" />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <div className="flex justify-end">
            <Button onClick={handleConfirm} disabled={isSaving || tooShort}>
              <CheckCircle className="mr-2 h-4 w-4" />
              {isSaving ? "Guardando..." : "Confirmar resumen clínico"}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
